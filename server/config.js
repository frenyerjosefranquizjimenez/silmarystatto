'use strict';
// Carga de configuración desde variables de entorno (.env opcional, sin dependencias).
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

(function loadDotEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i < 0) continue;
    const key = line.slice(0, i).trim();
    let val = line.slice(i + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (process.env[key] === undefined) process.env[key] = val;
  }
})();

const env = process.env;
const DATA_DIR = path.resolve(ROOT, env.DATA_DIR || 'data');

module.exports = {
  ROOT,
  DATA_DIR,
  DB_FILE: path.join(DATA_DIR, 'app.db'),
  UPLOADS_PUBLIC: path.join(DATA_DIR, 'uploads', 'public'),
  UPLOADS_PRIVATE: path.join(DATA_DIR, 'uploads', 'private'),
  BACKUP_DIR: path.join(DATA_DIR, 'backups'),
  PORT: Number(env.PORT || 3000),
  HOST: env.HOST || '0.0.0.0',
  SITE_URL: (env.SITE_URL || 'http://localhost:' + (env.PORT || 3000)).replace(/\/$/, ''),
  NODE_ENV: env.NODE_ENV || 'development',
  IS_PROD: env.NODE_ENV === 'production',
  TIMEZONE: env.TIMEZONE || 'America/Chicago',
  TRUST_PROXY: env.TRUST_PROXY === '1' || env.TRUST_PROXY === 'true',
  ADMIN_NOTIFY_EMAIL: env.ADMIN_NOTIFY_EMAIL || '',
  ADMIN_NOTIFY_WHATSAPP: env.ADMIN_NOTIFY_WHATSAPP || '',
  SMTP: {
    host: env.SMTP_HOST || '',
    port: Number(env.SMTP_PORT || 587),
    secure: env.SMTP_SECURE === 'true',
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.SMTP_FROM || '',
  },
  WHATSAPP: {
    token: env.WHATSAPP_TOKEN || '',
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID || '',
    apiVersion: env.WHATSAPP_API_VERSION || 'v21.0',
  },
  BACKUP_KEEP: Number(env.BACKUP_KEEP || 14),
  // Stripe Checkout (depósitos con tarjeta). Por seguridad solo acepta claves de PRUEBA (sk_test_…)
  // salvo que STRIPE_ALLOW_LIVE=1. Las claves nunca se envían al navegador.
  STRIPE: {
    secretKey: env.STRIPE_SECRET_KEY || '',
    webhookSecret: env.STRIPE_WEBHOOK_SECRET || '',
    allowLive: env.STRIPE_ALLOW_LIVE === '1' || env.STRIPE_ALLOW_LIVE === 'true',
    currency: (env.STRIPE_CURRENCY || 'usd').toLowerCase(),
    apiBase: (env.STRIPE_API_BASE || 'https://api.stripe.com').replace(/\/$/, ''),
  },
};
