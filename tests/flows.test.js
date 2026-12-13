'use strict';
// Pruebas de extremo a extremo de los flujos principales contra un servidor real
// (base de datos temporal, se borra al terminar). Ejecuta:  npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-test-'));
process.env.DATA_DIR = TMP;
process.env.PORT = String(3400 + Math.floor(Math.random() * 400));
process.env.SITE_URL = 'http://localhost:' + process.env.PORT;
for (const k of ['SMTP_HOST', 'WHATSAPP_TOKEN', 'ADMIN_NOTIFY_EMAIL']) delete process.env[k];

const { start } = require('../server/index');
const { q } = require('../server/db');
const { hashPassword } = require('../server/auth');
const U = require('../server/util');

const BASE = process.env.SITE_URL;
const ADMIN_EMAIL = 'prueba@example.test';
const ADMIN_PW = 'clave-de-prueba-123'; // solo existe en la base temporal de esta prueba
let server; let cookie = '';
const IMG = fs.readFileSync(path.join(__dirname, '..', 'seed-images', 'ojos-realismo.jpg'));

async function call(method, url, { body, form, admin, token } = {}) {
  const headers = {};
  if (admin) { headers.Cookie = cookie; headers['X-Requested-With'] = 'fetch'; }
  if (token) headers['X-Booking-Token'] = token;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
  const r = await fetch(BASE + url, { method, headers, body: payload });
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, headers: r.headers };
}
const imgBlob = () => new Blob([IMG], { type: 'image/jpeg' });

const DAY = U.addDays(U.todayLocal(), 3);
let serviceId; let booking; let apptId;

test.before(async () => {
  server = await start();
  q.run('INSERT INTO admins(email,password_hash,created_at) VALUES(?,?,?)', ADMIN_EMAIL, hashPassword(ADMIN_PW), Date.now());
});
test.after(() => { server.close(); setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} process.exit(0); }, 300); });

test('rutas privadas protegidas sin sesión', async () => {
  assert.equal((await call('GET', '/api/admin/dashboard')).status, 401);
  assert.equal((await call('GET', '/api/admin/files/1')).status, 401);
  assert.equal((await call('POST', '/api/admin/login', { body: { email: ADMIN_EMAIL, password: 'incorrecta' } })).status, 401);
});

test('login de administradora', async () => {
  const r = await call('POST', '/api/admin/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PW } });
  assert.equal(r.status, 200);
  cookie = r.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('GET', '/api/admin/me', { admin: true })).status, 200);
  // Sin cabecera anti-CSRF las mutaciones se rechazan
  const noCsrf = await fetch(BASE + '/api/admin/notifications/read', { method: 'POST', headers: { Cookie: cookie } });
  assert.equal(noCsrf.status, 403);
});

test('sin horario configurado no hay disponibilidad', async () => {
  const r = await call('GET', '/api/public/availability/day?date=' + DAY);
  assert.equal(r.data.status, 'unavailable');
});

test('configurar horario y depósito del servicio', async () => {
  const schedule = {}; for (let d = 0; d < 7; d++) schedule[d] = { enabled: true, start: '10:00', end: '18:00' };
  const r = await call('PUT', '/api/admin/schedule', { admin: true, body: { schedule, booking: { slotInterval: 60, holdMinutes: 10, minNoticeHours: 24, maxDaysAhead: 90 } } });
  assert.equal(r.status, 200);
  const svc = q.get(`SELECT id FROM services WHERE slug = 'continuacion'`);
  serviceId = svc.id;
  const fd = new FormData(); fd.append('deposit_amount', '50'); fd.append('duration_minutes', '120');
  assert.equal((await call('PUT', '/api/admin/c/services/' + serviceId, { admin: true, form: fd })).status, 200);
  const day = await call('GET', `/api/public/availability/day?date=${DAY}&service=${serviceId}`);
  assert.equal(day.data.status, 'available');
  assert.ok(day.data.starts.includes('10:00'));
});

