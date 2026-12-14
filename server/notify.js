'use strict';
// Notificaciones: panel (siempre), correo (SMTP) y WhatsApp Cloud API.
// Si un canal no tiene credenciales, NO se simula el envío: queda registrado como "not_configured".
const cfg = require('./config');
const { q, getSetting } = require('./db');
const U = require('./util');

let transporter = null;
const emailReady = () => !!(cfg.SMTP.host && cfg.SMTP.from);
const waReady = () => !!(cfg.WHATSAPP.token && cfg.WHATSAPP.phoneNumberId);

function getTransporter() {
  if (!transporter) {
    const nodemailer = require('nodemailer');
    transporter = nodemailer.createTransport({
      host: cfg.SMTP.host, port: cfg.SMTP.port, secure: cfg.SMTP.secure,
      auth: cfg.SMTP.user ? { user: cfg.SMTP.user, pass: cfg.SMTP.pass } : undefined,
    });
  }
  return transporter;
}

function record(n) {
  return Number(q.run(`INSERT INTO notifications(appointment_id,audience,channel,event,recipient,subject,body,status,error,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?)`, n.appointment_id ?? null, n.audience, n.channel, n.event, n.recipient || '', n.subject || '',
    n.body || '', n.status, n.error || '', Date.now()).lastInsertRowid);
}
const setStatus = (id, status, error = '') => q.run('UPDATE notifications SET status=?, error=? WHERE id=?', status, String(error).slice(0, 500), id);

function waNumber(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.length === 10) d = '1' + d; // número de EE. UU. sin código de país
  return d.length >= 11 ? d : '';
}

