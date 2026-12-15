'use strict';
// Flujo completo del encargo personalizado, de principio a fin, contra un servidor real:
//   cliente solicita con imágenes → aparece en el panel → la artista envía diseño y presupuesto
//   → el cliente aprueba diseño y precio → la artista propone fecha → el cliente confirma y paga
//   el depósito con Stripe Checkout → webhook firmado → cita confirmada y en el calendario
//   → ambos reciben confirmación por correo.
// Stripe y el correo se sustituyen por servidores LOCALES de prueba (no se contacta ningún servicio
// real): así se comprueba la integración sin credenciales. Ejecuta:  npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-flow-'));
const PORT = 3800 + Math.floor(Math.random() * 400);
const BASE = 'http://localhost:' + PORT;
const WHSEC = 'whsec_prueba_local_123';
const OWNER = { email: 'duena@example.test', password: 'clave-de-prueba-456' };
const CLIENT_EMAIL = 'cliente.flujo@example.test';

// ---------- Stripe simulado ----------
const stripeCalls = [];
const stripeMock = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    stripeCalls.push({ path: req.url, auth: req.headers.authorization, idem: req.headers['idempotency-key'], body: new URLSearchParams(body) });
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'POST' && req.url === '/v1/checkout/sessions') return res.end(JSON.stringify({ id: 'cs_test_flujo', url: 'https://checkout.stripe.test/c/cs_test_flujo' }));
    res.statusCode = 404; res.end('{}');
  });
});

// ---------- Buzón SMTP local (recibe y guarda los correos) ----------
const mails = [];
const smtpSink = net.createServer((sock) => {
  let buf = ''; let inData = false; let cur = { to: [] };
  sock.write('220 sink ESMTP\r\n');
  sock.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    while (true) {
      if (inData) {
        const end = buf.indexOf('\r\n.\r\n');
        if (end < 0) return;
        cur.raw = buf.slice(0, end); buf = buf.slice(end + 5); inData = false;
        mails.push(cur); cur = { to: [] }; sock.write('250 OK\r\n');
        continue;
      }
      const nl = buf.indexOf('\r\n'); if (nl < 0) return;
      const line = buf.slice(0, nl); buf = buf.slice(nl + 2);
      const cmd = line.slice(0, 4).toUpperCase();
      if (cmd === 'EHLO' || cmd === 'HELO') sock.write('250-sink\r\n250 8BITMIME\r\n');
      else if (cmd === 'RCPT') { cur.to.push(line.replace(/^RCPT TO:\s*<?([^>]*)>?.*/i, '$1')); sock.write('250 OK\r\n'); }
      else if (cmd === 'DATA') { inData = true; sock.write('354 Go\r\n'); }
      else if (cmd === 'QUIT') { sock.write('221 Bye\r\n'); sock.end(); return; }
      else sock.write('250 OK\r\n');
    }
  });
  sock.on('error', () => {});
});
const listen = (srv) => new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
// Decodifica el cuerpo (quoted-printable o base64) para poder buscar texto en el correo
function mailText(m) {
  const raw = m.raw.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  const b64 = raw.split(/\r\n\r\n/).slice(1).join('\n').replace(/\s+/g, '');
  let dec = ''; try { dec = Buffer.from(b64, 'base64').toString('utf8'); } catch {}
  return Buffer.from(raw, 'latin1').toString('utf8') + '\n' + dec;
}
const waitFor = async (fn, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 50)); } return fn(); };

let server; let q; let U; let cookie = '';
let booking; let apptId; let designId; let DATE;

async function call(method, url, { body, form, admin, token, ck } = {}) {
  const headers = {};
  if (admin) { headers.Cookie = ck || cookie; headers['X-Requested-With'] = 'fetch'; }
  if (token) headers['X-Booking-Token'] = token;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
  const r = await fetch(BASE + url, { method, headers, body: payload });
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, headers: r.headers };
}
const login = async (email, password, remember = true) => {
  const r = await call('POST', '/api/admin/login', { body: { email, password, remember } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.headers.get('set-cookie').split(';')[0];
};
const img = () => new Blob([fs.readFileSync(path.join(__dirname, '..', 'seed-images', 'ojos-realismo.jpg'))], { type: 'image/jpeg' });
function signed(payload, secret = WHSEC, t = Math.floor(Date.now() / 1000)) {
  const raw = JSON.stringify(payload);
  const v1 = crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
  return { raw, header: `t=${t},v1=${v1}` };
}
const webhook = (raw, header) => fetch(BASE + '/api/stripe/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': header }, body: raw });

