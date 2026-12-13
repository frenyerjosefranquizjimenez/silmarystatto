'use strict';
const fs = require('fs');
const path = require('path');
const express = require('express');
const { q, tx, getSetting, setSetting, audit } = require('../db');
const U = require('../util');
const A = require('../availability');
const B = require('../bookings');
const N = require('../notify');
const D = require('../defaults');
const cfg = require('../config');
const auth = require('../auth');
const { adminUpload, savePublicImage, removePublic, privatePath, hasSharp } = require('../uploads');
const { isPromoActive } = require('../content');
const backup = require('../backup');

const r = express.Router();
r.use((req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
const json = express.json({ limit: '300kb' });
const actor = (req) => `admin:${req.admin.email}`;
const log = (req, action, entity, id, details) => audit(req.admin.email, action, entity, id, details, req.ip);

// ---------- Autenticación ----------
const loginLimit = auth.rateLimit({ windowMs: 15 * 60e3, max: 6, key: (req) => String(req.body?.email || '').toLowerCase(), message: 'Demasiados intentos de acceso. Espera 15 minutos.' });
r.post('/login', json, loginLimit, (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const admin = q.get('SELECT * FROM admins WHERE email = ?', email);
  if (!admin || !auth.verifyPassword(String(req.body?.password || ''), admin.password_hash)) {
    throw new U.HttpError(401, 'Correo o contraseña incorrectos.');
  }
  auth.cleanupSessions();
  auth.createSession(res, admin.id, req);
  audit(admin.email, 'login', '', '', '', req.ip);
  res.json({ ok: true, email: admin.email });
});
r.get('/setup-status', (req, res) => res.json({ hasAdmin: !!q.get('SELECT 1 FROM admins LIMIT 1') }));

r.use(auth.requireAdmin);

r.get('/me', (req, res) => res.json({ email: req.admin.email, notify: N.status(), sharp: hasSharp, siteUrl: cfg.SITE_URL, timezone: cfg.TIMEZONE }));
r.post('/logout', (req, res) => { auth.destroySession(req, res); res.json({ ok: true }); });
r.post('/password', json, (req, res) => {
  const admin = q.get('SELECT * FROM admins WHERE id = ?', req.admin.id);
  if (!auth.verifyPassword(String(req.body.current || ''), admin.password_hash)) throw U.bad('La contraseña actual no es correcta.');
  const err = auth.validatePasswordStrength(req.body.next);
  if (err) throw U.bad(err);
  q.run('UPDATE admins SET password_hash = ? WHERE id = ?', auth.hashPassword(req.body.next), admin.id);
  q.run('DELETE FROM sessions WHERE admin_id = ?', admin.id);
  auth.createSession(res, admin.id, req);
  log(req, 'password_changed');
  res.json({ ok: true });
});

// ---------- Dashboard ----------
r.get('/dashboard', (req, res) => {
  const today = U.todayLocal();
  const monthStart = today.slice(0, 8) + '01';
  const monthStartMs = U.localToUtcMs(monthStart, '00:00');
  const list = (where, ...p) => q.all(`SELECT a.*, s.name AS service_name FROM appointments a LEFT JOIN services s ON s.id = a.service_id WHERE ${where}`, ...p);
  const promos = q.all('SELECT * FROM promotions WHERE active = 1').filter((p) => isPromoActive(p, today));
  res.json({
    today,
    todayAppointments: list(`a.date = ? AND a.status IN ('confirmed','awaiting_deposit','pending_review','completed') ORDER BY a.start_time`, today),
    upcoming: list(`a.date > ? AND a.status IN ('confirmed','awaiting_deposit','pending_review') ORDER BY a.date, a.start_time LIMIT 10`, today),
    newRequests: list(`a.status = 'pending_review' ORDER BY a.created_at DESC LIMIT 20`),
    pendingPayments: list(`a.payment_status IN ('proof_received','in_review') AND a.status IN ('awaiting_deposit','pending_review') ORDER BY a.updated_at DESC`),
    counts: {
      confirmed: q.get(`SELECT COUNT(*) n FROM appointments WHERE status = 'confirmed' AND date >= ?`, today).n,
      awaitingDeposit: q.get(`SELECT COUNT(*) n FROM appointments WHERE status = 'awaiting_deposit'`).n,
      pendingReview: q.get(`SELECT COUNT(*) n FROM appointments WHERE status = 'pending_review'`).n,
      paymentsToVerify: q.get(`SELECT COUNT(*) n FROM appointments WHERE payment_status IN ('proof_received','in_review') AND status IN ('awaiting_deposit','pending_review')`).n,
    },
    incomeMonth: q.get('SELECT COALESCE(SUM(amount),0) total, COUNT(*) n FROM incomes WHERE created_at >= ?', monthStartMs),
    incomeTotal: q.get('SELECT COALESCE(SUM(amount),0) total FROM incomes').total,
    activePromotions: promos.map((p) => ({ id: p.id, title: p.title, ends_on: p.ends_on })),
    unread: q.get(`SELECT COUNT(*) n FROM notifications WHERE audience='admin' AND channel='panel' AND status='unread'`).n,
    scheduleConfigured: Object.values(A.schedule()).some((d) => d.enabled),
  });
});

// ---------- Citas ----------
r.get('/appointments', (req, res) => {
  const where = []; const p = [];
  if (req.query.status) {
    const sts = String(req.query.status).split(',');
    where.push(`a.status IN (${sts.map(() => '?').join(',')})`); p.push(...sts);
  }
  if (req.query.payment) { where.push('a.payment_status = ?'); p.push(req.query.payment); }
  if (U.isDate(req.query.from)) { where.push('a.date >= ?'); p.push(req.query.from); }
  if (U.isDate(req.query.to)) { where.push('a.date <= ?'); p.push(req.query.to); }
  if (req.query.nodate === '1') where.push('a.date IS NULL');
  if (req.query.q) {
    where.push('(a.client_name LIKE ? OR a.phone LIKE ? OR a.email LIKE ? OR a.code LIKE ?)');
    const s = `%${String(req.query.q).slice(0, 60)}%`; p.push(s, s, s, s);
  }
  const order = req.query.order === 'recent' ? 'a.created_at DESC' : 'a.date IS NULL, a.date, a.start_time';
  res.json(q.all(`SELECT a.id, a.code, a.date, a.start_time, a.end_time, a.status, a.payment_status, a.deposit_amount, a.client_name, a.phone, a.email,
    a.source, a.created_at, s.name AS service_name FROM appointments a LEFT JOIN services s ON s.id = a.service_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order} LIMIT 300`, ...p));
});

function detail(id) {
  const a = q.get(`SELECT a.*, s.name AS service_name, s.duration_minutes FROM appointments a LEFT JOIN services s ON s.id = a.service_id WHERE a.id = ?`, id);
  if (!a) throw new U.HttpError(404, 'Cita no encontrada.');
  a.promotion = a.promotion_id ? q.get('SELECT id, title, price_promo, price_before FROM promotions WHERE id = ?', a.promotion_id) : null;
  a.flash = a.flash_id ? q.get('SELECT id, name, price, promo_price, status FROM flash_designs WHERE id = ?', a.flash_id) : null;
  a.files = q.all('SELECT id, kind, original_name, mime, size, created_at FROM appointment_files WHERE appointment_id = ? ORDER BY id', id);
  a.payments = q.all('SELECT * FROM payment_events WHERE appointment_id = ? ORDER BY id DESC', id);
  a.events = q.all('SELECT * FROM appointment_events WHERE appointment_id = ? ORDER BY id DESC', id);
  a.incomes = q.all('SELECT * FROM incomes WHERE appointment_id = ? ORDER BY id DESC', id);
  a.notifications = q.all('SELECT id, audience, channel, event, recipient, status, error, created_at FROM notifications WHERE appointment_id = ? AND audience = ? ORDER BY id DESC', id, 'client');
  a.manage_link = N.manageLink(a);
  delete a.access_token;
  return a;
}
const load = (id) => { const a = B.get(U.int(id)); if (!a) throw new U.HttpError(404, 'Cita no encontrada.'); return a; };

r.get('/appointments/:id', (req, res) => res.json(detail(U.int(req.params.id))));
r.post('/appointments', json, (req, res) => {
  const a = B.createManual(req.body, actor(req));
  log(req, 'appointment_create', 'appointment', a.id, `${a.date} ${a.start_time}`);
  res.status(201).json(detail(a.id));
});
r.patch('/appointments/:id', json, (req, res) => {
  const a = load(req.params.id);
  const fields = {
    admin_notes: (v) => U.str(v, { max: 5000, label: 'Notas' }),
    client_name: (v) => U.str(v, { required: true, max: 120, label: 'Nombre' }),
    phone: (v) => U.phone(v, { required: true }),
    email: (v) => U.email(v),
    deposit_amount: (v) => U.money(v),
  };
  const sets = []; const vals = [];
  for (const [k, fn] of Object.entries(fields)) if (k in req.body) { sets.push(`${k} = ?`); vals.push(fn(req.body[k])); }
  if (sets.length) q.run(`UPDATE appointments SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`, ...vals, Date.now(), a.id);
  log(req, 'appointment_update', 'appointment', a.id, Object.keys(req.body).join(','));
  res.json(detail(a.id));
});
r.post('/appointments/:id/approve', json, (req, res) => { const a = B.approve(load(req.params.id), req.body, actor(req)); log(req, 'appointment_approve', 'appointment', a.id, req.body); res.json(detail(a.id)); });
r.post('/appointments/:id/reschedule', json, (req, res) => { const a = B.reschedule(load(req.params.id), req.body, actor(req)); log(req, 'appointment_reschedule', 'appointment', a.id, req.body); res.json(detail(a.id)); });
r.post('/appointments/:id/cancel', json, (req, res) => {
  const reason = U.str(req.body.reason, { max: 300, label: 'Motivo' });
  const a = B.cancel(load(req.params.id), { by: 'admin', reason });
  log(req, 'appointment_cancel', 'appointment', a.id, reason); res.json(detail(a.id));
});
r.post('/appointments/:id/status', json, (req, res) => { const a = B.setStatus(load(req.params.id), req.body, actor(req)); log(req, 'appointment_status', 'appointment', a.id, req.body.status); res.json(detail(a.id)); });
r.post('/appointments/:id/payment', json, (req, res) => { const a = B.paymentTransition(load(req.params.id), req.body, actor(req)); log(req, 'payment_' + req.body.to, 'appointment', a.id, { amount: req.body.amount, method: req.body.method, note: req.body.note }); res.json(detail(a.id)); });
r.post('/appointments/:id/income', json, (req, res) => {
  const a = load(req.params.id);
  const amount = U.money(req.body.amount);
  if (!amount) throw U.bad('Indica el monto.');
  q.run('INSERT INTO incomes(appointment_id,amount,method,concept,created_at) VALUES(?,?,?,?,?)', a.id, amount, U.str(req.body.method, { max: 60 }), U.str(req.body.concept, { max: 120 }) || 'Pago registrado', Date.now());
  log(req, 'income_add', 'appointment', a.id, amount);
  res.json(detail(a.id));
});

// Archivos privados (referencias y comprobantes) — solo con sesión de administradora
r.get('/files/:id', (req, res) => {
  const f = q.get('SELECT * FROM appointment_files WHERE id = ?', U.int(req.params.id));
  const p = f && privatePath(f.stored_name);
  if (!p || !fs.existsSync(p)) throw new U.HttpError(404, 'Archivo no encontrado.');
  res.setHeader('Content-Type', f.mime);
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(f.original_name || f.stored_name)}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'");
  fs.createReadStream(p).pipe(res);
});

r.get('/availability/day', (req, res) => {
  if (!U.isDate(req.query.date)) throw U.bad('Fecha no válida.');
  const duration = U.int(req.query.duration, { min: 15, max: 720, def: 60 });
  const exclude = U.int(req.query.exclude);
  res.json({ ...A.daySlots(req.query.date, { excludeAppointmentId: exclude }), starts: A.validStarts(req.query.date, duration, { admin: true, excludeAppointmentId: exclude }) });
});

// ---------- Pagos ----------
r.get('/payments', (req, res) => {
  res.json({
    pending: q.all(`SELECT a.id, a.code, a.client_name, a.date, a.start_time, a.deposit_amount, a.payment_status, a.status,
      (SELECT method FROM payment_events e WHERE e.appointment_id = a.id AND e.actor = 'client' ORDER BY e.id DESC LIMIT 1) AS method,
      (SELECT COUNT(*) FROM appointment_files f WHERE f.appointment_id = a.id AND f.kind = 'proof') AS proofs
      FROM appointments a WHERE a.payment_status IN ('pending','proof_received','in_review','rejected') AND a.status IN ('awaiting_deposit','pending_review') AND a.date IS NOT NULL
      ORDER BY CASE a.payment_status WHEN 'proof_received' THEN 0 WHEN 'in_review' THEN 1 WHEN 'rejected' THEN 2 ELSE 3 END, a.date`),
    history: q.all(`SELECT e.*, a.code, a.client_name FROM payment_events e JOIN appointments a ON a.id = e.appointment_id ORDER BY e.id DESC LIMIT 200`),
  });
});

// ---------- Clientes (derivados de las citas) ----------
r.get('/clients', (req, res) => {
  const s = req.query.q ? `%${String(req.query.q).slice(0, 60)}%` : '%';
  res.json(q.all(`SELECT client_name, phone, MAX(email) AS email, COUNT(*) AS total,
    SUM(CASE WHEN status IN ('confirmed','completed') THEN 1 ELSE 0 END) AS confirmed,
    MAX(date) AS last_date, MAX(created_at) AS last_request
    FROM appointments WHERE client_name LIKE ? OR phone LIKE ? OR email LIKE ?
    GROUP BY REPLACE(REPLACE(REPLACE(REPLACE(phone,' ',''),'-',''),'(',''),')','') ORDER BY last_request DESC LIMIT 500`, s, s, s));
});

// ---------- Calendario / horario / bloqueos ----------
r.get('/calendar', (req, res) => {
  const m = U.isMonth(req.query.month) ? req.query.month : U.todayLocal().slice(0, 7);
  res.json({
    month: m,
    appointments: q.all(`SELECT a.id, a.code, a.date, a.start_time, a.end_time, a.status, a.payment_status, a.client_name, s.name AS service_name
      FROM appointments a LEFT JOIN services s ON s.id = a.service_id WHERE a.date LIKE ? AND a.status NOT IN ('cancelled') ORDER BY a.date, a.start_time`, m + '%'),
    blocks: q.all('SELECT * FROM blocks WHERE date LIKE ? ORDER BY date, start_time', m + '%'),
    days: A.month(m),
  });
});
r.get('/schedule', (req, res) => res.json({ schedule: A.schedule(), booking: A.config() }));
r.put('/schedule', json, (req, res) => {
  const sch = {};
  for (let d = 0; d < 7; d++) {
    const x = req.body.schedule?.[d] || {};
    const enabled = U.bool(x.enabled);
    if (enabled && (!U.isTime(x.start) || !U.isTime(x.end) || U.toMin(x.end) <= U.toMin(x.start))) throw U.bad('Revisa las horas de inicio y fin de los días activos.');
    sch[d] = { enabled, start: enabled ? x.start : (x.start || ''), end: enabled ? x.end : (x.end || '') };
  }
  const b = req.body.booking || {};
  const booking = {
    ...A.config(),
    slotInterval: U.int(b.slotInterval, { min: 15, max: 240, def: 60 }),
    holdMinutes: U.int(b.holdMinutes, { min: 3, max: 60, def: 10 }),
    minNoticeHours: U.int(b.minNoticeHours, { min: 0, max: 720, def: 24 }),
    maxDaysAhead: U.int(b.maxDaysAhead, { min: 7, max: 365, def: 90 }),
  };
  setSetting('schedule', sch); setSetting('booking', booking);
  log(req, 'schedule_update', 'settings', 'schedule');
  res.json({ schedule: sch, booking });
});
r.post('/blocks', json, (req, res) => {
  const { date, full_day, start_time, end_time } = req.body;
  const dates = [];
  const until = U.isDate(req.body.until) ? req.body.until : date;
  if (!U.isDate(date) || until < date) throw U.bad('Fecha no válida.');
  for (let d = date; d <= until && dates.length < 62; d = U.addDays(d, 1)) dates.push(d);
  const full = U.bool(full_day);
  if (!full && (!U.isTime(start_time) || !U.isTime(end_time) || U.toMin(end_time) <= U.toMin(start_time))) throw U.bad('Horas no válidas.');
  const reason = U.str(req.body.reason, { max: 200, label: 'Motivo' });
  tx(() => { for (const d of dates) q.run('INSERT INTO blocks(date,start_time,end_time,reason,created_at) VALUES(?,?,?,?,?)', d, full ? null : start_time, full ? null : end_time, reason, Date.now()); });
  const conflicts = q.all(`SELECT code, date, start_time FROM appointments WHERE date BETWEEN ? AND ? AND status IN ${A.BLOCKING_SQL}`, date, until)
    .filter((a) => full || (U.toMin(a.start_time) < U.toMin(end_time) && U.toMin(start_time) < U.toMin(a.start_time) + 1));
  log(req, 'block_add', 'block', date, { until, full, start_time, end_time, reason });
  res.status(201).json({ ok: true, created: dates.length, conflicts });
});
r.delete('/blocks/:id', (req, res) => { q.run('DELETE FROM blocks WHERE id = ?', U.int(req.params.id)); log(req, 'block_delete', 'block', req.params.id); res.json({ ok: true }); });
r.get('/blocks', (req, res) => res.json(q.all('SELECT * FROM blocks WHERE date >= ? ORDER BY date, start_time LIMIT 300', U.todayLocal())));

// ---------- CRUD genérico (promociones, portafolio, flash, servicios, métodos de pago, categorías) ----------
const T = {
  text: (max) => (v) => U.str(v, { max }),
  req: (max, label) => (v) => U.str(v, { max, required: true, label }),
  money: () => (v) => U.money(v),
  bool: () => (v) => (U.bool(v) ? 1 : 0),
  int: (min, max) => (v) => U.int(v, { min, max, def: 0 }),
  intNull: () => (v) => U.int(v, { min: 1, max: 1e9 }),
  date: () => (v) => { if (!v) return null; if (!U.isDate(v)) throw U.bad('Fecha no válida.'); return v; },
  oneOf: (...opts) => (v) => { if (!opts.includes(v)) throw U.bad('Valor no válido.'); return v; },
  days: () => (v) => JSON.stringify((Array.isArray(v) ? v : U.jsonParse(v, String(v || '').split(','))).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 31)),
};
const ENTITIES = {
  promotions: {
    table: 'promotions', image: 'promo', order: 'sort, id', timestamps: true,
    fields: { title: T.req(140, 'Título'), badge: T.text(40), description: T.text(2000), designs: T.text(2000), conditions: T.text(3000),
      price_before: T.money(), price_promo: T.money(), starts_on: T.date(), ends_on: T.date(), recurrence: T.oneOf('none', 'weekly', 'monthly'),
      recurrence_days: T.days(), active: T.bool(), bookable: T.bool(), sort: T.int(0, 9999) },
    validate: (o) => { if (o.starts_on && o.ends_on && o.ends_on < o.starts_on) throw U.bad('La fecha de vencimiento debe ser posterior al inicio.'); },
  },
  portfolio: {
    table: 'portfolio_items', image: 'work', imageRequired: true, order: 'sort, id', created: true,
    fields: { title: T.text(140), category_id: T.intNull(), featured: T.bool(), sort: T.int(0, 99999) },
  },
  flash: {
    table: 'flash_designs', image: 'flash', imageRequired: true, order: 'sort, id', created: true,
    fields: { name: T.req(120, 'Nombre'), price: T.money(), promo_price: T.money(), size: T.text(80), exclusive: T.bool(),
      status: T.oneOf('available', 'reserved'), active: T.bool(), sort: T.int(0, 9999) },
  },
  services: {
    table: 'services', order: 'sort, id', noDelete: true,
    fields: { name: T.req(100, 'Nombre'), description: T.text(500), duration_minutes: (v) => U.int(v, { min: 15, max: 720, def: 60 }),
      deposit_amount: T.money(), requires_review: T.bool(), active: T.bool(), sort: T.int(0, 999) },
  },
  payment_methods: {
    table: 'payment_methods', order: 'sort, id',
    fields: { name: T.req(60, 'Nombre'), details: T.text(1000), active: T.bool(), sort: T.int(0, 999) },
  },
  categories: {
    table: 'portfolio_categories', order: 'sort, id',
    fields: { name: T.req(60, 'Nombre'), sort: T.int(0, 999) },
    before: (o) => { if (o.name) o.slug = U.slugify(o.name) + '-' + Date.now().toString(36).slice(-4); },
  },
};

