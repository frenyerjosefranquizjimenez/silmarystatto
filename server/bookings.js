'use strict';
// Lógica de reservas compartida por la web pública y el panel administrativo.
const { q, tx, apptEvent } = require('./db');
const U = require('./util');
const A = require('./availability');
const N = require('./notify');
const { savePrivate } = require('./uploads');
const { isPromoActive } = require('./content');

const ACTIVE = A.BLOCKING_STATUSES;
const get = (id) => q.get('SELECT * FROM appointments WHERE id = ?', id);
const beneficiary = () => A.config().beneficiaryName || 'el beneficiario indicado';

function uniqueCode() {
  for (let i = 0; i < 10; i++) { const c = U.bookingCode(); if (!q.get('SELECT 1 FROM appointments WHERE code = ?', c)) return c; }
  throw new Error('No se pudo generar un código único');
}

// ---------- Bloqueo temporal de horario ----------
function createHold({ date, start, serviceId, ip }) {
  if (!U.isDate(date) || !U.isTime(start)) throw U.bad('Fecha u hora no válida.');
  const svc = q.get('SELECT * FROM services WHERE id = ? AND active = 1', serviceId);
  if (!svc) throw U.bad('Servicio no válido.');
  const c = A.config();
  return tx(() => {
    A.cleanupHolds();
    // Un visitante no puede acaparar horarios: máximo 2 bloqueos activos por IP.
    const mine = q.all('SELECT token FROM slot_holds WHERE ip = ? ORDER BY created_at', ip || '');
    if (mine.length >= 2) q.run('DELETE FROM slot_holds WHERE token = ?', mine[0].token);
    if (!A.isStartFree(date, start, svc.duration_minutes)) throw new U.HttpError(409, 'Ese horario acaba de ocuparse. Elige otro, por favor.');
    const token = U.randomToken(18);
    const expires = Date.now() + c.holdMinutes * 60000;
    q.run('INSERT INTO slot_holds(token,date,start_time,end_time,service_id,ip,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?)',
      token, date, start, U.fromMin(U.toMin(start) + svc.duration_minutes), svc.id, ip || '', expires, Date.now());
    return { token, expires_at: expires, hold_minutes: c.holdMinutes };
  });
}
const releaseHold = (token) => q.run('DELETE FROM slot_holds WHERE token = ?', String(token || ''));