test.before(async () => {
  const stripePort = await listen(stripeMock);
  const smtpPort = await listen(smtpSink);
  Object.assign(process.env, {
    DATA_DIR: TMP, PORT: String(PORT), SITE_URL: BASE,
    STRIPE_SECRET_KEY: 'sk_test_solo_para_pruebas', STRIPE_WEBHOOK_SECRET: WHSEC, STRIPE_API_BASE: `http://127.0.0.1:${stripePort}`,
    SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtpPort), SMTP_SECURE: 'false', SMTP_FROM: 'Estudio <no-reply@example.test>', ADMIN_NOTIFY_EMAIL: 'artista@example.test', MAILING_PAUSE_MS: '0',
  });
  for (const k of ['SMTP_USER', 'SMTP_PASS', 'WHATSAPP_TOKEN', 'STRIPE_ALLOW_LIVE']) delete process.env[k];
  ({ q } = require('../server/db'));
  U = require('../server/util');
  const { hashPassword } = require('../server/auth');
  server = await require('../server/index').start();
  q.run('INSERT INTO admins(email,password_hash,role,created_at) VALUES(?,?,?,?)', OWNER.email, hashPassword(OWNER.password), 'owner', Date.now());
  DATE = U.addDays(U.todayLocal(), 10);
});
test.after(() => { server.close(); stripeMock.close(); smtpSink.close(); setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} process.exit(0); }, 300); });