async function sendEmail(id, to, subject, text) {
  try {
    await getTransporter().sendMail({ from: cfg.SMTP.from, to, subject, text });
    setStatus(id, 'sent');
  } catch (e) { setStatus(id, 'failed', e.message); }
}
async function sendWhatsApp(id, to, text) {
  try {
    const r = await fetch(`https://graph.facebook.com/${cfg.WHATSAPP.apiVersion}/${cfg.WHATSAPP.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.WHATSAPP.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: text } }),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
    setStatus(id, 'sent');
  } catch (e) { setStatus(id, 'failed', e.message); }
}

function dispatch({ audience, event, appt, subject, body, email, whatsapp }) {
  const base = { appointment_id: appt ? appt.id : null, audience, event, subject, body };
  if (email) {
    if (emailReady()) { const id = record({ ...base, channel: 'email', recipient: email, status: 'queued' }); setImmediate(() => sendEmail(id, email, subject, body)); }
    else record({ ...base, channel: 'email', recipient: email, status: 'not_configured' });
  }
  const wa = waNumber(whatsapp);
  if (wa) {
    if (waReady()) { const id = record({ ...base, channel: 'whatsapp', recipient: wa, status: 'queued' }); setImmediate(() => sendWhatsApp(id, wa, `${subject}\n\n${body}`)); }
    else record({ ...base, channel: 'whatsapp', recipient: wa, status: 'not_configured' });
  }
}

// ---------- Plantillas ----------
const fmtDate = (d) => d ? new Date(d + 'T12:00:00Z').toLocaleDateString('es-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : 'fecha por definir';
const fmtTime = (t) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${U.pad(m)} ${h < 12 ? 'AM' : 'PM'}`; };
const money = (n) => n == null ? 'por confirmar' : `$${Number(n).toFixed(2)}`;
const manageLink = (a) => `${cfg.SITE_URL}/reserva/${a.code}?t=${a.access_token}`;
const when = (a) => a.date ? `${fmtDate(a.date)} a las ${fmtTime(a.start_time)}` : 'fecha por definir';

const D = require('./defaults');
const artist = () => (getSetting('site') || {}).brandName || D.site.brandName;
const beneficiary = () => (getSetting('booking') || {}).beneficiaryName || D.booking.beneficiaryName;
function studioFooter() {
  const c = { ...D.contact, ...(getSetting('contact') || {}) };
  return `\n\n— ${artist()} · ${c.studioName || ''}\n${[c.address, c.city, c.region].filter(Boolean).join(', ')}\nTodos los pagos deben ir a nombre de: ${beneficiary()}`;
}
function prepText() {
  const faq = getSetting('faq') || [];
  const item = faq.find((f) => /prepar/i.test(f.q));
  return item ? `\n\nCómo prepararte: ${item.a}` : '';
}

const CLIENT = {
  booking_received: (a) => [`Recibimos tu solicitud ${a.code}`,
    `Hola ${a.client_name}, recibimos tu solicitud de cita para ${when(a)}.\n\nEstado: pendiente. Tu cita NO está confirmada hasta que Silmarys verifique tu depósito (${money(a.deposit_amount)}).\n\nSigue tu reserva y sube tu comprobante aquí:\n${manageLink(a)}`],
  quote_received: (a) => [`Recibimos tu solicitud de diseño ${a.code}`,
    `Hola ${a.client_name}, Silmarys revisará tu idea y te propondrá fecha y cotización.\n\nPuedes ver el estado aquí:\n${manageLink(a)}`],
  date_proposed: (a) => [`Tu cita fue aprobada — ${a.code}`,
    `Hola ${a.client_name}, Silmarys aprobó tu solicitud para ${when(a)}.\n\nPara confirmarla envía el depósito de ${money(a.deposit_amount)} y sube tu comprobante aquí:\n${manageLink(a)}`],
  payment_verified: (a) => [`¡Cita confirmada! ${a.code}`,
    `Hola ${a.client_name}, Silmarys verificó tu depósito. Tu cita del ${when(a)} está CONFIRMADA.${prepText()}\n\nDetalles: ${manageLink(a)}`],
  confirmed: (a) => [`¡Cita confirmada! ${a.code}`,
    `Hola ${a.client_name}, tu cita del ${when(a)} está CONFIRMADA.${prepText()}\n\nDetalles: ${manageLink(a)}`],
  payment_rejected: (a, x) => [`Revisa tu comprobante — ${a.code}`,
    `Hola ${a.client_name}, no pudimos verificar tu pago.${x?.note ? `\nMotivo: ${x.note}` : ''}\n\nRecuerda que el pago debe ir a nombre de ${beneficiary()}. Puedes subir un nuevo comprobante aquí:\n${manageLink(a)}`],
  payment_received: (a) => [`Pago recibido — ${a.code}`,
    `Hola ${a.client_name}, recibimos tu depósito de ${money(a.deposit_amount)}. Tu cita quedará confirmada en cuanto completes los pasos pendientes en tu enlace:\n${manageLink(a)}`],
  rejected: (a, x) => [`Sobre tu solicitud ${a.code}`,
    `Hola ${a.client_name}, lamentablemente no podemos realizar tu solicitud.${x?.reason ? `\nMotivo: ${x.reason}` : ''}\n\nGracias por tu interés.`],
  design_sent: (a, x) => [`Tu diseño está listo para revisar — ${a.code}`,
    `Hola ${a.client_name}, ${artist()} te envió una propuesta de diseño.${x?.note ? `\n\n"${x.note}"` : ''}\n\nRevísalo y apruébalo o pide cambios aquí:\n${manageLink(a)}`],
  quote_sent: (a) => [`Tu presupuesto — ${a.code}`,
    `Hola ${a.client_name}, este es tu presupuesto:\nPrecio final: ${money(a.price_final)}\nDepósito para reservar: ${money(a.deposit_amount)}${a.date ? `\nFecha propuesta: ${when(a)}` : ''}${a.quote_note ? `\n\n${a.quote_note}` : ''}\n\nAcéptalo desde tu enlace privado:\n${manageLink(a)}`],
  date_offer: (a) => [`Fecha propuesta para tu cita — ${a.code}`,
    `Hola ${a.client_name}, te proponemos esta fecha: ${when(a)}.\n\nConfírmala desde tu enlace privado (el horario queda apartado para ti):\n${manageLink(a)}`],
  deposit_requested: (a) => [`Último paso: tu depósito — ${a.code}`,
    `Hola ${a.client_name}, ya está todo aprobado para ${when(a)}. Para confirmar la cita paga el depósito de ${money(a.deposit_amount)} desde tu enlace:\n${manageLink(a)}`],
  info_requested: (a, x) => [`Necesitamos un detalle de tu solicitud — ${a.code}`,
    `Hola ${a.client_name}, ${artist()} necesita que ajustes o completes tu solicitud:\n\n"${x?.body || ''}"\n\nResponde o sube nuevas referencias aquí:\n${manageLink(a)}`],
  message: (a, x) => [`Nuevo mensaje sobre tu cita ${a.code}`,
    `Hola ${a.client_name}, tienes un mensaje nuevo:\n\n"${x?.body || ''}"\n\nResponde desde tu enlace privado:\n${manageLink(a)}`],
  cancelled: (a, x) => [`Cita cancelada — ${a.code}`,
    `Hola ${a.client_name}, tu cita del ${when(a)} fue cancelada.${x?.reason ? `\nMotivo: ${x.reason}` : ''}\n\nSi tienes dudas, escríbele a Silmarys.`],
  rescheduled: (a, x) => [`Cambio de horario — ${a.code}`,
    `Hola ${a.client_name}, tu cita cambió${x?.from ? ` (antes: ${x.from})` : ''}.\nNueva fecha: ${when(a)}.\n\nDetalles: ${manageLink(a)}`],
  reminder_48: (a) => [`Recordatorio: tu cita es en 2 días`,
    `Hola ${a.client_name}, te recordamos tu cita del ${when(a)}.${prepText()}\n\nDetalles: ${manageLink(a)}`],
  reminder_24: (a) => [`Recordatorio: tu cita es mañana`,
    `Hola ${a.client_name}, mañana es tu cita: ${when(a)}.${prepText()}\n\nDetalles: ${manageLink(a)}`],
};

const ADMIN = {
  new_booking: (a) => [`Nueva solicitud de reserva ${a.code}`, `${a.client_name} (${a.phone}) solicitó cita para ${when(a)}.`],
  new_quote: (a) => [`Nueva solicitud de cotización ${a.code}`, `${a.client_name} (${a.phone}) envió una idea de diseño personalizado.`],
  proof_received: (a) => [`Comprobante recibido ${a.code}`, `${a.client_name} subió un comprobante de pago para ${when(a)}. Verifica que el dinero llegó a tu cuenta antes de confirmar.`],
  client_cancelled: (a) => [`Cancelación ${a.code}`, `${a.client_name} canceló su cita del ${when(a)}.`],
  design_approved: (a) => [`Diseño aprobado ${a.code}`, `${a.client_name} aprobó el diseño.`],
  design_changes: (a, x) => [`Cambios pedidos al diseño ${a.code}`, `${a.client_name} pidió cambios: "${x?.comment || ''}"`],
  quote_accepted: (a) => [`Presupuesto aceptado ${a.code}`, `${a.client_name} aceptó el presupuesto de ${money(a.price_final)} (depósito ${money(a.deposit_amount)}).`],
  date_confirmed: (a) => [`Fecha confirmada ${a.code}`, `${a.client_name} confirmó la fecha ${when(a)}.`],
  deposit_paid: (a, x) => [`Depósito pagado ${a.code}`, `${a.client_name} pagó ${money(x?.amount)} con Stripe (verificado por Stripe).${x?.warning ? '\n' + x.warning : ''}`],
  appointment_confirmed: (a) => [`Cita confirmada ${a.code}`, `La cita de ${a.client_name} quedó confirmada para ${when(a)}.`],
  client_message: (a, x) => [`Mensaje de ${a.client_name} (${a.code})`, x?.body || ''],
};

function notifyClient(event, appt, extra) {
  const t = CLIENT[event];
  if (!t || !appt) return;
  const [subject, body] = t(appt, extra);
  dispatch({ audience: 'client', event, appt, subject, body: body + studioFooter(), email: appt.email, whatsapp: appt.phone });
}

function notifyAdmin(event, appt, extra) {
  const t = ADMIN[event];
  if (!t) return;
  const [subject, body] = t(appt, extra);
  record({ appointment_id: appt?.id, audience: 'admin', channel: 'panel', event, subject, body, status: 'unread' });
  dispatch({ audience: 'admin', event, appt, subject, body: `${body}\n\nPanel: ${cfg.SITE_URL}/admin`, email: cfg.ADMIN_NOTIFY_EMAIL, whatsapp: cfg.ADMIN_NOTIFY_WHATSAPP });
}

// Recordatorios automáticos (48 h y 24 h antes) para citas confirmadas
function runReminders() {
  const today = U.todayLocal();
  const rows = q.all(`SELECT * FROM appointments WHERE status = 'confirmed' AND date BETWEEN ? AND ?`, today, U.addDays(today, 3));
  const now = Date.now();
  for (const a of rows) {
    const ms = U.localToUtcMs(a.date, a.start_time) - now;
    if (ms <= 0) continue;
    const r = U.jsonParse(a.reminders, {});
    let ev = null;
    if (ms <= 24 * 3600e3 && !r.r24) { ev = 'reminder_24'; r.r24 = now; r.r48 = r.r48 || now; }
    else if (ms <= 48 * 3600e3 && ms > 24 * 3600e3 && !r.r48) { ev = 'reminder_48'; r.r48 = now; }
    if (ev) {
      q.run('UPDATE appointments SET reminders = ? WHERE id = ?', JSON.stringify(r), a.id);
      notifyClient(ev, a);
    }
  }
}

// Correo de recuperación de contraseña. El enlace NO se guarda en el historial (es un secreto de un solo uso).
function sendPasswordReset(email, link) {
  const subject = 'Restablecer la contraseña del panel';
  const body = `Recibimos una solicitud para restablecer tu contraseña.\n\nAbre este enlace (válido 1 hora, un solo uso):\n${link}\n\nSi no fuiste tú, ignora este correo: tu contraseña no cambia.`;
  const base = { audience: 'admin', channel: 'email', event: 'password_reset', recipient: email, subject, body: '(enlace oculto por seguridad)' };
  if (!emailReady()) { record({ ...base, status: 'not_configured' }); return false; }
  const id = record({ ...base, status: 'queued' });
  setImmediate(() => sendEmail(id, email, subject, body));
  return true;
}

function status() {
  return { email: emailReady(), whatsapp: waReady(), adminEmail: !!cfg.ADMIN_NOTIFY_EMAIL, adminWhatsapp: !!cfg.ADMIN_NOTIFY_WHATSAPP };
}

// Envío directo con HTML (campañas). Lanza el error si el servidor de correo lo rechaza.
async function sendMail({ to, subject, text, html, headers }) {
  if (!emailReady()) throw new Error('El correo (SMTP) no está configurado.');
  return getTransporter().sendMail({ from: cfg.SMTP.from, to, subject, text, html, headers });
}

module.exports = { sendMail, notifyClient, notifyAdmin, runReminders, status, manageLink, sendPasswordReset, emailReady };