// ---------- Reserva pública ----------
function createPublicBooking(body, files, ip) {
  if (body.website) throw U.bad('Solicitud no válida.'); // honeypot anti-spam
  const svc = q.get('SELECT * FROM services WHERE id = ? AND active = 1', U.int(body.service_id));
  if (!svc) throw U.bad('Selecciona un servicio.');

  const data = {
    client_name: U.str(body.client_name, { required: true, min: 3, max: 120, label: 'Nombre completo' }),
    phone: U.phone(body.phone, { required: true }),
    email: U.email(body.email, { required: true }),
    tattoo_type: U.str(body.tattoo_type, { max: 80, label: 'Tipo de tatuaje' }),
    size: U.str(body.size, { max: 80, label: 'Tamaño' }),
    body_part: U.str(body.body_part, { max: 80, label: 'Zona del cuerpo' }),
    description: U.str(body.description, { max: 3000, label: 'Descripción', required: !!svc.requires_review }),
    budget: U.str(body.budget, { max: 60, label: 'Presupuesto' }),
    preferred_date: null,
    preferred_time: U.str(body.preferred_time, { max: 60, label: 'Horario preferido' }),
  };
  if (body.preferred_date) {
    if (!U.isDate(body.preferred_date) || body.preferred_date < U.todayLocal()) throw U.bad('La fecha preferida no es válida.');
    data.preferred_date = body.preferred_date;
  }
  if (!U.bool(body.accept_policies)) throw U.bad('Debes aceptar las políticas de reserva para continuar.');

  let promo = null; let flash = null;
  if (body.promotion_id) {
    promo = q.get('SELECT * FROM promotions WHERE id = ?', U.int(body.promotion_id));
    if (!promo || !isPromoActive(promo) || !promo.bookable) throw U.bad('La promoción seleccionada ya no está disponible.');
  }
  if (body.flash_id) {
    flash = q.get('SELECT * FROM flash_designs WHERE id = ? AND active = 1', U.int(body.flash_id));
    if (!flash || flash.status !== 'available') throw U.bad('Ese diseño flash ya no está disponible.');
  }
  const refs = (files || []).filter((f) => f.fieldname === 'references').slice(0, 5);
  const saved = refs.map((f) => savePrivate(f)); // valida tipo antes de guardar nada en la BD

  const needsDate = !svc.requires_review;
  let deposit = svc.deposit_amount;
  let status; let payment;
  if (!needsDate) { status = 'pending_review'; payment = 'pending'; deposit = null; }
  else if (deposit == null) { status = 'pending_review'; payment = 'pending'; }
  else if (deposit === 0) { status = 'pending_review'; payment = 'not_required'; }
  else { status = 'awaiting_deposit'; payment = 'pending'; }

  const now = Date.now();
  const appt = tx(() => {
    let date = null; let start = null; let end = null;
    if (needsDate) {
      date = body.date; start = body.start_time;
      if (!U.isDate(date) || !U.isTime(start)) throw U.bad('Selecciona fecha y hora.');
      const hold = q.get('SELECT * FROM slot_holds WHERE token = ?', String(body.hold_token || ''));
      if (!hold || hold.expires_at < now || hold.date !== date || hold.start_time !== start) {
        throw new U.HttpError(409, 'Tu bloqueo temporal expiró. Vuelve a elegir el horario.');
      }
      if (!A.isStartFree(date, start, svc.duration_minutes, { excludeHoldToken: hold.token })) {
        throw new U.HttpError(409, 'Ese horario ya fue reservado por otra persona. Elige otro, por favor.');
      }
      end = U.fromMin(U.toMin(start) + svc.duration_minutes);
      releaseHold(hold.token);
    }
    const code = uniqueCode();
    const token = U.randomToken(24);
    const id = Number(q.run(`INSERT INTO appointments(code,access_token,service_id,promotion_id,flash_id,date,start_time,end_time,status,payment_status,deposit_amount,
      client_name,phone,email,tattoo_type,size,body_part,description,budget,preferred_date,preferred_time,source,policies_accepted_at,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      code, token, svc.id, promo?.id ?? null, flash?.id ?? null, date, start, end, status, payment, deposit,
      data.client_name, data.phone, data.email, data.tattoo_type, data.size, data.body_part, data.description, data.budget,
      data.preferred_date, data.preferred_time, 'web', now, now, now).lastInsertRowid);
    for (const f of saved) {
      q.run('INSERT INTO appointment_files(appointment_id,kind,stored_name,original_name,mime,size,created_at) VALUES(?,?,?,?,?,?,?)',
        id, 'reference', f.stored_name, f.original_name, f.mime, f.size, now);
    }
    apptEvent(id, 'created', needsDate ? `Reserva web para ${date} ${start}` : 'Solicitud de diseño personalizado', 'client');
    return get(id);
  });

  if (needsDate) { N.notifyAdmin('new_booking', appt); N.notifyClient('booking_received', appt); }
  else { N.notifyAdmin('new_quote', appt); N.notifyClient('quote_received', appt); }
  return appt;
}

function findForClient(code, token) {
  const a = q.get('SELECT * FROM appointments WHERE code = ?', String(code || '').toUpperCase());
  if (!a || !token || !U.safeEqual(a.access_token, token)) throw new U.HttpError(404, 'Reserva no encontrada. Revisa tu enlace.');
  return a;
}

// Mensajes de una cita para el cliente (widget del inicio y página de su reserva).
// "unread" = mensajes de la artista que el cliente aún no ha visto.
function clientMessages(a) {
  return {
    code: a.code, first_name: String(a.client_name || '').split(' ')[0], status: a.status, date: a.date,
    can_message: !['cancelled', 'rejected', 'completed', 'no_show'].includes(a.status),
    messages: q.all('SELECT id, sender, kind, body, created_at FROM messages WHERE appointment_id = ? ORDER BY id', a.id),
    unread: q.get(`SELECT COUNT(*) n FROM messages WHERE appointment_id = ? AND sender = 'admin' AND read_at IS NULL`, a.id).n,
  };
}
function markMessagesRead(a) {
  q.run(`UPDATE messages SET read_at = ? WHERE appointment_id = ? AND sender = 'admin' AND read_at IS NULL`, Date.now(), a.id);
}
// Recuperar el acceso en un dispositivo nuevo: código de reserva + correo o teléfono de esa misma reserva.
// Acceso al chat desde cualquier dispositivo con el correo o el teléfono de la reserva (sin código).
// El correo debe coincidir completo y el teléfono por sus últimos 10 dígitos. Devuelve todas las
// reservas de ese contacto (las más recientes primero) para mostrar sus conversaciones.
function lookupForClient(contact) {
  const c = String(contact || '').trim().toLowerCase();
  const isEmail = c.includes('@');
  const digits = c.replace(/\D/g, '').slice(-10);
  if (!c || (isEmail ? !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c) : digits.length !== 10)) {
    throw U.bad('Escribe el correo completo o el teléfono de 10 dígitos con el que reservaste.');
  }
  const rows = q.all('SELECT code, access_token, date, email, phone FROM appointments ORDER BY created_at DESC LIMIT 5000')
    .filter((a) => (isEmail ? String(a.email || '').toLowerCase() === c : String(a.phone || '').replace(/\D/g, '').slice(-10) === digits))
    .slice(0, 10);
  if (!rows.length) throw new U.HttpError(404, 'No encontramos reservas con ese correo o teléfono. Usa el mismo que pusiste al reservar.');
  return { bookings: rows.map((a) => ({ code: a.code, token: a.access_token, date: a.date })) };
}

function clientView(a) {
  const svc = q.get('SELECT name, duration_minutes FROM services WHERE id = ?', a.service_id);
  const promo = a.promotion_id ? q.get('SELECT title, price_promo FROM promotions WHERE id = ?', a.promotion_id) : null;
  const flash = a.flash_id ? q.get('SELECT name, price, promo_price FROM flash_designs WHERE id = ?', a.flash_id) : null;
  const proofs = q.all(`SELECT id, original_name, created_at FROM appointment_files WHERE appointment_id = ? AND kind = 'proof' ORDER BY id`, a.id);
  const lastReject = q.get(`SELECT note FROM payment_events WHERE appointment_id = ? AND to_status = 'rejected' ORDER BY id DESC LIMIT 1`, a.id);
  const W = require('./workflow');
  const S = require('./stripe');
  const flags = W.readyFlags(a);
  const paid = q.get('SELECT COALESCE(SUM(amount),0) t FROM incomes WHERE appointment_id = ?', a.id).t;
  return {
    code: a.code, status: a.status, payment_status: a.payment_status, date: a.date, start_time: a.start_time, end_time: a.end_time,
    deposit_amount: a.deposit_amount, service: svc?.name, promotion: promo, flash, client_name: a.client_name, phone: a.phone, email: a.email,
    tattoo_type: a.tattoo_type, size: a.size, body_part: a.body_part, description: a.description, budget: a.budget,
    preferred_date: a.preferred_date, preferred_time: a.preferred_time, created_at: a.created_at,
    proofs, reject_note: a.payment_status === 'rejected' ? (lastReject?.note || '') : '', cancel_reason: a.cancel_reason, reject_reason: a.reject_reason,
    // Propuesta del tatuador y respuestas del cliente
    price_final: a.price_final, deposit_mode: a.deposit_mode, deposit_value: a.deposit_value, quote_note: a.quote_note,
    quote_sent_at: a.quote_sent_at, quote_accepted_at: a.quote_accepted_at, date_proposed_at: a.date_proposed_at, date_confirmed_at: a.date_confirmed_at,
    session_minutes: a.session_minutes || (a.start_time && a.end_time ? U.toMin(a.end_time) - U.toMin(a.start_time) : svc?.duration_minutes),
    designs: q.all(`SELECT id, note, status, client_comment, mime, created_at, responded_at FROM designs WHERE appointment_id = ? AND status != 'superseded' ORDER BY id DESC`, a.id),
    messages: q.all('SELECT id, sender, kind, body, created_at FROM messages WHERE appointment_id = ? ORDER BY id', a.id),
    references: q.all(`SELECT id, original_name, created_at FROM appointment_files WHERE appointment_id = ? AND kind = 'reference' ORDER BY id`, a.id).length,
    paid_total: paid, balance: a.price_final != null ? Math.max(0, Math.round((a.price_final - paid) * 100) / 100) : null,
    flags: { design: flags.design, quote: flags.quote, date: flags.date, paid: flags.paid },
    can_upload_proof: canUploadProof(a), can_cancel: canClientCancel(a),
    can_pay_online: S.canPayOnline(a), can_message: ACTIVE.includes(a.status) || a.status === 'completed',
    can_confirm_date: !!a.date_proposed_at && !a.date_confirmed_at && ACTIVE.includes(a.status) && a.status !== 'confirmed',
    can_accept_quote: !!a.quote_sent_at && !a.quote_accepted_at && W.PIPELINE.includes(a.status),
  };
}

const canUploadProof = (a) => ['awaiting_deposit', 'pending_review'].includes(a.status) && ['pending', 'rejected', 'proof_received'].includes(a.payment_status) && !!a.date;
function canClientCancel(a) {
  if (!ACTIVE.includes(a.status)) return false;
  if (!a.date) return true;
  return U.localToUtcMs(a.date, a.start_time) > Date.now();
}

function uploadProof(a, files, body) {
  if (!canUploadProof(a)) throw U.bad('Esta reserva no admite comprobantes en este momento.');
  const proofs = (files || []).filter((f) => f.fieldname === 'proof').slice(0, 3);
  if (!proofs.length) throw U.bad('Adjunta la captura o comprobante de pago.');
  const method = U.str(body.method, { max: 60, label: 'Método de pago' });
  const note = U.str(body.note, { max: 500, label: 'Nota' });
  const saved = proofs.map((f) => savePrivate(f, { allowPdf: true }));
  const now = Date.now();
  tx(() => {
    for (const f of saved) q.run('INSERT INTO appointment_files(appointment_id,kind,stored_name,original_name,mime,size,created_at) VALUES(?,?,?,?,?,?,?)',
      a.id, 'proof', f.stored_name, f.original_name, f.mime, f.size, now);
    // Subir un comprobante NUNCA confirma la cita: solo cambia el estado a "comprobante recibido".
    q.run(`UPDATE appointments SET payment_status = 'proof_received', updated_at = ? WHERE id = ?`, now, a.id);
    q.run('INSERT INTO payment_events(appointment_id,from_status,to_status,amount,method,note,actor,created_at) VALUES(?,?,?,?,?,?,?,?)',
      a.id, a.payment_status, 'proof_received', a.deposit_amount, method, note, 'client', now);
  });
  const updated = get(a.id);
  N.notifyAdmin('proof_received', updated);
  return updated;
}

function releaseFlashIfNeeded(a) {
  if (!a.flash_id) return;
  const other = q.get(`SELECT 1 FROM appointments WHERE flash_id = ? AND id != ? AND status IN ('confirmed','completed')`, a.flash_id, a.id);
  if (!other) q.run(`UPDATE flash_designs SET status = 'available' WHERE id = ? AND status = 'reserved'`, a.flash_id);
}
function reserveFlashIfExclusive(a) {
  if (a.flash_id) q.run(`UPDATE flash_designs SET status = 'reserved' WHERE id = ? AND exclusive = 1`, a.flash_id);
}

function cancel(a, { by, reason = '' }) {
  if (!ACTIVE.includes(a.status)) throw U.bad('Esta cita ya no está activa.');
  if (by === 'client' && !canClientCancel(a)) throw U.bad('Esta cita ya no se puede cancelar desde la web. Escríbele a Silmarys.');
  q.run(`UPDATE appointments SET status = 'cancelled', cancelled_by = ?, cancel_reason = ?, updated_at = ? WHERE id = ?`, by, reason, Date.now(), a.id);
  apptEvent(a.id, 'cancelled', reason, by);
  releaseFlashIfNeeded(a);
  const updated = get(a.id);
  if (by === 'client') N.notifyAdmin('client_cancelled', updated);
  N.notifyClient('cancelled', updated, { reason });
  return updated;
}

// ---------- Acciones del panel ----------
function durationFor(a, override) {
  const d = U.int(override, { min: 15, max: 720 });
  if (d) return d;
  if (a.session_minutes) return a.session_minutes;
  if (a.start_time && a.end_time) return U.toMin(a.end_time) - U.toMin(a.start_time);
  return q.get('SELECT duration_minutes FROM services WHERE id = ?', a.service_id)?.duration_minutes || 60;
}

function setSlot(a, { date, start, duration, force }, actor) {
  if (!U.isDate(date) || !U.isTime(start)) throw U.bad('Fecha u hora no válida.');
  const dur = durationFor(a, duration);
  tx(() => {
    if (!A.isStartFree(date, start, dur, { admin: true, force: !!force, excludeAppointmentId: a.id })) {
      throw new U.HttpError(409, 'Ese horario se cruza con otra cita o bloqueo. Elige otro o marca "forzar" si estás segura.');
    }
    q.run('UPDATE appointments SET date = ?, start_time = ?, end_time = ?, session_minutes = ?, reminders = ?, updated_at = ? WHERE id = ?',
      date, start, U.fromMin(U.toMin(start) + dur), dur, '{}', Date.now(), a.id);
  });
  apptEvent(a.id, 'slot', `${a.date || '—'} ${a.start_time || ''} → ${date} ${start}`, actor);
}

function approve(a, body, actor) {
  if (!['pending_review', 'in_review'].includes(a.status)) throw U.bad('Solo se pueden aprobar solicitudes nuevas o en revisión.');
  const deposit = U.money(body.deposit_amount);
  if (deposit == null) throw U.bad('Indica el monto del depósito (0 si no requiere).');
  if (body.date || !a.date) setSlot(a, { date: body.date || a.date, start: body.start_time || a.start_time, duration: body.duration, force: body.force }, actor);
  const now = Date.now();
  if (deposit > 0) {
    q.run(`UPDATE appointments SET deposit_amount = ?, status = 'awaiting_deposit', payment_status = CASE WHEN payment_status = 'not_required' THEN 'pending' ELSE payment_status END, updated_at = ? WHERE id = ?`, deposit, now, a.id);
    apptEvent(a.id, 'approved', `Depósito ${deposit}`, actor);
    N.notifyClient('date_proposed', get(a.id));
  } else {
    q.run(`UPDATE appointments SET deposit_amount = 0, status = 'confirmed', payment_status = 'not_required', updated_at = ? WHERE id = ?`, now, a.id);
    apptEvent(a.id, 'confirmed', 'Aprobada sin depósito', actor);
    reserveFlashIfExclusive(a);
    N.notifyClient('confirmed', get(a.id));
  }
  return get(a.id);
}

function reschedule(a, body, actor) {
  if (!ACTIVE.includes(a.status)) throw U.bad('Solo se pueden reprogramar citas activas.');
  const from = a.date ? `${a.date} ${a.start_time}` : '';
  setSlot(a, { date: body.date, start: body.start_time, duration: body.duration, force: body.force }, actor);
  const updated = get(a.id);
  N.notifyClient('rescheduled', updated, { from });
  return updated;
}

const PAYMENT_FLOW = {
  in_review: ['proof_received'],
  verified: ['pending', 'proof_received', 'in_review', 'rejected'],
  rejected: ['proof_received', 'in_review', 'pending'],
};

function paymentTransition(a, body, actor) {
  const to = body.to;
  if (!PAYMENT_FLOW[to]) throw U.bad('Estado de pago no válido.');
  if (!PAYMENT_FLOW[to].includes(a.payment_status)) throw U.bad(`No se puede pasar de "${a.payment_status}" a "${to}".`);
  if (!ACTIVE.includes(a.status)) throw U.bad('La cita no está activa.');
  const note = U.str(body.note, { max: 500, label: 'Nota' });
  const method = U.str(body.method, { max: 60, label: 'Método' });
  let amount = U.money(body.amount);
  const now = Date.now();
  // La cita solo se confirma si el diseño, el presupuesto y la fecha ya fueron aceptados (o no aplican).
  const ready = to === 'verified' && require('./workflow').readyFlags(a).all;
  if (to === 'verified') {
    if (!U.bool(body.confirm_received)) throw U.bad(`Confirma que comprobaste que el dinero llegó a tu cuenta a nombre de ${beneficiary()}.`);
    if (!a.date) throw U.bad('Asigna fecha y hora antes de verificar el pago.');
    if (amount == null) amount = a.deposit_amount;
    if (amount == null || amount <= 0) throw U.bad('Indica el monto recibido.');
  }
  if (to === 'rejected' && !note) throw U.bad('Indica el motivo del rechazo para informar al cliente.');
  tx(() => {
    q.run('UPDATE appointments SET payment_status = ?, updated_at = ? WHERE id = ?', to, now, a.id);
    q.run('INSERT INTO payment_events(appointment_id,from_status,to_status,amount,method,note,actor,created_at) VALUES(?,?,?,?,?,?,?,?)',
      a.id, a.payment_status, to, amount, method, note, actor, now);
    if (to === 'verified') {
      q.run('INSERT INTO incomes(appointment_id,amount,method,concept,kind,created_at) VALUES(?,?,?,?,?,?)', a.id, amount, method, 'Depósito verificado', 'deposit', now);
      if (ready) {
        q.run(`UPDATE appointments SET status = 'confirmed', updated_at = ? WHERE id = ?`, now, a.id);
        apptEvent(a.id, 'confirmed', `Pago verificado (${amount})`, actor);
      } else apptEvent(a.id, 'payment', `Pago verificado (${amount}); faltan aprobaciones del cliente para confirmar`, actor);
    }
  });
  const updated = get(a.id);
  if (to === 'verified') { if (ready) reserveFlashIfExclusive(updated); N.notifyClient(ready ? 'payment_verified' : 'payment_received', updated); }
  if (to === 'rejected') N.notifyClient('payment_rejected', updated, { note });
  return updated;
}

function setStatus(a, body, actor) {
  const to = body.status;
  const now = Date.now();
  if (to === 'confirmed') {
    if (!ACTIVE.includes(a.status) || a.status === 'confirmed') throw U.bad('La cita no se puede confirmar desde su estado actual.');
    if (!a.date) throw U.bad('Asigna fecha y hora primero.');
    if (!['verified', 'not_required'].includes(a.payment_status)) {
      if (!U.bool(body.waive_deposit)) throw U.bad('El pago no está verificado. Verifica el pago o marca "confirmar sin depósito".');
      q.run(`UPDATE appointments SET payment_status = 'not_required' WHERE id = ?`, a.id);
      q.run('INSERT INTO payment_events(appointment_id,from_status,to_status,amount,method,note,actor,created_at) VALUES(?,?,?,?,?,?,?,?)',
        a.id, a.payment_status, 'not_required', null, '', 'Confirmada sin depósito', actor, now);
    }
    q.run(`UPDATE appointments SET status = 'confirmed', updated_at = ? WHERE id = ?`, now, a.id);
    apptEvent(a.id, 'confirmed', '', actor);
    reserveFlashIfExclusive(a);
    N.notifyClient('confirmed', get(a.id));
  } else if (to === 'completed' || to === 'no_show') {
    if (a.status !== 'confirmed') throw U.bad('Solo las citas confirmadas pueden marcarse como realizadas o no asistió.');
    q.run('UPDATE appointments SET status = ?, updated_at = ? WHERE id = ?', to, now, a.id);
    apptEvent(a.id, to, '', actor);
  } else throw U.bad('Estado no válido.');
  return get(a.id);
}

function createManual(body, actor) {
  const svc = q.get('SELECT * FROM services WHERE id = ?', U.int(body.service_id));
  if (!svc) throw U.bad('Selecciona un servicio.');
  const data = {
    client_name: U.str(body.client_name, { required: true, max: 120, label: 'Nombre' }),
    phone: U.phone(body.phone, { required: true }),
    email: U.email(body.email),
    description: U.str(body.description, { max: 3000, label: 'Descripción' }),
    body_part: U.str(body.body_part, { max: 80, label: 'Zona' }),
    size: U.str(body.size, { max: 80, label: 'Tamaño' }),
  };
  const deposit = U.money(body.deposit_amount);
  const dur = U.int(body.duration, { min: 15, max: 720 }) || svc.duration_minutes;
  if (!U.isDate(body.date) || !U.isTime(body.start_time)) throw U.bad('Indica fecha y hora.');
  const confirmed = body.initial_status === 'confirmed';
  const now = Date.now();
  const id = tx(() => {
    if (!A.isStartFree(body.date, body.start_time, dur, { admin: true, force: U.bool(body.force) })) throw new U.HttpError(409, 'Ese horario se cruza con otra cita.');
    return Number(q.run(`INSERT INTO appointments(code,access_token,service_id,date,start_time,end_time,status,payment_status,deposit_amount,client_name,phone,email,
      description,body_part,size,source,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      uniqueCode(), U.randomToken(24), svc.id, body.date, body.start_time, U.fromMin(U.toMin(body.start_time) + dur),
      confirmed ? 'confirmed' : (deposit ? 'awaiting_deposit' : 'pending_review'),
      confirmed ? 'not_required' : (deposit === 0 ? 'not_required' : 'pending'), deposit,
      data.client_name, data.phone, data.email, data.description, data.body_part, data.size, 'admin', now, now).lastInsertRowid);
  });
  apptEvent(id, 'created', 'Cita creada manualmente desde el panel', actor);
  const a = get(id);
  if (U.bool(body.notify_client)) N.notifyClient(confirmed ? 'confirmed' : 'booking_received', a);
  return a;
}

module.exports = {
  clientMessages, markMessagesRead, lookupForClient,
  get, createHold, releaseHold, createPublicBooking, findForClient, clientView, uploadProof, cancel,
  approve, reschedule, paymentTransition, setStatus, createManual,
  setSlot, durationFor, reserveFlashIfExclusive, releaseFlashIfNeeded, ACTIVE,
};
