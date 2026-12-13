'use strict';
// Flujo de propuesta entre el tatuador y el cliente:
//   solicitud → revisión → diseño (aprobación del cliente) → presupuesto (aceptación) → fecha (confirmación)
//   → depósito (verificado por Stripe o manualmente) → cita confirmada.
// Cada paso se guarda en la base de datos y queda en el historial de la cita.
const { q, tx, apptEvent } = require('./db');
const U = require('./util');
const B = require('./bookings');
const N = require('./notify');
const { savePrivate } = require('./uploads');

// Estados en los que la propuesta todavía puede avanzar
const PIPELINE = ['pending_review', 'in_review', 'design_pending', 'quote_sent', 'awaiting_deposit'];

const latestDesign = (id) => q.get(`SELECT * FROM designs WHERE appointment_id = ? AND status != 'superseded' ORDER BY id DESC LIMIT 1`, id);

function readyFlags(a) {
  const d = latestDesign(a.id);
  const design = !d || d.status === 'approved';
  const quote = !a.quote_sent_at || !!a.quote_accepted_at;
  const date = !!a.date && (!a.date_proposed_at || !!a.date_confirmed_at);
  const paid = a.deposit_amount === 0 || ['verified', 'not_required'].includes(a.payment_status);
  return { design, quote, date, paid, designStatus: d ? d.status : null, all: design && quote && date };
}

// Recalcula el estado a partir de lo que ya se aceptó. Devuelve la cita actualizada.
function recompute(id, actor, { confirmEvent = 'confirmed', silent = false } = {}) {
  const a = B.get(id);
  if (!PIPELINE.includes(a.status)) return a;
  const f = readyFlags(a);
  const open = a.status === 'pending_review' ? 'pending_review' : 'in_review';
  let to;
  if (f.designStatus === 'sent') to = 'design_pending';
  else if (f.designStatus === 'changes_requested') to = 'in_review';
  else if (!f.quote || (a.date_proposed_at && !f.date)) to = a.quote_sent_at || a.date_proposed_at ? 'quote_sent' : open;
  else if (!f.date) to = open;                          // falta proponer fecha
  else if (a.deposit_amount == null) to = a.status;     // depósito aún por definir
  else if (!f.paid) to = 'awaiting_deposit';
  else to = 'confirmed';
  if (to === a.status) return a;

  q.run('UPDATE appointments SET status = ?, updated_at = ? WHERE id = ?', to, Date.now(), a.id);
  apptEvent(a.id, to === 'confirmed' ? 'confirmed' : 'status', `${a.status} → ${to}`, actor);
  const updated = B.get(a.id);
  if (to === 'confirmed') {
    B.reserveFlashIfExclusive(updated);
    if (!silent) { N.notifyClient(confirmEvent, updated); N.notifyAdmin('appointment_confirmed', updated); }
  } else if (to === 'awaiting_deposit' && !silent) N.notifyClient('deposit_requested', updated);
  return updated;
}

const ensure = (a, allowed, msg = 'Esta solicitud ya no admite este cambio.') => { if (!allowed.includes(a.status)) throw U.bad(msg); };
const touch = (id) => q.run('UPDATE appointments SET updated_at = ? WHERE id = ?', Date.now(), id);

// ---------- Acciones del tatuador ----------
function markInReview(a, actor) {
  ensure(a, ['pending_review'], 'Solo las solicitudes nuevas pasan a "En revisión".');
  q.run(`UPDATE appointments SET status = 'in_review', updated_at = ? WHERE id = ?`, Date.now(), a.id);
  apptEvent(a.id, 'status', 'pending_review → in_review', actor);
  return B.get(a.id);
}

function reject(a, body, actor) {
  ensure(a, PIPELINE, 'Solo se pueden rechazar solicitudes que no estén confirmadas.');
  const reason = U.str(body.reason, { max: 500, required: true, label: 'Motivo del rechazo' });
  q.run(`UPDATE appointments SET status = 'rejected', reject_reason = ?, updated_at = ? WHERE id = ?`, reason, Date.now(), a.id);
  apptEvent(a.id, 'rejected', reason, actor);
  B.releaseFlashIfNeeded(a);
  const updated = B.get(a.id);
  N.notifyClient('rejected', updated, { reason });
  return updated;
}

