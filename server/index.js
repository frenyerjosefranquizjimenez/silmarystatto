'use strict';
const path = require('path');
const express = require('express');
const multer = require('multer');
const cfg = require('./config');
const { q } = require('./db');
const { seedIfEmpty } = require('./seed');
const { renderIndex, renderStatic } = require('./render');
const { HttpError } = require('./util');
const N = require('./notify');
const A = require('./availability');
const backup = require('./backup');

const app = express();
app.disable('x-powered-by');
if (cfg.TRUST_PROXY) app.set('trust proxy', 1);

// Cabeceras de seguridad
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'", "img-src 'self' data: blob:", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com", "frame-src https://www.google.com https://maps.google.com", "connect-src 'self'",
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; '));
  if (cfg.IS_PROD) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});

try { app.use(require('compression')()); } catch {}

// Archivos públicos (las fotos privadas viven en otra carpeta y solo se sirven por /api/admin/files)
app.use('/uploads/public', express.static(cfg.UPLOADS_PUBLIC, { maxAge: '365d', immutable: true, index: false }));
const PUB = path.join(cfg.ROOT, 'public');
app.use('/css', express.static(path.join(PUB, 'css'), { maxAge: cfg.IS_PROD ? '30d' : 0 }));
app.use('/js', express.static(path.join(PUB, 'js'), { maxAge: cfg.IS_PROD ? '30d' : 0 }));
app.use('/img', express.static(path.join(PUB, 'img'), { maxAge: '30d' }));
app.get('/favicon.ico', (req, res) => res.redirect(301, '/img/favicon.svg'));

// Webhook de Stripe: necesita el cuerpo sin procesar para verificar la firma. Solo se aceptan eventos firmados.
app.post('/api/stripe/webhook', express.raw({ type: '*/*', limit: '1mb' }), (req, res) => {
  const STRIPE = require('./stripe');
  if (!STRIPE.verifySignature(req.body, req.get('stripe-signature'))) return res.status(400).json({ error: 'Firma no válida.' });
  let event;
  try { event = JSON.parse(req.body.toString('utf8')); } catch { return res.status(400).json({ error: 'JSON no válido.' }); }
  try { res.json({ received: true, ...STRIPE.handleEvent(event) }); }
  catch (e) { console.error('[stripe webhook]', e); res.status(500).json({ error: 'Error al procesar el evento.' }); }
});

app.use('/api/public', require('./routes/public'));
app.use('/api/admin', require('./routes/admin'));

// Panel administrativo (separado de la web pública, sin indexar)
app.get('/admin/admin.css', (req, res) => res.sendFile(path.join(PUB, 'admin', 'admin.css')));
app.get('/admin/admin.js', (req, res) => res.sendFile(path.join(PUB, 'admin', 'admin.js')));
app.get(['/admin', '/admin/'], (req, res) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'no-store');
  res.type('html').send(renderStatic('admin/index.html'));
});

// Página privada del cliente para seguir su reserva
app.get('/reserva/:code', (req, res) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.type('html').send(renderStatic('reserva.html'));
});

// URLs limpias de la web pública
const SECTIONS = ['/', '/portafolio', '/promociones', '/reservar', '/calendario', '/flash', '/diseno-personalizado', '/preguntas-frecuentes', '/cuidados', '/politicas', '/contacto'];
app.get(SECTIONS, (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.type('html').send(renderIndex(req.path));
});

app.get('/robots.txt', (req, res) => res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /reserva/\nDisallow: /api/\nSitemap: ${cfg.SITE_URL}/sitemap.xml\n`));
app.get('/sitemap.xml', (req, res) => {
  const urls = SECTIONS.map((p) => `<url><loc>${cfg.SITE_URL}${p}</loc><changefreq>weekly</changefreq><priority>${p === '/' ? '1.0' : '0.7'}</priority></url>`).join('');
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`);
});

