'use strict';
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const cfg = require('./config');

for (const d of [cfg.DATA_DIR, cfg.UPLOADS_PUBLIC, cfg.UPLOADS_PRIVATE, cfg.BACKUP_DIR]) fs.mkdirSync(d, { recursive: true });

const db = new DatabaseSync(cfg.DB_FILE);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
// La base de datos solo la lee el proceso del servidor (en Linux: permisos 600). Nunca se sirve por HTTP.
try { fs.chmodSync(cfg.DB_FILE, 0o600); } catch {}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,           -- sha256 del token de sesión
  admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  ip TEXT, user_agent TEXT
);

CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  duration_minutes INTEGER NOT NULL DEFAULT 60,
  deposit_amount REAL,            -- NULL = por configurar; 0 = sin depósito
  requires_review INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS promotions (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  badge TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  designs TEXT NOT NULL DEFAULT '',
  conditions TEXT NOT NULL DEFAULT '',
  image TEXT,
  price_before REAL,
  price_promo REAL,
  starts_on TEXT,
  ends_on TEXT,
  recurrence TEXT NOT NULL DEFAULT 'none',   -- none | weekly | monthly
  recurrence_days TEXT NOT NULL DEFAULT '[]', -- weekly: 0-6 ; monthly: 1-31
  active INTEGER NOT NULL DEFAULT 1,
  bookable INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS portfolio_categories (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS portfolio_items (
  id INTEGER PRIMARY KEY,
  category_id INTEGER REFERENCES portfolio_categories(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL,
  thumb TEXT NOT NULL,
  width INTEGER, height INTEGER,
  featured INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS flash_designs (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  image TEXT,
  thumb TEXT,
  price REAL,
  promo_price REAL,
  size TEXT NOT NULL DEFAULT '',
  exclusive INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'available',   -- available | reserved
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_methods (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS blocks (
  id INTEGER PRIMARY KEY,
  date TEXT NOT NULL,
  start_time TEXT,               -- NULL = día completo
  end_time TEXT,
  reason TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_blocks_date ON blocks(date);

CREATE TABLE IF NOT EXISTS slot_holds (
  token TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  service_id INTEGER,
  ip TEXT,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_holds_date ON slot_holds(date);

CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  access_token TEXT NOT NULL,    -- secreto del enlace privado del cliente (/reserva/CODIGO?t=...)
  service_id INTEGER REFERENCES services(id),
  promotion_id INTEGER REFERENCES promotions(id) ON DELETE SET NULL,
  flash_id INTEGER REFERENCES flash_designs(id) ON DELETE SET NULL,
  date TEXT,                     -- NULL mientras la solicitud está en revisión sin fecha
  start_time TEXT,
  end_time TEXT,
  status TEXT NOT NULL,          -- pending_review (nueva) | in_review | design_pending | quote_sent | awaiting_deposit | confirmed | completed | cancelled | rejected | no_show
  payment_status TEXT NOT NULL,  -- pending | proof_received | in_review | verified | rejected | not_required
  deposit_amount REAL,
  client_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  tattoo_type TEXT NOT NULL DEFAULT '',
  size TEXT NOT NULL DEFAULT '',
  body_part TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  budget TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'web', -- web | admin
  policies_accepted_at INTEGER,
  admin_notes TEXT NOT NULL DEFAULT '',
  cancel_reason TEXT NOT NULL DEFAULT '',
  cancelled_by TEXT,
  reminders TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_appt_date ON appointments(date);
CREATE INDEX IF NOT EXISTS idx_appt_status ON appointments(status);

CREATE TABLE IF NOT EXISTS appointment_files (
  id INTEGER PRIMARY KEY,
  appointment_id INTEGER NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,            -- reference | proof
  stored_name TEXT NOT NULL,
  original_name TEXT NOT NULL DEFAULT '',
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_events (
  id INTEGER PRIMARY KEY,
  appointment_id INTEGER NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  from_status TEXT, to_status TEXT NOT NULL,
  amount REAL, method TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  actor TEXT NOT NULL,           -- client | admin:<email> | system
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS incomes (
  id INTEGER PRIMARY KEY,
  appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
  amount REAL NOT NULL,
  method TEXT NOT NULL DEFAULT '',
  concept TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS appointment_events (
  id INTEGER PRIMARY KEY,
  appointment_id INTEGER NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  actor TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY,
  appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
  audience TEXT NOT NULL,        -- admin | client
  channel TEXT NOT NULL,         -- panel | email | whatsapp
  event TEXT NOT NULL,
  recipient TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,          -- sent | failed | not_configured | unread | read
  error TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notif_aud ON notifications(audience, channel, status);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  admin_email TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL DEFAULT '',
  entity_id TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
`;
db.exec(SCHEMA);

// ---------- Migraciones (idempotentes: se pueden ejecutar en cada arranque) ----------
function addColumn(table, col, def) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
}
addColumn('admins', 'role', "TEXT NOT NULL DEFAULT 'owner'");      // owner | staff
addColumn('admins', 'name', "TEXT NOT NULL DEFAULT ''");
addColumn('appointments', 'preferred_date', 'TEXT');                // fecha preferida (solicitudes sin horario)
addColumn('appointments', 'preferred_time', "TEXT NOT NULL DEFAULT ''");
addColumn('appointments', 'price_final', 'REAL');                   // precio final del presupuesto
addColumn('appointments', 'deposit_mode', "TEXT NOT NULL DEFAULT 'fixed'"); // fixed | percent
addColumn('appointments', 'deposit_value', 'REAL');
addColumn('appointments', 'quote_note', "TEXT NOT NULL DEFAULT ''");
addColumn('appointments', 'quote_sent_at', 'INTEGER');
addColumn('appointments', 'quote_accepted_at', 'INTEGER');
addColumn('appointments', 'date_proposed_at', 'INTEGER');
addColumn('appointments', 'date_confirmed_at', 'INTEGER');
addColumn('appointments', 'reject_reason', "TEXT NOT NULL DEFAULT ''");
addColumn('appointments', 'session_minutes', 'INTEGER');            // duración estimada de la sesión
addColumn('appointments', 'stripe_session_id', 'TEXT');
addColumn('incomes', 'reference', "TEXT NOT NULL DEFAULT ''");      // id de pago externo (Stripe)
addColumn('incomes', 'kind', "TEXT NOT NULL DEFAULT 'deposit'");    // deposit | payment

db.exec(`
CREATE TABLE IF NOT EXISTS designs (
  id INTEGER PRIMARY KEY,
  appointment_id INTEGER NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  stored_name TEXT NOT NULL,
  original_name TEXT NOT NULL DEFAULT '',
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,            -- sent | approved | changes_requested | superseded
  client_comment TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  responded_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_designs_appt ON designs(appointment_id);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY,
  appointment_id INTEGER NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  sender TEXT NOT NULL,            -- admin | client
  author TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'message', -- message | changes_request
  body TEXT NOT NULL,
  read_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_appt ON messages(appointment_id);

CREATE TABLE IF NOT EXISTS client_notes (
  client_key TEXT PRIMARY KEY,     -- correo en minúsculas o "tel:" + dígitos
  notes TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS stripe_events (
  id TEXT PRIMARY KEY,             -- evita procesar dos veces el mismo webhook
  type TEXT NOT NULL,
  appointment_id INTEGER,
  created_at INTEGER NOT NULL
);
`);

// Lista de correos para promociones y campañas enviadas
db.exec(`
CREATE TABLE IF NOT EXISTS mailing_list (
  email TEXT PRIMARY KEY,           -- siempre en minúsculas
  name TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'booking', -- booking | manual
  created_at INTEGER NOT NULL,
  unsubscribed_at INTEGER,          -- con fecha = dado de baja (nunca se le vuelve a enviar)
  unsubscribed_by TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS campaigns (
  id INTEGER PRIMARY KEY,
  subject TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  deadline TEXT,
  cta_label TEXT NOT NULL DEFAULT '',
  cta_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'sending', -- sending | sent | partial | failed | interrupted
  total INTEGER NOT NULL DEFAULT 0,
  sent INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  last_error TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  finished_at INTEGER
);
`);

const q = {
  get: (sql, ...p) => db.prepare(sql).get(...p),
  all: (sql, ...p) => db.prepare(sql).all(...p),
  run: (sql, ...p) => db.prepare(sql).run(...p),
};

// Transacción exclusiva (BEGIN IMMEDIATE) — evita reservas duplicadas incluso con varios procesos.
function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch {}
    throw e;
  }
}

function getSetting(key, def = null) {
  const row = q.get('SELECT value FROM settings WHERE key = ?', key);
  if (!row) return def;
  try { return JSON.parse(row.value); } catch { return def; }
}
function setSetting(key, value) {
  q.run('INSERT INTO settings(key, value, updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at',
    key, JSON.stringify(value), Date.now());
}

function audit(adminEmail, action, entity = '', entityId = '', details = '', ip = '') {
  q.run('INSERT INTO audit_log(admin_email, action, entity, entity_id, details, ip, created_at) VALUES(?,?,?,?,?,?,?)',
    adminEmail, action, entity, String(entityId ?? ''), typeof details === 'string' ? details : JSON.stringify(details), ip || '', Date.now());
}

function apptEvent(appointmentId, type, details, actor) {
  q.run('INSERT INTO appointment_events(appointment_id, type, details, actor, created_at) VALUES(?,?,?,?,?)',
    appointmentId, type, details || '', actor, Date.now());
}

module.exports = { db, q, tx, getSetting, setSetting, audit, apptEvent };
