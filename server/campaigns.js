'use strict';
// Promociones y novedades por correo.
// - La lista se forma con los correos de quienes reservaron o consultaron, más los que añade la dueña.
// - Cada correo lleva enlace de baja (firmado) y la dirección del estudio, como exige la ley CAN-SPAM de EE. UU.
// - Quien se da de baja nunca vuelve a recibir campañas (ni aunque vuelva a reservar).
// - Sin SMTP configurado no se envía ni se simula nada.
const crypto = require('crypto');
const cfg = require('./config');
const { q, getSetting, setSetting } = require('./db');
const D = require('./defaults');
const U = require('./util');
const N = require('./notify');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const site = () => ({ ...D.site, ...(getSetting('site') || {}) });
const contact = () => ({ ...D.contact, ...(getSetting('contact') || {}) });

// ---------- Lista de correos ----------
// Añade a la lista los correos de las reservas que aún no están (los dados de baja se conservan como baja).
function sync() {
  q.run(`INSERT OR IGNORE INTO mailing_list(email, name, source, created_at)
    SELECT lower(trim(email)), MAX(client_name), 'booking', MIN(created_at) FROM appointments
    WHERE email LIKE '%_@_%._%' GROUP BY lower(trim(email))`);
}
function list({ q: search = '', filter = 'active' } = {}) {
  sync();
  const rows = q.all(`SELECT m.*, (SELECT COUNT(*) FROM appointments a WHERE lower(trim(a.email)) = m.email) AS bookings
    FROM mailing_list m ORDER BY COALESCE(m.unsubscribed_at, 0) > 0, m.created_at DESC`);
  const s = String(search).trim().toLowerCase();
  const filtered = rows.filter((r) => (filter === 'all' || (filter === 'unsubscribed' ? r.unsubscribed_at : !r.unsubscribed_at))
    && (!s || r.email.includes(s) || r.name.toLowerCase().includes(s)));
  return {
    active: rows.filter((r) => !r.unsubscribed_at).length,
    unsubscribed: rows.filter((r) => r.unsubscribed_at).length,
    total: rows.length,
    list: filtered.slice(0, 1000),
  };
}
const activeRecipients = () => { sync(); return q.all('SELECT email, name FROM mailing_list WHERE unsubscribed_at IS NULL ORDER BY created_at'); };

function addContact({ email, name }) {
  const e = U.email(email, { required: true }).toLowerCase();
  const row = q.get('SELECT * FROM mailing_list WHERE email = ?', e);
  if (row?.unsubscribed_at) throw U.bad('Esta persona se dio de baja. Por ley solo ella puede volver a suscribirse.');
  if (row) throw U.bad('Ese correo ya está en la lista.');
  q.run(`INSERT INTO mailing_list(email, name, source, created_at) VALUES(?,?,'manual',?)`, e, U.str(name, { max: 80 }), Date.now());
  return e;
}
function removeContact(email, by) {
  const e = String(email || '').trim().toLowerCase();
  const r = q.run('UPDATE mailing_list SET unsubscribed_at = ?, unsubscribed_by = ? WHERE email = ? AND unsubscribed_at IS NULL', Date.now(), by, e);
  if (!r.changes) throw new U.HttpError(404, 'Ese correo no está activo en la lista.');
}

// ---------- Enlace de baja firmado ----------
function secret() {
  let s = getSetting('mailing_secret');
  if (!s) { s = crypto.randomBytes(32).toString('hex'); setSetting('mailing_secret', s); }
  return s;
}
const unsubToken = (email) => crypto.createHmac('sha256', secret()).update(String(email).toLowerCase()).digest('base64url').slice(0, 32);
const unsubUrl = (email) => `${cfg.SITE_URL}/baja?e=${encodeURIComponent(email)}&t=${unsubToken(email)}`;
function unsubscribe(email, token) {
  const e = String(email || '').trim().toLowerCase();
  if (!e || !token || !U.safeEqual(unsubToken(e), String(token))) throw U.bad('El enlace de baja no es válido.');
  const row = q.get('SELECT * FROM mailing_list WHERE email = ?', e);
  if (!row) q.run(`INSERT INTO mailing_list(email, name, source, created_at, unsubscribed_at, unsubscribed_by) VALUES(?, '', 'booking', ?, ?, 'cliente')`, e, Date.now(), Date.now());
  else if (!row.unsubscribed_at) q.run(`UPDATE mailing_list SET unsubscribed_at = ?, unsubscribed_by = 'cliente' WHERE email = ?`, Date.now(), e);
  return e;
}