function sendDesign(a, files, body, actor) {
  ensure(a, ['pending_review', 'in_review', 'design_pending', 'quote_sent', 'awaiting_deposit']);
  if (a.payment_status === 'verified' && a.status !== 'awaiting_deposit') throw U.bad('El depósito ya fue pagado: usa los mensajes para cambios menores.');
  const file = (files || []).find((f) => f.fieldname === 'design');
  if (!file) throw U.bad('Adjunta la imagen o PDF del diseño.');
  const saved = savePrivate(file, { allowPdf: true });
  const note = U.str(body.note, { max: 2000, label: 'Nota' });
  const now = Date.now();
  tx(() => {
    q.run(`UPDATE designs SET status = 'superseded' WHERE appointment_id = ? AND status IN ('sent','changes_requested','approved')`, a.id);
    q.run(`INSERT INTO designs(appointment_id,stored_name,original_name,mime,size,note,status,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?)`,
      a.id, saved.stored_name, saved.original_name, saved.mime, saved.size, note, 'sent', actor, now);
    if (a.status === 'pending_review') q.run(`UPDATE appointments SET status = 'in_review' WHERE id = ?`, a.id);
    touch(a.id);
  });
  apptEvent(a.id, 'design_sent', note, actor);
  const updated = recompute(a.id, actor, { silent: true });
  N.notifyClient('design_sent', updated, { note });
  return updated;
}

function computeDeposit(price, mode, value) {
  if (mode === 'percent') {
    if (value > 100) throw U.bad('El porcentaje del depósito no puede ser mayor que 100.');
    return Math.round(price * value) / 100;
  }
  if (value > price) throw U.bad('El depósito no puede ser mayor que el precio final.');
  return value;
}

function sendQuote(a, body, actor) {
  ensure(a, PIPELINE);
  if (a.payment_status === 'verified') throw U.bad('El depósito ya fue pagado: el presupuesto no se puede cambiar.');
  const price = U.money(body.price_final);
  if (!price) throw U.bad('Indica el precio final.');
  const mode = body.deposit_mode === 'percent' ? 'percent' : 'fixed';
  const value = U.money(body.deposit_value);
  if (value == null) throw U.bad(mode === 'percent' ? 'Indica el porcentaje del depósito (0 si no requiere).' : 'Indica el monto del depósito (0 si no requiere).');
  const deposit = computeDeposit(price, mode, value);
  const duration = U.int(body.duration, { min: 15, max: 720 });
  const note = U.str(body.note, { max: 2000, label: 'Nota del presupuesto' });
  const newDate = U.isDate(body.date) && U.isTime(body.start_time);
  if (newDate) B.setSlot(a, { date: body.date, start: body.start_time, duration, force: U.bool(body.force) }, actor);
  else if (duration && a.date) B.setSlot(a, { date: a.date, start: a.start_time, duration, force: U.bool(body.force) }, actor);
  const now = Date.now();
  q.run(`UPDATE appointments SET price_final = ?, deposit_mode = ?, deposit_value = ?, deposit_amount = ?, quote_note = ?, quote_sent_at = ?, quote_accepted_at = NULL,
    session_minutes = COALESCE(?, session_minutes),
    payment_status = CASE WHEN ? = 0 THEN 'not_required' WHEN payment_status = 'not_required' THEN 'pending' ELSE payment_status END,
    status = CASE WHEN status = 'pending_review' THEN 'in_review' ELSE status END,
    date_proposed_at = CASE WHEN ? THEN ? ELSE date_proposed_at END, date_confirmed_at = CASE WHEN ? THEN NULL ELSE date_confirmed_at END,
    updated_at = ? WHERE id = ?`,
  price, mode, value, deposit, note, now, duration, deposit, newDate ? 1 : 0, now, newDate ? 1 : 0, now, a.id);
  apptEvent(a.id, 'quote_sent', `Precio ${price} · depósito ${deposit}${newDate ? ` · fecha ${body.date} ${body.start_time}` : ''}`, actor);
  const updated = recompute(a.id, actor, { silent: true });
  N.notifyClient('quote_sent', updated);
  return updated;
}

function proposeDate(a, body, actor) {
  ensure(a, PIPELINE);
  if (!U.isDate(body.date) || !U.isTime(body.start_time)) throw U.bad('Elige fecha y hora.');
  B.setSlot(a, { date: body.date, start: body.start_time, duration: body.duration, force: U.bool(body.force) }, actor);
  q.run(`UPDATE appointments SET date_proposed_at = ?, date_confirmed_at = NULL, status = CASE WHEN status = 'pending_review' THEN 'in_review' ELSE status END, updated_at = ? WHERE id = ?`,
    Date.now(), Date.now(), a.id);
  apptEvent(a.id, 'date_proposed', `${body.date} ${body.start_time}`, actor);
  const updated = recompute(a.id, actor, { silent: true });
  N.notifyClient('date_offer', updated);
  return updated;
}

function addMessage(a, sender, author, body, kind = 'message') {
  const text = U.str(body, { max: 3000, required: true, label: 'Mensaje' });
  const id = Number(q.run('INSERT INTO messages(appointment_id,sender,author,kind,body,read_at,created_at) VALUES(?,?,?,?,?,?,?)',
    a.id, sender, author, kind, text, sender === 'admin' ? Date.now() : null, Date.now()).lastInsertRowid);
  touch(a.id);
  return { id, text };
}

function adminMessage(a, body, actor) {
  const { text } = addMessage(a, 'admin', actor, body.body);
  N.notifyClient('message', B.get(a.id), { body: text });
  return B.get(a.id);
}