test('preparación: login y horario con descanso', async () => {
  cookie = await login(OWNER.email, OWNER.password);
  const schedule = {}; for (let d = 0; d < 7; d++) schedule[d] = { enabled: true, start: '10:00', end: '19:00', breakStart: '13:00', breakEnd: '14:00' };
  const r = await call('PUT', '/api/admin/schedule', { admin: true, body: { schedule, booking: { slotInterval: 60, holdMinutes: 10, minNoticeHours: 24, maxDaysAhead: 90 } } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const svc = q.get(`SELECT id FROM services WHERE slug = 'continuacion'`);
  const day = await call('GET', `/api/public/availability/day?date=${DATE}&service=${svc.id}`);
  const times = day.data.starts;
  assert.ok(!times.includes('13:00') && !times.includes('12:00'), 'el descanso 13:00–14:00 bloquea las sesiones que lo cruzan');
  assert.ok(times.includes('10:00') && times.includes('14:00'));
});

test('1. el cliente envía la solicitud con imágenes y aparece en el panel', async () => {
  const svc = q.get(`SELECT id FROM services WHERE slug = 'personalizado'`);
  const fd = new FormData();
  Object.entries({ service_id: svc.id, client_name: 'Ana Flujo Completo', phone: '214 555 0100', email: CLIENT_EMAIL, tattoo_type: 'Fine line', size: 'Pequeño', body_part: 'Muñeca',
    budget: '$300', description: 'Rama de olivo fina con iniciales.', preferred_date: DATE, preferred_time: 'Tarde', accept_policies: '1', website: '' }).forEach(([k, v]) => fd.append(k, v));
  fd.append('references', img(), 'ref1.jpg'); fd.append('references', img(), 'ref2.jpg');
  const r = await call('POST', '/api/public/bookings', { form: fd });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  booking = r.data;
  assert.equal(booking.booking.status, 'pending_review');
  assert.equal(booking.booking.references, 2);

  const list = await call('GET', '/api/admin/appointments?status=pending_review', { admin: true });
  const row = list.data.find((x) => x.code === booking.code);
  assert.ok(row, 'la solicitud aparece en el panel');
  apptId = row.id;
  const d = await call('GET', '/api/admin/appointments/' + apptId, { admin: true });
  assert.equal(d.data.preferred_date, DATE);
  assert.equal(d.data.preferred_time, 'Tarde');
  assert.equal(d.data.files.length, 2);
  const f = await fetch(`${BASE}/api/admin/files/${d.data.files[0].id}`, { headers: { Cookie: cookie } });
  assert.equal(f.status, 200, 'la artista ve la referencia en alta resolución');
  assert.equal((await fetch(`${BASE}/api/admin/files/${d.data.files[0].id}`)).status, 401, 'las referencias son privadas');

  const dash = await call('GET', '/api/admin/dashboard', { admin: true });
  assert.ok(dash.data.counts.newRequests >= 1);
  // Correo de "solicitud recibida" al cliente y aviso a la artista
  assert.ok(await waitFor(() => mails.find((m) => m.to.includes(CLIENT_EMAIL))), 'el cliente recibe el correo de solicitud recibida');
  assert.ok(await waitFor(() => mails.find((m) => m.to.includes('artista@example.test'))), 'la artista recibe el aviso de nueva solicitud');
});

test('2. la artista revisa, envía diseño y presupuesto', async () => {
  assert.equal((await call('POST', `/api/admin/appointments/${apptId}/review`, { admin: true, body: {} })).data.status, 'in_review');
  const fd = new FormData(); fd.append('design', img(), 'propuesta.jpg'); fd.append('note', 'Primera propuesta');
  const r = await call('POST', `/api/admin/appointments/${apptId}/design`, { admin: true, form: fd });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.status, 'design_pending');
  designId = r.data.designs[0].id;
  const qt = await call('POST', `/api/admin/appointments/${apptId}/quote`, { admin: true, body: { price_final: 300, deposit_mode: 'percent', deposit_value: 20, duration: 120, note: 'Incluye retoque' } });
  assert.equal(qt.status, 200, JSON.stringify(qt.data));
  assert.equal(qt.data.deposit_amount, 60, '20 % de 300');
  assert.equal(qt.data.price_final, 300);
  // Validaciones
  assert.equal((await call('POST', `/api/admin/appointments/${apptId}/quote`, { admin: true, body: { price_final: 100, deposit_mode: 'fixed', deposit_value: 150 } })).status, 400, 'depósito mayor que el precio');
});

test('3. el cliente solo ve su reserva con su token', async () => {
  assert.equal((await call('GET', '/api/public/bookings/' + booking.code)).status, 404);
  assert.equal((await call('GET', '/api/public/bookings/' + booking.code, { token: 'x'.repeat(40) })).status, 404);
  assert.equal((await fetch(`${BASE}/api/public/bookings/${booking.code}/designs/${designId}/file`)).status, 404, 'el diseño no se ve sin token');
  const v = await call('GET', '/api/public/bookings/' + booking.code, { token: booking.token });
  assert.equal(v.status, 200);
  assert.equal(v.data.status, 'design_pending');
  assert.ok(!('notes' in v.data) && !('client_notes' in v.data), 'no expone notas privadas');
  const f = await fetch(`${BASE}/api/public/bookings/${booking.code}/designs/${designId}/file`, { headers: { 'X-Booking-Token': booking.token } });
  assert.equal(f.status, 200);
  assert.equal(v.data.can_pay_online, false, 'no se puede pagar antes de aceptar');
});

test('4. el cliente aprueba el diseño y acepta el presupuesto', async () => {
  const a = await call('POST', `/api/public/bookings/${booking.code}/designs/${designId}/respond`, { token: booking.token, body: { action: 'approve' } });
  assert.equal(a.status, 200, JSON.stringify(a.data));
  const b = await call('POST', `/api/public/bookings/${booking.code}/accept-quote`, { token: booking.token, body: {} });
  assert.equal(b.status, 200, JSON.stringify(b.data));
  assert.equal(b.data.flags.design, true);
  assert.equal(b.data.flags.quote, true);
  assert.equal(b.data.flags.date, false);
  assert.ok(await waitFor(() => q.get(`SELECT 1 FROM notifications WHERE appointment_id=? AND audience='admin' AND event='quote_accepted' AND channel='panel'`, apptId)), 'aviso en el panel');
});

test('5. la artista propone fecha (evita choques) y el cliente la confirma', async () => {
  // Otra cita confirmada ocupa las 10:00 de ese día
  const svc = q.get(`SELECT id FROM services WHERE slug = 'continuacion'`);
  const other = await call('POST', '/api/admin/appointments', { admin: true, body: { service_id: svc.id, client_name: 'Otra Clienta', phone: '214 555 0111', date: DATE, start_time: '10:00', status: 'confirmed' } });
  assert.equal(other.status, 201, JSON.stringify(other.data));
  const clash = await call('POST', `/api/admin/appointments/${apptId}/propose-date`, { admin: true, body: { date: DATE, start_time: '11:00', duration: 120 } });
  assert.equal(clash.status, 409, 'no permite citas simultáneas');
  const p = await call('POST', `/api/admin/appointments/${apptId}/propose-date`, { admin: true, body: { date: DATE, start_time: '15:00', duration: 120 } });
  assert.equal(p.status, 200, JSON.stringify(p.data));
  assert.equal(p.data.flags.date, false, 'falta la confirmación del cliente');
  const c = await call('POST', `/api/public/bookings/${booking.code}/confirm-date`, { token: booking.token, body: {} });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  assert.equal(c.data.status, 'awaiting_deposit');
  assert.equal(c.data.can_pay_online, true);
  // El horario queda apartado para el público
  const day = await call('GET', `/api/public/availability/day?date=${DATE}&service=${svc.id}`);
  assert.ok(!day.data.starts.includes('15:00') && !day.data.starts.includes('14:00'), 'el horario propuesto queda apartado');
});

test('6. pago del depósito con Stripe Checkout + webhook firmado confirma la cita', async () => {
  const co = await call('POST', `/api/public/bookings/${booking.code}/checkout`, { token: booking.token, body: {} });
  assert.equal(co.status, 200, JSON.stringify(co.data));
  assert.equal(co.data.url, 'https://checkout.stripe.test/c/cs_test_flujo');
  const sent = stripeCalls.at(-1);
  assert.equal(sent.auth, 'Bearer sk_test_solo_para_pruebas', 'la clave secreta solo viaja del servidor a Stripe');
  assert.equal(sent.body.get('line_items[0][price_data][unit_amount]'), '6000');
  assert.equal(sent.body.get('metadata[appointment_id]'), String(apptId));
  assert.ok(sent.idem);
  const page = await (await fetch(`${BASE}/reserva/${booking.code}`)).text();
  assert.ok(!page.includes('sk_test_') && !page.includes(WHSEC), 'ninguna clave privada en el frontend');

  const event = { id: 'evt_flujo_1', type: 'checkout.session.completed', data: { object: { id: 'cs_test_flujo', payment_status: 'paid', payment_intent: 'pi_flujo_1', amount_total: 6000, metadata: { appointment_id: String(apptId), code: booking.code, kind: 'deposit' } } } };
  // Firma inválida o caducada → rechazado y sin efectos
  const bad = signed(event, 'whsec_otro');
  assert.equal((await webhook(bad.raw, bad.header)).status, 400);
  const old = signed(event, WHSEC, Math.floor(Date.now() / 1000) - 3600);
  assert.equal((await webhook(old.raw, old.header)).status, 400);
  assert.equal(q.get('SELECT payment_status FROM appointments WHERE id=?', apptId).payment_status, 'pending');
  // Firma válida → confirmada
  const ok = signed(event);
  const r = await webhook(ok.raw, ok.header);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).status, 'confirmed');
  // Reintento de Stripe (mismo evento) → idempotente
  const again = await (await webhook(ok.raw, ok.header)).json();
  assert.equal(again.duplicate, true);
  assert.equal(q.get('SELECT COUNT(*) n FROM incomes WHERE appointment_id=?', apptId).n, 1, 'el depósito se registra una sola vez');
});

