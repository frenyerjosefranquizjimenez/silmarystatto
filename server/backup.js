'use strict';
// Copias de seguridad de la base de datos (VACUUM INTO = copia consistente aunque haya escrituras).
const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const { db } = require('./db');

function create() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const name = `app-${stamp}.db`;
  const file = path.join(cfg.BACKUP_DIR, name);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  prune();
  return { name, size: fs.statSync(file).size, created_at: Date.now() };
}

function list() {
  return fs.readdirSync(cfg.BACKUP_DIR).filter((f) => /^app-[\w-]+\.db$/.test(f)).map((name) => {
    const st = fs.statSync(path.join(cfg.BACKUP_DIR, name));
    return { name, size: st.size, created_at: st.mtimeMs };
  }).sort((a, b) => b.created_at - a.created_at);
}

function prune() {
  for (const b of list().slice(cfg.BACKUP_KEEP)) { try { fs.unlinkSync(path.join(cfg.BACKUP_DIR, b.name)); } catch {} }
}

function resolve(name) {
  if (!/^app-[\w-]+\.db$/.test(String(name))) return null;
  const p = path.join(cfg.BACKUP_DIR, name);
  return fs.existsSync(p) ? p : null;
}

// Respaldo automático diario
function schedule() {
  const run = () => { try { const last = list()[0]; if (!last || Date.now() - last.created_at > 23 * 3600e3) create(); } catch (e) { console.error('[backup]', e.message); } };
  setTimeout(run, 60e3).unref();
  setInterval(run, 3600e3).unref();
}

module.exports = { create, list, resolve, schedule };