// Baja de promociones por correo. GET muestra un botón (los filtros de correo abren enlaces solos);
// POST da de baja (también acepta el "un clic" de Gmail/Apple con List-Unsubscribe-Post).
function bajaPage(title, msg, form) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0909;color:#efe7e5;font-family:Helvetica,Arial,sans-serif;padding:20px}
.c{max-width:440px;background:#151112;border:1px solid #2c2424;border-radius:18px;padding:32px;text-align:center}h1{font-family:Georgia,serif;font-weight:normal;margin:0 0 12px}
p{color:#b9aeab;line-height:1.6}button,a.b{display:inline-block;margin-top:14px;border:0;border-radius:999px;padding:13px 26px;background:#c99391;color:#2a1716;font-weight:bold;font-size:15px;cursor:pointer;text-decoration:none}</style></head>
<body><div class="c"><h1>${esc(title)}</h1><p>${esc(msg)}</p>${form || '<a class="b" href="/">Ir al sitio</a>'}</div></body></html>`;
}
app.get('/baja', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const e = String(req.query.e || ''); const t = String(req.query.t || '');
  if (!e || !t) return res.status(400).type('html').send(bajaPage('Enlace incompleto', 'Abre el enlace completo que aparece al final del correo.'));
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  res.type('html').send(bajaPage('¿Dejar de recibir promociones?', `Ya no enviaremos promociones ni novedades a ${e}. Los avisos de tus citas seguirán llegando.`,
    `<form method="post" action="/baja"><input type="hidden" name="e" value="${esc(e)}"><input type="hidden" name="t" value="${esc(t)}"><button type="submit">Sí, darme de baja</button></form>`));
});
app.post('/baja', express.urlencoded({ extended: false, limit: '4kb' }), (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    require('./campaigns').unsubscribe(req.body?.e || req.query.e, req.body?.t || req.query.t);
    res.type('html').send(bajaPage('Listo, te diste de baja', 'No volverás a recibir promociones por correo. Si cambias de opinión, escríbenos.'));
  } catch { res.status(400).type('html').send(bajaPage('Enlace no válido', 'No pudimos procesar la baja con este enlace. Escríbenos y te quitamos de la lista.')); }
});

app.use('/api', (req, res, next) => next(new HttpError(404, 'Ruta no encontrada.')));
app.use((req, res) => res.status(404).type('html').send(renderStatic('404.html')));

// Manejo de errores
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  let status = err.status || 500;
  let message = err.message;
  if (err instanceof multer.MulterError) {
    status = 400;
    message = { LIMIT_FILE_SIZE: 'Uno de los archivos es demasiado grande (máx. 10 MB por foto).', LIMIT_FILE_COUNT: 'Demasiados archivos.', LIMIT_UNEXPECTED_FILE: 'Archivo inesperado.' }[err.code] || 'Error al subir archivos.';
  } else if (err.type === 'entity.parse.failed') { status = 400; message = 'Datos no válidos.'; }
  else if (!(err instanceof HttpError) && status >= 500) { console.error(err); message = 'Ocurrió un error inesperado. Intenta de nuevo.'; }
  if (req.path.startsWith('/api')) return res.status(status).json({ error: message, details: err.details });
  res.status(status).type('text/plain').send(message);
});

// En hostings sin consola: si no existe ninguna cuenta y están definidas ADMIN_EMAIL y ADMIN_PASSWORD,
// se crea la cuenta de administradora al arrancar. Después se puede borrar ADMIN_PASSWORD del hosting.
function bootstrapAdmin() {
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const pw = process.env.ADMIN_PASSWORD || '';
  if (!email || !pw || q.get('SELECT 1 FROM admins LIMIT 1')) return;
  const { hashPassword, validatePasswordStrength } = require('./auth');
  const err = validatePasswordStrength(pw);
  if (err || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { console.warn('[admin] No se creó la cuenta inicial:', err || 'correo no válido'); return; }
  q.run('INSERT INTO admins(email, password_hash, created_at) VALUES(?,?,?)', email, hashPassword(pw), Date.now());
  console.log(`[admin] Cuenta inicial creada para ${email}. Ya puedes quitar ADMIN_PASSWORD del hosting.`);
}

async function start() {
  await seedIfEmpty();
  setInterval(() => { try { A.cleanupHolds(); N.runReminders(); } catch (e) { console.error('[scheduler]', e.message); } }, 5 * 60e3).unref();
  setTimeout(() => { try { N.runReminders(); } catch {} }, 10e3).unref();
  backup.schedule();
  bootstrapAdmin();
  const admins = q.get('SELECT COUNT(*) n FROM admins').n;
  return new Promise((resolve) => {
    const server = app.listen(cfg.PORT, cfg.HOST, () => {
      console.log(`\n  Silmarys Fontanilla — servidor listo en ${cfg.SITE_URL}`);
      console.log(`  Panel: ${cfg.SITE_URL}/admin`);
      if (!admins) console.log('  ⚠  No hay cuenta de administradora. Crea una con:  npm run create-admin');
      const ns = N.status();
      const st = require('./stripe').status();
      console.log(`  Correo: ${ns.email ? 'configurado' : 'NO configurado'} · WhatsApp API: ${ns.whatsapp ? 'configurado' : 'NO configurado'}`);
      console.log(`  Stripe: ${st.ready ? `configurado (modo ${st.mode === 'test' ? 'PRUEBA' : 'REAL'})` : 'NO configurado — ' + st.reason}\n`);
      resolve(server);
    });
  });
}

if (require.main === module) start();
module.exports = { app, start };