// "Solicitar modificaciones": el tatuador pide cambios o más información al cliente sobre su idea
function requestChanges(a, body, actor) {
  ensure(a, PIPELINE);
  const { text } = addMessage(a, 'admin', actor, body.body, 'changes_request');
  if (a.status === 'pending_review') q.run(`UPDATE appointments SET status = 'in_review' WHERE id = ?`, a.id);
  apptEvent(a.id, 'changes_requested', text, actor);
  const updated = B.get(a.id);
  N.notifyClient('info_requested', updated, { body: text });
  return updated;
}

// ---------- Acciones del cliente (desde su enlace privado) ----------
function clientDesignResponse(a, designId, body) {
  ensure(a, PIPELINE);
  const d = q.get('SELECT * FROM designs WHERE id = ? AND appointment_id = ?', U.int(designId), a.id);
  if (!d || d.status !== 'sent') throw U.bad('Este diseño ya fue respondido o fue reemplazado.');
  const now = Date.now();
  if (body.action === 'approve') {
    q.run(`UPDATE designs SET status = 'approved', responded_at = ? WHERE id = ?`, now, d.id);
    apptEvent(a.id, 'design_approved', '', 'client');
    N.notifyAdmin('design_approved', B.get(a.id));
  } else if (body.action === 'changes') {
    const comment = U.str(body.comment, { max: 2000, required: true, label: 'Cambios que quieres' });
    q.run(`UPDATE designs SET status = 'changes_requested', client_comment = ?, responded_at = ? WHERE id = ?`, comment, now, d.id);
    addMessage(a, 'client', 'client', comment, 'changes_request');
    apptEvent(a.id, 'design_changes', comment, 'client');
    N.notifyAdmin('design_changes', B.get(a.id), { comment });
  } else throw U.bad('Acción no válida.');
  return recompute(a.id, 'client');
}

function clientAcceptQuote(a) {
  ensure(a, PIPELINE);
  if (!a.quote_sent_at || a.quote_accepted_at) throw U.bad('No hay un presupuesto pendiente de aceptar.');
  q.run('UPDATE appointments SET quote_accepted_at = ?, updated_at = ? WHERE id = ?', Date.now(), Date.now(), a.id);
  apptEvent(a.id, 'quote_accepted', `Precio ${a.price_final} · depósito ${a.deposit_amount}`, 'client');
  N.notifyAdmin('quote_accepted', B.get(a.id));
  return recompute(a.id, 'client');
}

function clientConfirmDate(a) {
  ensure(a, PIPELINE);
  if (!a.date_proposed_at || a.date_confirmed_at || !a.date) throw U.bad('No hay una fecha pendiente de confirmar.');
  if (U.localToUtcMs(a.date, a.start_time) < Date.now()) throw U.bad('La fecha propuesta ya pasó. Escríbele al estudio para acordar otra.');
  q.run('UPDATE appointments SET date_confirmed_at = ?, updated_at = ? WHERE id = ?', Date.now(), Date.now(), a.id);
  apptEvent(a.id, 'date_confirmed', `${a.date} ${a.start_time}`, 'client');
  N.notifyAdmin('date_confirmed', B.get(a.id));
  return recompute(a.id, 'client');
}

function clientMessage(a, body) {
  if (!B.ACTIVE.includes(a.status) && a.status !== 'completed') throw U.bad('Esta solicitud ya está cerrada.');
  const { text } = addMessage(a, 'client', 'client', body.body);
  N.notifyAdmin('client_message', B.get(a.id), { body: text });
  return B.get(a.id);
}

function clientAddReferences(a, files) {
  ensure(a, PIPELINE);
  const refs = (files || []).filter((f) => f.fieldname === 'references');
  if (!refs.length) throw U.bad('Adjunta al menos una imagen.');
  const total = q.get(`SELECT COUNT(*) n FROM appointment_files WHERE appointment_id = ? AND kind = 'reference'`, a.id).n;
  if (total + refs.length > 10) throw U.bad('Puedes tener hasta 10 imágenes de referencia por solicitud.');
  const saved = refs.map((f) => savePrivate(f));
  const now = Date.now();
  tx(() => { for (const f of saved) q.run('INSERT INTO appointment_files(appointment_id,kind,stored_name,original_name,mime,size,created_at) VALUES(?,?,?,?,?,?,?)', a.id, 'reference', f.stored_name, f.original_name, f.mime, f.size, now); });
  apptEvent(a.id, 'references_added', `${saved.length} imagen(es)`, 'client');
  N.notifyAdmin('client_message', B.get(a.id), { body: `El cliente subió ${saved.length} imagen(es) de referencia nueva(s).` });
  return B.get(a.id);
}

module.exports = {
  PIPELINE, readyFlags, recompute, latestDesign, computeDeposit,
  markInReview, reject, sendDesign, sendQuote, proposeDate, adminMessage, requestChanges,
  clientDesignResponse, clientAcceptQuote, clientConfirmDate, clientMessage, clientAddReferences,
};