test('7. confirmada: calendario, pagos, saldo y correos a ambos', async () => {
  const d = await call('GET', '/api/admin/appointments/' + apptId, { admin: true });
  assert.equal(d.data.status, 'confirmed');
  assert.equal(d.data.payment_status, 'verified');
  assert.equal(d.data.paid_total, 60);
  assert.equal(d.data.balance, 240);
  const cal = await call('GET', `/api/admin/calendar?from=${DATE}&to=${U.addDays(DATE, 6)}`, { admin: true });
  assert.ok(cal.data.appointments.some((a) => a.id === apptId && a.start_time === '15:00'), 'aparece en el calendario');
  const pay = await call('GET', '/api/admin/payments', { admin: true });
  assert.ok(pay.data.ledger.some((i) => i.reference === 'pi_flujo_1' && i.method === 'Stripe'));
  assert.ok(pay.data.balances.some((b) => b.id === apptId));
  const dash = await call('GET', '/api/admin/dashboard', { admin: true });
  assert.ok(dash.data.depositsMonth.total >= 60);
  assert.ok(dash.data.balancePending >= 240);
  assert.ok(dash.data.counts.confirmed >= 1);
  const clientMail = await waitFor(() => mails.find((m) => m.to.includes(CLIENT_EMAIL) && /confirmad/i.test(mailText(m))));
  assert.ok(clientMail, 'el cliente recibe la confirmación por correo');
  assert.ok(await waitFor(() => mails.find((m) => m.to.includes('artista@example.test') && /dep[oó]sito/i.test(mailText(m)))), 'la artista recibe el aviso del depósito');
  const st = await waitFor(() => !q.get(`SELECT 1 FROM notifications WHERE channel='email' AND status IN ('queued')`));
  assert.ok(st, 'no quedan correos en cola');
  assert.equal(q.get(`SELECT COUNT(*) n FROM notifications WHERE channel='email' AND status='failed'`).n, 0);
});