function entity(req) { const e = ENTITIES[req.params.entity]; if (!e) throw new U.HttpError(404, 'No encontrado.'); return e; }
// El panel siempre envía las casillas como '1' / '0', así que solo se toman los campos presentes.
function pick(e, body) {
  const o = {};
  for (const [k, fn] of Object.entries(e.fields)) if (k in body) o[k] = fn(body[k]);
  return o;
}
const multi = adminUpload.any();

r.get('/c/:entity', (req, res) => {
  const e = entity(req);
  res.json(q.all(`SELECT * FROM ${e.table} ORDER BY ${e.order}`).map((row) => (row.recurrence_days ? { ...row, recurrence_days: U.jsonParse(row.recurrence_days, []) } : row)));
});

r.post('/c/:entity', multi, async (req, res) => {
  const e = entity(req);
  const files = (req.files || []).filter((f) => f.fieldname === 'image');
  if (e.imageRequired && !files.length) throw U.bad('Sube al menos una imagen.');
  const base = pick(e, req.body);
  e.validate?.(base); e.before?.(base);
  const created = [];
  const batch = e.imageRequired ? files : [files[0]].filter(Boolean);
  const runs = batch.length ? batch : [null];
  for (const f of runs) {
    const o = { ...base };
    if (f) {
      const img = await savePublicImage(f.buffer, e.image);
      o.image = img.image;
      if (e.table !== 'promotions') o.thumb = img.thumb;
      if (e.table === 'portfolio_items') { o.width = img.width; o.height = img.height; }
    }
    if (e.timestamps) { o.created_at = Date.now(); o.updated_at = Date.now(); }
    if (e.created) o.created_at = Date.now();
    const keys = Object.keys(o);
    const id = Number(q.run(`INSERT INTO ${e.table}(${keys.join(',')}) VALUES(${keys.map(() => '?').join(',')})`, ...keys.map((k) => o[k])).lastInsertRowid);
    created.push(id);
  }
  log(req, 'create', e.table, created.join(','), base.title || base.name || '');
  res.status(201).json({ ok: true, ids: created });
});