test('crear una reserva (bloqueo temporal + datos + fotos)', async () => {
  const hold = await call('POST', '/api/public/holds', { body: { date: DAY, start_time: '10:00', service_id: serviceId } });
  assert.equal(hold.status, 201);
  // Mientras está bloqueado, el horario aparece ocupado para los demás
  const day = await call('GET', `/api/public/availability/day?date=${DAY}`);
  assert.equal(day.data.slots.find((s) => s.time === '10:00').status, 'busy');
  const fd = new FormData();
  Object.entries({ service_id: serviceId, date: DAY, start_time: '10:00', hold_token: hold.data.token, client_name: 'Cliente Prueba', phone: '(214) 555-0100',
    email: 'cliente@example.test', tattoo_type: 'Fine line', size: 'Pequeño', body_part: 'Antebrazo', description: 'Continuación del floral', budget: '$200', accept_policies: '1' })
    .forEach(([k, v]) => fd.append(k, String(v)));
  fd.append('references', imgBlob(), 'ref.jpg');
  const r = await call('POST', '/api/public/bookings', { form: fd });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  booking = r.data;
  assert.equal(booking.booking.status, 'awaiting_deposit');
  assert.equal(booking.booking.payment_status, 'pending');
  assert.equal(booking.booking.deposit_amount, 50);
  apptId = q.get('SELECT id FROM appointments WHERE code = ?', booking.code).id;
  // La reserva persiste en la base de datos
  assert.equal(q.get('SELECT COUNT(*) n FROM appointment_files WHERE appointment_id = ?', apptId).n, 1);
});