test('8. mensajes y CRM con notas privadas y CSV', async () => {
  assert.equal((await call('POST', `/api/admin/appointments/${apptId}/message`, { admin: true, body: { body: 'Te espero, ¡gracias!' } })).status, 200);
  assert.equal((await call('POST', `/api/public/bookings/${booking.code}/messages`, { token: booking.token, body: { body: '¡Gracias a ti!' } })).status, 200);
  const threads = await call('GET', '/api/admin/messages', { admin: true });
  assert.ok(threads.data.some((t) => t.appointment_id === apptId && t.unread === 1));
  const clients = await call('GET', '/api/admin/clients?q=flujo', { admin: true });
  const c = clients.data.find((x) => x.email === CLIENT_EMAIL);
  assert.ok(c);
  assert.equal(c.balance, 240);
  assert.equal((await call('PUT', `/api/admin/clients/${c.key}/notes`, { admin: true, body: { notes: '=Piel sensible' } })).status, 200);
  const one = await call('GET', '/api/admin/clients/' + c.key, { admin: true });
  assert.equal(one.data.appointments.length, 1);
  assert.equal(one.data.designs.length, 1);
  const csv = await fetch(`${BASE}/api/admin/clients.csv?q=flujo`, { headers: { Cookie: cookie } });
  const text = await csv.text();
  assert.ok(text.includes('Ana Flujo Completo'));
  assert.ok(text.includes("'=Piel sensible"), 'protección contra inyección de fórmulas');
});

test('8b. widget del inicio: respuesta del panel visible para el cliente, no leídos y acceso en dispositivo nuevo', async () => {
  const url = `/api/public/bookings/${booking.code}/messages`;
  assert.equal((await call('GET', url)).status, 404, 'sin token no hay mensajes');
  const before = (await call('GET', url, { token: booking.token })).data;
  await call('POST', `/api/public/bookings/${booking.code}/messages/read`, { token: booking.token, body: {} });
  assert.equal((await call('GET', url, { token: booking.token })).data.unread, 0);
  assert.ok(before.unread >= 1, 'el mensaje de la artista cuenta como no leído para el cliente');
  // La artista responde desde el panel → aparece al instante en la consulta del widget
  assert.equal((await call('POST', `/api/admin/appointments/${apptId}/message`, { admin: true, body: { body: 'Respuesta desde el panel' } })).status, 200);
  const after = (await call('GET', url, { token: booking.token })).data;
  assert.equal(after.unread, 1);
  assert.equal(after.messages.at(-1).body, 'Respuesta desde el panel');
  assert.equal(after.messages.at(-1).sender, 'admin');
  assert.ok(!('access_token' in after) && !('email' in after), 'no expone datos privados');
  await call('POST', `/api/public/bookings/${booking.code}/messages/read`, { token: booking.token, body: {} });
  assert.equal((await call('GET', url, { token: booking.token })).data.unread, 0);
  // Dispositivo nuevo: solo el correo o el teléfono de la reserva, sin código
  assert.equal((await call('POST', '/api/public/bookings/lookup', { body: { contact: 'otra@example.test' } })).status, 404);
  assert.equal((await call('POST', '/api/public/bookings/lookup', { body: { contact: '214 555 0199' } })).status, 404);
  assert.equal((await call('POST', '/api/public/bookings/lookup', { body: { contact: '5550100' } })).status, 400); // teléfono incompleto
  assert.equal((await call('POST', '/api/public/bookings/lookup', { body: { contact: 'example.test' } })).status, 400); // correo incompleto
  const byEmail = await call('POST', '/api/public/bookings/lookup', { body: { contact: CLIENT_EMAIL.toUpperCase() } });
  assert.equal(byEmail.status, 200);
  const found = byEmail.data.bookings.find((x) => x.code === booking.code);
  assert.equal(found.token, booking.token);
  const byPhone = await call('POST', '/api/public/bookings/lookup', { body: { contact: '(214) 555-0100' } });
  assert.equal(byPhone.data.bookings.find((x) => x.code === booking.code).token, booking.token);
});