r.put('/c/:entity/:id', multi, async (req, res) => {
  const e = entity(req);
  const id = U.int(req.params.id);
  const row = q.get(`SELECT * FROM ${e.table} WHERE id = ?`, id);
  if (!row) throw new U.HttpError(404, 'No encontrado.');
  const o = pick(e, req.body);
  e.validate?.({ ...row, ...o }); e.before?.(o);
  const file = (req.files || []).find((f) => f.fieldname === 'image');
  if (file && e.image) {
    const img = await savePublicImage(file.buffer, e.image);
    removePublic(row.image);
    o.image = img.image;
    if ('thumb' in row) o.thumb = img.thumb;
    if (e.table === 'portfolio_items') { o.width = img.width; o.height = img.height; }
  } else if (U.bool(req.body.remove_image) && e.image && !e.imageRequired) { removePublic(row.image); o.image = null; }
  if (e.timestamps) o.updated_at = Date.now();
  const keys = Object.keys(o);
  if (keys.length) q.run(`UPDATE ${e.table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => o[k]), id);
  log(req, 'update', e.table, id, keys.join(','));
  res.json({ ok: true });
});

r.delete('/c/:entity/:id', (req, res) => {
  const e = entity(req);
  if (e.noDelete) throw U.bad('Los servicios no se eliminan: desactívalos.');
  const id = U.int(req.params.id);
  const row = q.get(`SELECT * FROM ${e.table} WHERE id = ?`, id);
  if (!row) throw new U.HttpError(404, 'No encontrado.');
  if (e.table === 'portfolio_categories') {
    const n = q.get('SELECT COUNT(*) n FROM portfolio_items WHERE category_id = ?', id).n;
    if (n && !U.bool(req.query.force)) throw U.bad(`La categoría tiene ${n} fotos. Muévelas antes o confirma para dejarlas sin categoría.`);
  }
  q.run(`DELETE FROM ${e.table} WHERE id = ?`, id);
  if (row.image) removePublic(row.image);
  log(req, 'delete', e.table, id, row.title || row.name || '');
  res.json({ ok: true });
});

r.post('/c/:entity/reorder', json, (req, res) => {
  const e = entity(req);
  const ids = (req.body.ids || []).map(Number).filter(Number.isInteger);
  tx(() => ids.forEach((id, i) => q.run(`UPDATE ${e.table} SET sort = ? WHERE id = ?`, i + 1, id)));
  log(req, 'reorder', e.table, '', ids.length);
  res.json({ ok: true });
});

// ---------- Contenido y configuración ----------
const SETTINGS = {
  site: (v) => {
    const s = { ...D.site, ...(getSetting('site') || {}) };
    for (const k of Object.keys(D.site)) if (k in v && !['heroImage', 'aboutImage'].includes(k)) s[k] = U.str(v[k], { max: 2000 });
    return s;
  },
  contact: (v) => {
    const c = { ...D.contact };
    for (const k of Object.keys(D.contact)) c[k] = U.str(v[k], { max: 300 });
    for (const k of ['tiktok', 'instagram']) if (c[k] && !/^https:\/\//.test(c[k])) throw U.bad(`El enlace de ${k} debe empezar con https://`);
    if (c.email) U.email(c.email);
    return c;
  },
  seo: (v) => ({ ...(getSetting('seo') || D.seo), title: U.str(v.title, { max: 120, required: true, label: 'Título SEO' }), description: U.str(v.description, { max: 300, label: 'Descripción' }) }),
  nav: (v) => {
    if (!Array.isArray(v)) throw U.bad('Formato no válido.');
    return v.slice(0, 12).map((n) => {
      const href = U.str(n.href, { max: 200, required: true, label: 'Enlace' });
      if (!/^(\/|#|https:\/\/)/.test(href)) throw U.bad('Los enlaces deben empezar con /, # o https://');
      return { label: U.str(n.label, { max: 40, required: true, label: 'Texto del menú' }), href, visible: U.bool(n.visible), highlight: U.bool(n.highlight) };
    });
  },
  policies: (v) => {
    if (!Array.isArray(v)) throw U.bad('Formato no válido.');
    return v.slice(0, 20).map((p, i) => ({ key: U.slugify(p.key || p.title || 'p' + i), title: U.str(p.title, { max: 100, required: true, label: 'Título' }), body: U.str(p.body, { max: 5000 }) }));
  },
  faq: (v) => {
    if (!Array.isArray(v)) throw U.bad('Formato no válido.');
    return v.slice(0, 30).map((f) => ({ q: U.str(f.q, { max: 200, required: true, label: 'Pregunta' }), a: U.str(f.a, { max: 3000 }) }));
  },
  aftercare: (v) => ({ title: U.str(v.title, { max: 100 }) || 'Cuidados del tatuaje', body: U.str(v.body, { max: 8000 }) }),
  booking: (v) => ({
    ...A.config(),
    beneficiaryName: U.str(v.beneficiaryName, { max: 80, required: true, label: 'Nombre del beneficiario' }),
    depositInstructions: U.str(v.depositInstructions, { max: 3000 }),
  }),
};
r.get('/settings', (req, res) => {
  const out = {};
  for (const k of [...Object.keys(SETTINGS), 'schedule']) out[k] = getSetting(k, D[k]);
  out.site = { ...D.site, ...(out.site || {}) };
  out.booking = A.config();
  res.json(out);
});
r.put('/settings/:key', json, (req, res) => {
  const fn = SETTINGS[req.params.key];
  if (!fn) throw new U.HttpError(404, 'No encontrado.');
  const value = fn(req.body);
  setSetting(req.params.key, value);
  log(req, 'settings_update', 'settings', req.params.key);
  res.json(value);
});
// Imágenes principales (hero, sobre mí, imagen para redes)
r.post('/settings/image/:slot', multi, async (req, res) => {
  const slot = req.params.slot;
  if (!['heroImage', 'aboutImage', 'ogImage'].includes(slot)) throw new U.HttpError(404, 'No encontrado.');
  const f = (req.files || []).find((x) => x.fieldname === 'image');
  if (!f) throw U.bad('Selecciona una imagen.');
  const img = await savePublicImage(f.buffer, slot.replace('Image', ''), { maxWidth: 1600, thumbWidth: 760 });
  if (slot === 'ogImage') { const seo = getSetting('seo') || D.seo; seo.ogImage = img.image; setSetting('seo', seo); }
  else {
    const site = { ...D.site, ...(getSetting('site') || {}) };
    site[slot] = img.image;
    if (slot === 'heroImage') site.heroImageSm = img.thumb;
    setSetting('site', site);
  }
  log(req, 'image_update', 'settings', slot);
  res.json({ ok: true, image: img.image });
});

// ---------- Notificaciones ----------
r.get('/notifications', (req, res) => {
  res.json({
    status: N.status(),
    panel: q.all(`SELECT * FROM notifications WHERE audience = 'admin' AND channel = 'panel' ORDER BY id DESC LIMIT 100`),
    outbound: q.all(`SELECT n.*, a.code FROM notifications n LEFT JOIN appointments a ON a.id = n.appointment_id WHERE n.channel != 'panel' ORDER BY n.id DESC LIMIT 150`),
  });
});
r.post('/notifications/read', json, (req, res) => {
  q.run(`UPDATE notifications SET status = 'read' WHERE audience = 'admin' AND channel = 'panel' AND status = 'unread'`);
  res.json({ ok: true });
});

// ---------- Auditoría y respaldos ----------
r.get('/audit', (req, res) => res.json(q.all('SELECT * FROM audit_log ORDER BY id DESC LIMIT 300')));
r.get('/backups', (req, res) => res.json(backup.list()));
r.post('/backups', (req, res) => { const b = backup.create(); log(req, 'backup_create', 'backup', b.name); res.status(201).json(b); });
r.get('/backups/:name', (req, res) => {
  const p = backup.resolve(req.params.name);
  if (!p) throw new U.HttpError(404, 'No encontrado.');
  log(req, 'backup_download', 'backup', req.params.name);
  res.download(p);
});

module.exports = r;