// ---------- Contenido del correo ----------
function validate(body = {}) {
  const c = {
    subject: U.str(body.subject, { max: 150, required: true, label: 'Asunto' }),
    title: U.str(body.title, { max: 150, required: true, label: 'Título de la promoción' }),
    body: U.str(body.body, { max: 5000, required: true, label: 'Mensaje / oferta' }),
    deadline: body.deadline ? String(body.deadline) : null,
    cta_label: U.str(body.cta_label, { max: 40 }) || '',
    cta_url: String(body.cta_url || '').trim(),
  };
  if (c.deadline && !U.isDate(c.deadline)) throw U.bad('La fecha límite no es válida.');
  if (c.cta_label && !c.cta_url) c.cta_url = `${cfg.SITE_URL}/#reservar`;
  if (c.cta_url && !/^https?:\/\/[^\s"'<>]+$/i.test(c.cta_url)) throw U.bad('El enlace del botón debe empezar por https://');
  if (c.cta_url && !c.cta_label) c.cta_label = 'Reservar mi cita';
  return c;
}
const fmtDeadline = (d) => new Date(d + 'T12:00:00').toLocaleDateString('es-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

function render(c, email) {
  const s = site(); const ct = contact();
  const brand = s.brandName || 'Estudio';
  const address = [ct.studioName, ct.address, ct.city, ct.region].filter(Boolean).join(', ');
  const unsub = email ? unsubUrl(email) : `${cfg.SITE_URL}/baja`;
  const logo = s.logo ? (/^https?:/.test(s.logo) ? s.logo : cfg.SITE_URL + s.logo) : '';
  const paras = c.body.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#3b3434">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.subject)}</title></head>
<body style="margin:0;padding:0;background:#f4eeec;font-family:Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4eeec;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td align="center" style="background:#0b0909;padding:26px 24px">${logo ? `<img src="${esc(logo)}" alt="${esc(brand)}" height="48" style="display:block;height:48px;max-width:200px;margin:0 auto 8px">` : ''}
<div style="font-family:Georgia,'Times New Roman',serif;font-size:20px;letter-spacing:3px;color:#e3bcb6;text-transform:uppercase">${esc(brand)}</div></td></tr>
<tr><td style="padding:30px 28px 10px">
<h1 style="margin:0 0 16px;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.25;color:#1a1414;font-weight:normal">${esc(c.title)}</h1>
${paras}
${c.deadline ? `<p style="margin:4px 0 18px;font-size:14px;color:#8f6b6b"><strong>Válido hasta el ${esc(fmtDeadline(c.deadline))}.</strong></p>` : ''}
${c.cta_url ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:8px 0 22px"><tr><td style="border-radius:999px;background:#c99391"><a href="${esc(c.cta_url)}" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:bold;color:#2a1716;text-decoration:none;letter-spacing:1px">${esc(c.cta_label)}</a></td></tr></table>` : ''}
</td></tr>
<tr><td style="padding:18px 28px 26px;border-top:1px solid #efe6e3;font-size:12px;line-height:1.6;color:#8a7f7d">
${esc(brand)}${address ? ' · ' + esc(address) : ''}<br>
Recibes este correo porque reservaste o consultaste con nosotros.
<a href="${esc(unsub)}" style="color:#8f6b6b">Darme de baja</a></td></tr>
</table></td></tr></table></body></html>`;
  const text = [brand.toUpperCase(), '', c.title, '', c.body, c.deadline ? `\nVálido hasta el ${fmtDeadline(c.deadline)}.` : '',
    c.cta_url ? `\n${c.cta_label}: ${c.cta_url}` : '', '', '—', `${brand}${address ? ' · ' + address : ''}`,
    'Recibes este correo porque reservaste o consultaste con nosotros.', `Darme de baja: ${unsub}`].join('\n');
  return { subject: c.subject, html, text, unsub };
}

// ---------- Envío ----------
const PAUSE_MS = Number(process.env.MAILING_PAUSE_MS ?? 400); // pausa entre correos para no superar el límite del proveedor
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mailFor = (c, email) => {
  const m = render(c, email);
  return { to: email, subject: m.subject, html: m.html, text: m.text,
    headers: { 'List-Unsubscribe': `<${m.unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } };
};

async function sendTest(body, to) {
  if (!N.emailReady()) throw U.bad('El correo (SMTP) no está configurado: no se puede enviar. Configúralo en el servidor (ver guía).');
  const c = validate(body);
  try { await N.sendMail(mailFor(c, to)); } catch (e) { throw new U.HttpError(502, 'El servidor de correo rechazó el envío: ' + e.message); }
  return { to };
}

function start(body, { expected, actor }) {
  if (!N.emailReady()) throw U.bad('El correo (SMTP) no está configurado: no se puede enviar. Configúralo en el servidor (ver guía).');
  const c = validate(body);
  if (q.get(`SELECT 1 FROM campaigns WHERE status = 'sending'`)) throw U.bad('Ya hay un envío en curso. Espera a que termine.');
  const recipients = activeRecipients();
  if (!recipients.length) throw U.bad('No hay correos activos en la lista.');
  // La confirmación debe coincidir con la cantidad real: evita envíos por accidente o con datos desactualizados
  if (Number(expected) !== recipients.length) throw U.bad(`La lista cambió: ahora hay ${recipients.length} correos. Revisa y confirma de nuevo.`);
  const id = Number(q.run(`INSERT INTO campaigns(subject,title,body,deadline,cta_label,cta_url,status,total,created_by,created_at) VALUES(?,?,?,?,?,?,'sending',?,?,?)`,
    c.subject, c.title, c.body, c.deadline, c.cta_label, c.cta_url, recipients.length, actor, Date.now()).lastInsertRowid);
  setImmediate(() => run(id, c, recipients));
  return get(id);
}

async function run(id, c, recipients) {
  let sent = 0; let failed = 0; let lastError = '';
  for (const r of recipients) {
    // Si se dio de baja mientras se enviaba, se respeta
    if (q.get('SELECT 1 FROM mailing_list WHERE email = ? AND unsubscribed_at IS NOT NULL', r.email)) continue;
    try { await N.sendMail(mailFor(c, r.email)); sent++; } catch (e) { failed++; lastError = `${r.email}: ${e.message}`.slice(0, 400); }
    q.run('UPDATE campaigns SET sent = ?, failed = ?, last_error = ? WHERE id = ?', sent, failed, lastError, id);
    if (PAUSE_MS) await sleep(PAUSE_MS);
  }
  const status = !failed ? 'sent' : sent ? 'partial' : 'failed';
  q.run('UPDATE campaigns SET status = ?, finished_at = ? WHERE id = ?', status, Date.now(), id);
}

const get = (id) => q.get('SELECT * FROM campaigns WHERE id = ?', U.int(id));
const history = () => q.all('SELECT * FROM campaigns ORDER BY id DESC LIMIT 30');
// Si el servidor se reinició a mitad de un envío, ese envío queda marcado como interrumpido (no se repite solo)
q.run(`UPDATE campaigns SET status = 'interrupted', finished_at = ? WHERE status = 'sending'`, Date.now());

module.exports = { list, addContact, removeContact, unsubscribe, unsubToken, validate, render, sendTest, start, get, history };
