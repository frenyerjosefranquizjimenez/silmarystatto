'use strict';
// Motor de disponibilidad: horario laboral, bloqueos, citas activas y bloqueos temporales (holds).
const { q, getSetting } = require('./db');
const D = require('./defaults');
const U = require('./util');

// Estados "vivos": si la cita tiene fecha, ese horario queda ocupado (incluida una fecha propuesta pendiente de aceptar).
const BLOCKING_STATUSES = ['pending_review', 'in_review', 'design_pending', 'quote_sent', 'awaiting_deposit', 'confirmed'];
const BLOCKING_SQL = `('${BLOCKING_STATUSES.join("','")}')`;

function config() {
  return { ...D.booking, ...(getSetting('booking') || {}) };
}
function schedule() {
  return getSetting('schedule') || D.schedule;
}

function cleanupHolds() {
  q.run('DELETE FROM slot_holds WHERE expires_at < ?', Date.now());
}

const overlap = (a1, a2, b1, b2) => a1 < b2 && b1 < a2;

// Contexto de un día: rango laboral, bloqueos y ocupación
function dayContext(date, { excludeAppointmentId = null, excludeHoldToken = null } = {}) {
  const sch = schedule()[U.weekday(date)] || {};
  const range = sch.enabled && U.isTime(sch.start) && U.isTime(sch.end) && U.toMin(sch.end) > U.toMin(sch.start)
    ? [U.toMin(sch.start), U.toMin(sch.end)] : null;
  const blocks = q.all('SELECT start_time, end_time FROM blocks WHERE date = ?', date);
  const fullDayBlocked = blocks.some((b) => !b.start_time);
  const partial = blocks.filter((b) => b.start_time).map((b) => [U.toMin(b.start_time), U.toMin(b.end_time)]);
  // Descanso diario configurado en el horario (ej. almuerzo)
  if (range && U.isTime(sch.breakStart) && U.isTime(sch.breakEnd) && U.toMin(sch.breakEnd) > U.toMin(sch.breakStart)) {
    partial.push([U.toMin(sch.breakStart), U.toMin(sch.breakEnd)]);
  }
  const appts = q.all(`SELECT id, start_time, end_time FROM appointments WHERE date = ? AND status IN ${BLOCKING_SQL} AND start_time IS NOT NULL`, date)
    .filter((a) => a.id !== excludeAppointmentId).map((a) => [U.toMin(a.start_time), U.toMin(a.end_time)]);
  const holds = q.all('SELECT token, start_time, end_time FROM slot_holds WHERE date = ? AND expires_at >= ?', date, Date.now())
    .filter((h) => h.token !== excludeHoldToken).map((h) => [U.toMin(h.start_time), U.toMin(h.end_time)]);
  return { range, fullDayBlocked, partial, busy: [...appts, ...holds] };
}

function bookingWindow(date, c = config()) {
  const today = U.todayLocal();
  if (date < today) return false;
  if (date > U.addDays(today, c.maxDaysAhead)) return false;
  return true;
}

function tooSoon(date, minute, c) {
  return U.localToUtcMs(date, U.fromMin(minute)) < Date.now() + c.minNoticeHours * 3600 * 1000;
}

// Estado de cada horario del día para el calendario público (sin datos personales)
function daySlots(date, opts = {}) {
  cleanupHolds();
  const c = config();
  const ctx = dayContext(date, opts);
  if (!ctx.range || ctx.fullDayBlocked || !bookingWindow(date, c)) {
    return { date, status: 'unavailable', slots: [] };
  }
  const slots = [];
  const step = Math.max(15, Number(c.slotInterval) || 60);
  for (let s = ctx.range[0]; s + step <= ctx.range[1]; s += step) {
    let status = 'available';
    if (ctx.partial.some(([b1, b2]) => overlap(s, s + step, b1, b2)) || tooSoon(date, s, c)) status = 'unavailable';
    else if (ctx.busy.some(([b1, b2]) => overlap(s, s + step, b1, b2))) status = 'busy';
    slots.push({ time: U.fromMin(s), status });
  }
  const dayStatus = slots.some((x) => x.status === 'available') ? 'available'
    : slots.some((x) => x.status === 'busy') ? 'busy' : 'unavailable';
  return { date, status: dayStatus, slots };
}

// Horarios de inicio válidos para un servicio con duración dada
function validStarts(date, duration, opts = {}) {
  cleanupHolds();
  const c = config();
  const ctx = dayContext(date, opts);
  const ignoreRules = !!opts.admin;
  if (!ignoreRules && (!ctx.range || ctx.fullDayBlocked || !bookingWindow(date, c))) return [];
  const range = ctx.range || (ignoreRules ? [8 * 60, 22 * 60] : null);
  if (!range) return [];
  const step = Math.max(15, Number(c.slotInterval) || 60);
  const out = [];
  for (let s = range[0]; s + duration <= range[1]; s += step) {
    if (ctx.busy.some(([b1, b2]) => overlap(s, s + duration, b1, b2))) continue;
    if (!ignoreRules && ctx.partial.some(([b1, b2]) => overlap(s, s + duration, b1, b2))) continue;
    if (!ignoreRules && tooSoon(date, s, c)) continue;
    out.push(U.fromMin(s));
  }
  return out;
}

// Comprobación final antes de guardar (se ejecuta dentro de una transacción)
function isStartFree(date, start, duration, opts = {}) {
  if (opts.admin && opts.force) {
    const ctx = dayContext(date, opts);
    const s = U.toMin(start);
    return !ctx.busy.some(([b1, b2]) => overlap(s, s + duration, b1, b2));
  }
  return validStarts(date, duration, opts).includes(start);
}

function month(monthStr) {
  const n = U.daysInMonth(monthStr);
  const days = [];
  for (let d = 1; d <= n; d++) {
    const date = `${monthStr}-${U.pad(d)}`;
    const r = daySlots(date);
    days.push({ date, status: r.status, available: r.slots.filter((s) => s.status === 'available').length });
  }
  return days;
}

function nextAvailable(limit = 6) {
  const c = config();
  const out = [];
  let date = U.todayLocal();
  for (let i = 0; i <= c.maxDaysAhead && out.length < limit; i++, date = U.addDays(date, 1)) {
    const r = daySlots(date);
    const free = r.slots.filter((s) => s.status === 'available');
    if (free.length) out.push({ date, times: free.slice(0, 4).map((s) => s.time), count: free.length });
  }
  return out;
}

module.exports = { BLOCKING_STATUSES, BLOCKING_SQL, config, schedule, cleanupHolds, daySlots, validStarts, isStartFree, month, nextAvailable };
