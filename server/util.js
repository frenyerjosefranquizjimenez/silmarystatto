'use strict';
const crypto = require('crypto');
const { TIMEZONE } = require('./config');

// ---------- Fechas y zona horaria (America/Chicago por defecto) ----------
const pad = (n) => String(n).padStart(2, '0');

function tzParts(date = new Date(), tz = TIMEZONE) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const p = {};
  for (const x of f.formatToParts(date)) p[x.type] = x.value;
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}

function todayLocal() {
  const p = tzParts();
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

function tzOffsetMin(utcMs, tz = TIMEZONE) {
  const p = tzParts(new Date(utcMs), tz);
  return (Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(utcMs / 1000) * 1000) / 60000;
}

// Convierte fecha+hora local del estudio a epoch ms (UTC)
function localToUtcMs(dateStr, timeStr = '00:00', tz = TIMEZONE) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [h, mi] = timeStr.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const off = tzOffsetMin(guess, tz);
  let utc = guess - off * 60000;
  const off2 = tzOffsetMin(utc, tz);
  if (off2 !== off) utc = guess - off2 * 60000;
  return utc;
}

const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
const fromMin = (n) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;
function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const weekday = (dateStr) => new Date(dateStr + 'T00:00:00Z').getUTCDay();
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'));
const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const isMonth = (s) => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
function daysInMonth(month) { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

// ---------- Identificadores y tokens ----------
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function bookingCode() {
  const bytes = crypto.randomBytes(6);
  let s = '';
  for (const b of bytes) s += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return 'SF-' + s;
}
const randomToken = (n = 24) => crypto.randomBytes(n).toString('base64url');
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
function safeEqual(a, b) {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ---------- Validación ----------
class HttpError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}
const bad = (msg, details) => new HttpError(400, msg, details);

function str(v, { max = 500, min = 0, required = false, label = 'Campo' } = {}) {
  const s = v == null ? '' : String(v).trim();
  if (required && !s) throw bad(`${label} es obligatorio.`);
  if (s && s.length < min) throw bad(`${label} es demasiado corto.`);
  if (s.length > max) throw bad(`${label} es demasiado largo (máx. ${max}).`);
  return s;
}
function email(v, { required = false } = {}) {
  const s = str(v, { max: 160, required, label: 'Correo electrónico' }).toLowerCase();
  if (s && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) throw bad('Correo electrónico no válido.');
  return s;
}
function phone(v, { required = false } = {}) {
  const s = str(v, { max: 30, required, label: 'Teléfono' });
  if (s && s.replace(/\D/g, '').length < 7) throw bad('Número de teléfono no válido.');
  return s;
}
function money(v) {
  if (v === '' || v == null) return null;
  const n = Number(String(v).replace(/[$,\s]/g, ''));
  if (!isFinite(n) || n < 0 || n > 1e7) throw bad('Monto no válido.');
  return Math.round(n * 100) / 100;
}
function int(v, { min = -1e9, max = 1e9, def = null } = {}) {
  if (v === '' || v == null) return def;
  const n = parseInt(v, 10);
  if (!Number.isFinite(n) || n < min || n > max) throw bad('Número no válido.');
  return n;
}
const bool = (v) => v === true || v === 1 || v === '1' || v === 'true' || v === 'on';

function jsonParse(s, def) { try { return s == null ? def : JSON.parse(s); } catch { return def; } }

function slugify(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'item';
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

module.exports = {
  pad, tzParts, todayLocal, localToUtcMs, toMin, fromMin, addDays, weekday, isDate, isTime, isMonth, daysInMonth,
  bookingCode, randomToken, sha256, safeEqual, HttpError, bad, str, email, phone, money, int, bool, jsonParse,
  slugify, escapeHtml,
};