test('no se puede reservar dos veces el mismo horario', async () => {
  const hold = await call('POST', '/api/public/holds', { body: { date: DAY, start_time: '10:00', service_id: serviceId } });
  assert.equal(hold.status, 409);
  // Un horario que se solapa (11:00 con una cita de 10:00–12:00) también se rechaza
  const overlap = await call('POST', '/api/public/holds', { body: { date: DAY, start_time: '11:00', service_id: serviceId } });
  assert.equal(overlap.status, 409);
  // Reserva sin bloqueo válido → rechazada
  const fd = new FormData();
  Object.entries({ service_id: serviceId, date: DAY, start_time: '10:00', hold_token: 'falso', client_name: 'Otra Persona', phone: '2145550101', email: 'otra@example.test', accept_policies: '1' }).forEach(([k, v]) => fd.append(k, String(v)));
  assert.equal((await call('POST', '/api/public/bookings', { form: fd })).status, 409);
  // Dos clientes compitiendo por el mismo horario libre: solo uno lo obtiene
  const [a, b] = await Promise.all([
    call('POST', '/api/public/holds', { body: { date: DAY, start_time: '14:00', service_id: serviceId } }),
    call('POST', '/api/public/holds', { body: { date: DAY, start_time: '14:00', service_id: serviceId } }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [201, 409]);
  await call('DELETE', '/api/public/holds/' + (a.status === 201 ? a.data.token : b.data.token));
});

test('enlace privado del cliente requiere token', async () => {
  assert.equal((await call('GET', `/api/public/bookings/${booking.code}`, { token: 'incorrecto' })).status, 404);
  const r = await call('GET', `/api/public/bookings/${booking.code}`, { token: booking.token });
  assert.equal(r.status, 200);
  assert.equal(r.data.can_upload_proof, true);
});

test('subir comprobante NO confirma la cita', async () => {
  const fd = new FormData(); fd.append('proof', imgBlob(), 'zelle.jpg'); fd.append('method', 'Zelle');
  const r = await call('POST', `/api/public/bookings/${booking.code}/proof`, { form: fd, token: booking.token });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.payment_status, 'proof_received');
  assert.equal(r.data.status, 'awaiting_deposit');
  // Un archivo que no es imagen ni PDF se rechaza
  const bad = new FormData(); bad.append('proof', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'x.png');
  assert.equal((await call('POST', `/api/public/bookings/${booking.code}/proof`, { form: bad, token: booking.token })).status, 400);
  // El panel ve el comprobante y la notificación
  const d = await call('GET', '/api/admin/appointments/' + apptId, { admin: true });
  const proof = d.data.files.find((f) => f.kind === 'proof');
  assert.ok(proof);
  assert.equal((await call('GET', '/api/admin/files/' + proof.id, { admin: true })).status, 200);
  const n = await call('GET', '/api/admin/notifications', { admin: true });
  assert.ok(n.data.panel.some((x) => x.event === 'proof_received'));
  // Sin credenciales de correo, el envío no se simula
  assert.ok(n.data.outbound.every((x) => x.status === 'not_configured'));
});

test('verificar un pago (solo manual y con confirmación)', async () => {
  const noConfirm = await call('POST', `/api/admin/appointments/${apptId}/payment`, { admin: true, body: { to: 'verified', amount: 50 } });
  assert.equal(noConfirm.status, 400);
  const r = await call('POST', `/api/admin/appointments/${apptId}/payment`, { admin: true, body: { to: 'verified', amount: 50, method: 'Zelle', confirm_received: '1' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.status, 'confirmed');
  assert.equal(r.data.payment_status, 'verified');
  assert.ok(r.data.payments.some((p) => p.to_status === 'verified' && p.actor === 'admin:' + ADMIN_EMAIL));
  const dash = await call('GET', '/api/admin/dashboard', { admin: true });
  assert.equal(dash.data.incomeMonth.total >= 50, true);
  // El calendario público muestra el horario como ocupado, sin datos personales
  const day = await call('GET', `/api/public/availability/day?date=${DAY}`);
  assert.equal(day.data.slots.find((s) => s.time === '10:00').status, 'busy');
  assert.ok(!JSON.stringify(day.data).includes('Cliente Prueba'));
});

test('cancelar una cita libera el horario', async () => {
  const r = await call('POST', `/api/admin/appointments/${apptId}/cancel`, { admin: true, body: { reason: 'Prueba de cancelación' } });
  assert.equal(r.status, 200);
  assert.equal(r.data.status, 'cancelled');
  const day = await call('GET', `/api/public/availability/day?date=${DAY}&service=${serviceId}`);
  assert.equal(day.data.slots.find((s) => s.time === '10:00').status, 'available');
  assert.ok(day.data.starts.includes('10:00'));
});

test('crear y modificar una promoción se refleja en la web', async () => {
  const fd = new FormData();
  Object.entries({ title: 'Promo de prueba', price_promo: '99', active: '1', bookable: '1', recurrence: 'none', recurrence_days: '[]', starts_on: U.todayLocal(), ends_on: U.addDays(U.todayLocal(), 5) }).forEach(([k, v]) => fd.append(k, v));
  fd.append('image', imgBlob(), 'promo.jpg');
  const c = await call('POST', '/api/admin/c/promotions', { admin: true, form: fd });
  assert.equal(c.status, 201);
  const id = c.data.ids[0];
  let site = (await call('GET', '/api/public/site')).data;
  assert.ok(site.promotions.active.some((p) => p.id === id && p.price_promo === 99));
  // Modificar: precio nuevo y programarla para el futuro → pasa a "próximamente"
  const up = new FormData(); up.append('price_promo', '89'); up.append('starts_on', U.addDays(U.todayLocal(), 2));
  assert.equal((await call('PUT', '/api/admin/c/promotions/' + id, { admin: true, form: up })).status, 200);
  site = (await call('GET', '/api/public/site')).data;
  assert.ok(!site.promotions.active.some((p) => p.id === id));
  assert.ok(site.promotions.upcoming.some((p) => p.id === id && p.price_promo === 89));
  // Vencida → desaparece de activas y próximas
  const exp = new FormData(); exp.append('starts_on', U.addDays(U.todayLocal(), -10)); exp.append('ends_on', U.addDays(U.todayLocal(), -1));
  await call('PUT', '/api/admin/c/promotions/' + id, { admin: true, form: exp });
  site = (await call('GET', '/api/public/site')).data;
  assert.ok(!site.promotions.active.some((p) => p.id === id) && !site.promotions.upcoming.some((p) => p.id === id));
  // La HTML pública también refleja los cambios
  const html = await (await fetch(BASE + '/')).text();
  assert.ok(html.includes('SILMARYS FONTANILLA'));
});

test('subir fotos al portafolio', async () => {
  const before = (await call('GET', '/api/public/site')).data.portfolio.length;
  const fd = new FormData(); fd.append('title', 'Nueva pieza'); fd.append('category_id', ''); fd.append('featured', '0');
  fd.append('image', imgBlob(), 'a.jpg'); fd.append('image', imgBlob(), 'b.jpg');
  const r = await call('POST', '/api/admin/c/portfolio', { admin: true, form: fd });
  assert.equal(r.status, 201);
  const site = (await call('GET', '/api/public/site')).data;
  assert.equal(site.portfolio.length, before + 2);
  const item = site.portfolio.find((p) => p.title === 'Nueva pieza');
  const img = await fetch(BASE + item.image);
  assert.equal(img.status, 200);
  // Eliminar una foto
  assert.equal((await call('DELETE', '/api/admin/c/portfolio/' + item.id, { admin: true })).status, 200);
  assert.equal((await call('GET', '/api/public/site')).data.portfolio.length, before + 1);
});

test('bloquear un día lo vuelve no disponible', async () => {
  const blockDay = U.addDays(DAY, 1);
  const r = await call('POST', '/api/admin/blocks', { admin: true, body: { date: blockDay, full_day: '1', reason: 'Vacaciones' } });
  assert.equal(r.status, 201);
  const day = await call('GET', `/api/public/availability/day?date=${blockDay}`);
  assert.equal(day.data.status, 'unavailable');
  assert.ok(!JSON.stringify(day.data).includes('Vacaciones'));
  const month = await call('GET', '/api/public/availability/month?month=' + blockDay.slice(0, 7));
  assert.equal(month.data.days.find((d) => d.date === blockDay).status, 'unavailable');
});

test('diseño personalizado queda en revisión sin fecha y se aprueba después', async () => {
  const custom = q.get(`SELECT id FROM services WHERE slug = 'personalizado'`).id;
  const fd = new FormData();
  Object.entries({ service_id: custom, client_name: 'Idea Personalizada', phone: '2145550102', email: 'idea@example.test', description: 'Un colibrí fine line', accept_policies: '1' }).forEach(([k, v]) => fd.append(k, v));
  const r = await call('POST', '/api/public/bookings', { form: fd });
  assert.equal(r.status, 201);
  assert.equal(r.data.booking.status, 'pending_review');
  assert.equal(r.data.booking.date, null);
  const id = q.get('SELECT id FROM appointments WHERE code = ?', r.data.code).id;
  const ap = await call('POST', `/api/admin/appointments/${id}/approve`, { admin: true, body: { date: DAY, start_time: '15:00', deposit_amount: '60', duration: '120' } });
  assert.equal(ap.status, 200, JSON.stringify(ap.data));
  assert.equal(ap.data.status, 'awaiting_deposit');
  const day = await call('GET', `/api/public/availability/day?date=${DAY}`);
  assert.equal(day.data.slots.find((s) => s.time === '15:00').status, 'busy');
});

test('el cliente puede cancelar desde su enlace', async () => {
  const hold = await call('POST', '/api/public/holds', { body: { date: DAY, start_time: '12:00', service_id: serviceId } });
  const fd = new FormData();
  Object.entries({ service_id: serviceId, date: DAY, start_time: '12:00', hold_token: hold.data.token, client_name: 'Cancela Cliente', phone: '2145550103', email: 'c@example.test', accept_policies: '1' }).forEach(([k, v]) => fd.append(k, String(v)));
  const b = (await call('POST', '/api/public/bookings', { form: fd })).data;
  const r = await call('POST', `/api/public/bookings/${b.code}/cancel`, { token: b.token, body: { reason: 'No puedo asistir' } });
  assert.equal(r.status, 200);
  assert.equal(r.data.status, 'cancelled');
});

test('páginas públicas, SEO y archivos privados', async () => {
  const html = await (await fetch(BASE + '/portafolio')).text();
  assert.match(html, /<title>[^<]*Silmarys Fontanilla/i);
  assert.match(html, /application\/ld\+json/);
  assert.equal((await fetch(BASE + '/sitemap.xml')).status, 200);
  assert.match(await (await fetch(BASE + '/robots.txt')).text(), /Disallow: \/admin/);
  assert.equal((await fetch(BASE + '/uploads/private/x.jpg')).status, 404);
  assert.equal((await fetch(BASE + '/no-existe')).status, 404);
});