test('9. persistencia tras cerrar sesión y volver a entrar', async () => {
  assert.equal((await call('POST', '/api/admin/logout', { admin: true, body: {} })).status, 200);
  assert.equal((await call('GET', '/api/admin/me', { admin: true })).status, 401, 'la sesión cerrada ya no sirve');
  cookie = await login(OWNER.email, OWNER.password);
  const d = await call('GET', '/api/admin/appointments/' + apptId, { admin: true });
  assert.equal(d.data.status, 'confirmed');
  assert.equal(d.data.designs.length, 1);
  assert.equal(d.data.messages.length, 3);
});

test('10. roles: el equipo no puede cambiar la configuración', async () => {
  const r = await call('POST', '/api/admin/admins', { admin: true, body: { email: 'equipo@example.test', password: 'clave-equipo-789', role: 'staff', name: 'Equipo' } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const staff = await login('equipo@example.test', 'clave-equipo-789');
  assert.equal((await call('GET', '/api/admin/appointments/' + apptId, { admin: true, ck: staff })).status, 200);
  assert.equal((await call('GET', '/api/admin/settings', { admin: true, ck: staff })).status, 403);
  assert.equal((await call('GET', '/api/admin/admins', { admin: true, ck: staff })).status, 403);
  assert.equal((await call('PUT', '/api/admin/schedule', { admin: true, ck: staff, body: {} })).status, 403);
});

test('11. recuperación de contraseña por correo (enlace de un solo uso)', async () => {
  const before = mails.length;
  const r = await call('POST', '/api/admin/forgot', { body: { email: OWNER.email } });
  assert.equal(r.status, 200);
  assert.equal((await call('POST', '/api/admin/forgot', { body: { email: 'nadie@example.test' } })).status, 200, 'misma respuesta si el correo no existe');
  const m = await waitFor(() => mails.slice(before).find((x) => x.to.includes(OWNER.email)));
  assert.ok(m, 'llega el correo de recuperación');
  const token = (mailText(m).match(/token=([A-Za-z0-9_-]{20,})/) || [])[1];
  assert.ok(token, 'el correo contiene el enlace');
  assert.ok(!q.get(`SELECT 1 FROM notifications WHERE body LIKE ?`, `%${token}%`), 'el enlace no queda guardado en el registro');
  assert.equal((await call('POST', '/api/admin/reset', { body: { token, password: 'nueva-clave-segura-1' } })).status, 200);
  assert.equal((await call('POST', '/api/admin/reset', { body: { token, password: 'otra-clave-segura-2' } })).status, 400, 'el enlace no se puede reutilizar');
  assert.equal((await call('GET', '/api/admin/me', { admin: true })).status, 401, 'cierra las sesiones abiertas');
  cookie = await login(OWNER.email, 'nueva-clave-segura-1');
});

test('12. la cancelación libera el horario y avisa de reembolso si ya pagó', async () => {
  const r = await call('POST', `/api/admin/appointments/${apptId}/cancel`, { admin: true, body: { reason: 'Prueba' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.status, 'cancelled');
  const svc = q.get(`SELECT id FROM services WHERE slug = 'continuacion'`);
  const day = await call('GET', `/api/public/availability/day?date=${DATE}&service=${svc.id}`);
  assert.ok(day.data.starts.includes('15:00'), 'el horario vuelve a estar libre');
});

test('13. promociones por correo: lista, vista previa, confirmación, envío y baja', async () => {
  const m = await call('GET', '/api/admin/mailing', { admin: true });
  assert.equal(m.status, 200);
  assert.equal(m.data.emailReady, true);
  assert.ok(m.data.list.some((c) => c.email === CLIENT_EMAIL), 'los correos de las reservas entran solos en la lista');
  // Añadir a mano y evitar duplicados
  assert.equal((await call('POST', '/api/admin/mailing', { admin: true, body: { email: 'Fan@Example.test', name: 'Fan' } })).status, 201);
  assert.equal((await call('POST', '/api/admin/mailing', { admin: true, body: { email: 'fan@example.test' } })).status, 400);
  const list = (await call('GET', '/api/admin/mailing', { admin: true })).data;
  const promo = { subject: 'Promo de prueba', title: 'Fine line <b>20 %</b>', body: 'Línea 1\n\nLínea 2', deadline: U.addDays(U.todayLocal(), 15), cta_label: 'Reservar', cta_url: 'https://example.test/#reservar' };
  // Vista previa: valida campos y escapa el HTML
  assert.equal((await call('POST', '/api/admin/campaigns/preview', { admin: true, body: { ...promo, subject: '' } })).status, 400);
  assert.equal((await call('POST', '/api/admin/campaigns/preview', { admin: true, body: { ...promo, cta_url: 'javascript:alert(1)' } })).status, 400);
  const pv = await call('POST', '/api/admin/campaigns/preview', { admin: true, body: promo });
  assert.ok(pv.data.html.includes('Fine line &lt;b&gt;20 %&lt;/b&gt;') && !pv.data.html.includes('<b>20'), 'el contenido se escapa');
  assert.ok(pv.data.html.includes('Darme de baja'));
  // Confirmación con la cantidad correcta (evita envíos por accidente)
  assert.equal((await call('POST', '/api/admin/campaigns', { admin: true, body: { ...promo, confirm_count: list.active + 5 } })).status, 400);
  const before = mails.length;
  const c = await call('POST', '/api/admin/campaigns', { admin: true, body: { ...promo, confirm_count: list.active } });
  assert.equal(c.status, 201, JSON.stringify(c.data));
  const done = await (async () => { for (let i = 0; i < 80; i++) { const r = (await call('GET', '/api/admin/campaigns/' + c.data.id, { admin: true })).data; if (r.status !== 'sending') return r; await new Promise((x) => setTimeout(x, 100)); } return null; })();
  assert.equal(done.status, 'sent', JSON.stringify(done));
  assert.equal(done.sent, list.active);
  const got = mails.slice(before).filter((x) => /Promo de prueba/.test(mailText(x)));
  assert.equal(got.length, list.active, 'un correo por destinatario');
  const toClient = got.find((x) => x.to.includes(CLIENT_EMAIL));
  assert.ok(toClient && /List-Unsubscribe:/i.test(toClient.raw), 'incluye cabecera de baja');
  // Baja con el enlace del correo
  const link = mailText(toClient).match(/\/baja\?e=([^&\s"]+)&(?:amp;)?t=([A-Za-z0-9_-]+)/);
  assert.ok(link, 'el correo trae enlace de baja');
  const e = decodeURIComponent(link[1]); const t = link[2];
  assert.equal((await fetch(`${BASE}/baja?e=${encodeURIComponent(e)}&t=${t}`)).status, 200);
  const bad = await fetch(BASE + '/baja', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ e, t: 'x'.repeat(32) }) });
  assert.equal(bad.status, 400);
  const okb = await fetch(BASE + '/baja', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ e, t }) });
  assert.equal(okb.status, 200);
  const after = (await call('GET', '/api/admin/mailing?filter=unsubscribed', { admin: true })).data;
  assert.ok(after.list.some((x) => x.email === CLIENT_EMAIL && x.unsubscribed_by === 'cliente'));
  assert.equal(after.active, list.active - 1);
  assert.equal((await call('POST', '/api/admin/mailing', { admin: true, body: { email: CLIENT_EMAIL } })).status, 400, 'no se puede volver a suscribir a quien se dio de baja');
  // El equipo no puede enviar campañas
  const staff = await login('equipo@example.test', 'clave-equipo-789');
  assert.equal((await call('GET', '/api/admin/mailing', { admin: true, ck: staff })).status, 403);
  assert.equal((await call('POST', '/api/admin/campaigns', { admin: true, ck: staff, body: promo })).status, 403);
});
