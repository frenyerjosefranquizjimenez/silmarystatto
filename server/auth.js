'use strict';
const crypto = require('crypto');
const { q } = require('./db');
const cfg = require('./config');
const { sha256, randomToken, HttpError } = require('./util');

const COOKIE = cfg.IS_PROD ? '__Host-sf_admin' : 'sf_admin';
const SESSION_DAYS = 7;

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${hash.toString('base64')}`;
}
function verifyPassword(pw, stored) {
  try {
    const [alg, N, r, p, saltB64, hashB64] = stored.split('$');
    if (alg !== 'scrypt') return false;
    const expected = Buffer.from(hashB64, 'base64');
    const got = crypto.scryptSync(pw, Buffer.from(saltB64, 'base64'), expected.length, { N: +N, r: +r, p: +p });
    return crypto.timingSafeEqual(expected, got);
  } catch { return false; }
}
function validatePasswordStrength(pw) {
  if (typeof pw !== 'string' || pw.length < 10) return 'La contraseña debe tener al menos 10 caracteres.';
  if (!/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) return 'La contraseña debe combinar letras y números.';
  return null;
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

// remember = true → sesión persistente de 30 días; si no, 12 horas.
function createSession(res, adminId, req, { remember = true } = {}) {
  const token = randomToken(32);
  const now = Date.now();
  const days = remember ? 30 : 0.5;
  q.run('INSERT INTO sessions(id, admin_id, created_at, expires_at, ip, user_agent) VALUES(?,?,?,?,?,?)',
    sha256(token), adminId, now, now + days * 864e5, req.ip || '', String(req.headers['user-agent'] || '').slice(0, 200));
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.round(days * 86400)}${cfg.IS_PROD ? '; Secure' : ''}`);
}

// ---------- Recuperación de contraseña ----------
function createResetToken(adminId) {
  const token = randomToken(32);
  q.run('DELETE FROM password_resets WHERE admin_id = ? OR expires_at < ?', adminId, Date.now());
  q.run('INSERT INTO password_resets(token_hash, admin_id, expires_at, created_at) VALUES(?,?,?,?)', sha256(token), adminId, Date.now() + 3600e3, Date.now());
  return token;
}
function consumeResetToken(token, newPassword) {
  const row = q.get('SELECT * FROM password_resets WHERE token_hash = ?', sha256(String(token || '')));
  if (!row || row.used_at || row.expires_at < Date.now()) throw new HttpError(400, 'El enlace no es válido o ya expiró. Solicita uno nuevo.');
  const err = validatePasswordStrength(newPassword);
  if (err) throw new HttpError(400, err);
  q.run('UPDATE admins SET password_hash = ? WHERE id = ?', hashPassword(newPassword), row.admin_id);
  q.run('UPDATE password_resets SET used_at = ? WHERE token_hash = ?', Date.now(), row.token_hash);
  q.run('DELETE FROM sessions WHERE admin_id = ?', row.admin_id); // cierra todas las sesiones abiertas
  return q.get('SELECT id, email FROM admins WHERE id = ?', row.admin_id);
}
function destroySession(req, res) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) q.run('DELETE FROM sessions WHERE id = ?', sha256(token));
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${cfg.IS_PROD ? '; Secure' : ''}`);
}
function currentAdmin(req) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (!token) return null;
  const row = q.get(`SELECT a.id, a.email, a.role, a.name, s.expires_at FROM sessions s JOIN admins a ON a.id = s.admin_id WHERE s.id = ?`, sha256(token));
  if (!row || row.expires_at < Date.now()) return null;
  return { id: row.id, email: row.email, role: row.role || 'owner', name: row.name || '' };
}

// Control de acceso por roles:
//  owner  → todo (configuración del negocio, usuarios, respaldos, auditoría).
//  staff  → solicitudes, calendario, diseños, clientes, mensajes y pagos; sin configuración ni usuarios.
const OWNER_ONLY = [/^\/settings/, /^\/backups/, /^\/audit/, /^\/admins/, /^\/mailing/, /^\/campaigns/];
function enforceRole(req, res, next) {
  if (req.admin.role === 'owner') return next();
  const p = req.path;
  const blocked = OWNER_ONLY.some((re) => re.test(p))
    || (p.startsWith('/c/') && req.method !== 'GET')
    || (p === '/schedule' && req.method !== 'GET');
  if (blocked) return next(new HttpError(403, 'Tu usuario no tiene permiso para esta sección.'));
  next();
}

// Protege todas las rutas privadas. Las mutaciones exigen la cabecera X-Requested-With (defensa CSRF
// adicional a la cookie SameSite=Strict).
function requireAdmin(req, res, next) {
  const admin = currentAdmin(req);
  if (!admin) return next(new HttpError(401, 'Sesión no válida o expirada.'));
  if (req.method !== 'GET' && req.headers['x-requested-with'] !== 'fetch') return next(new HttpError(403, 'Solicitud no permitida.'));
  req.admin = admin;
  next();
}

// Limitador simple en memoria (por IP + clave)
function rateLimit({ windowMs, max, key = () => '' , message = 'Demasiados intentos. Intenta de nuevo más tarde.' }) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.reset < now) hits.delete(k); }, 60000).unref();
  return (req, res, next) => {
    const k = (req.ip || '') + '|' + key(req);
    const now = Date.now();
    let h = hits.get(k);
    if (!h || h.reset < now) { h = { n: 0, reset: now + windowMs }; hits.set(k, h); }
    h.n++;
    if (h.n > max) { res.setHeader('Retry-After', Math.ceil((h.reset - now) / 1000)); return next(new HttpError(429, message)); }
    next();
  };
}

function cleanupSessions() { q.run('DELETE FROM sessions WHERE expires_at < ?', Date.now()); }

module.exports = {
  hashPassword, verifyPassword, validatePasswordStrength, createSession, destroySession, currentAdmin, requireAdmin, enforceRole,
  rateLimit, cleanupSessions, createResetToken, consumeResetToken,
};
