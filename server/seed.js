'use strict';
// Primera carga: contenido inicial, servicios, categorías y portafolio a partir de /seed-images.
// Solo se ejecuta si la base de datos está vacía. No crea citas, clientes ni pagos de prueba.
const fs = require('fs');
const path = require('path');
const { q, getSetting, setSetting } = require('./db');
const { savePublicImage } = require('./uploads');
const { slugify } = require('./util');
const D = require('./defaults');
const cfg = require('./config');

const SEED_DIR = path.join(cfg.ROOT, 'seed-images');

const PORTFOLIO_SEED = [
  { file: 'ojos-realismo.jpg', title: 'Mirada con ramas finas', cat: 'Realismo', featured: 1 },
  { file: 'floral-amapola-hortensia.jpg', title: 'Amapola, hortensia y nombre', cat: 'Flores', featured: 1 },
  { file: 'retrato-bebe-fine-line.jpg', title: 'Retrato en línea fina', cat: 'Fine Line', featured: 1 },
  { file: 'espalda-ornamental-lettering.jpg', title: 'Ornamental con lettering en espalda', cat: 'Lettering', featured: 1 },
  { file: 'sol-luna-tinta-roja.jpg', title: 'Sol y luna en tinta roja', cat: 'Fine Line', featured: 1 },
  { file: 'floral-girasol-mariposa.jpg', title: 'Girasol, lirios y mariposa', cat: 'Flores', featured: 1 },
  { file: 'retrato-mascota-zeus.jpg', title: 'Retrato de mascota', cat: 'Realismo', featured: 1 },
  { file: 'anime-black-grey.jpg', title: 'Anime en black & grey', cat: 'Black and Grey', featured: 1 },
];

async function seedIfEmpty() {
  if (getSetting('site')) return false;
  console.log('[seed] Base de datos vacía: cargando contenido inicial…');
  const now = Date.now();
  const site = { ...D.site };
  const seo = { ...D.seo };

  const heroFile = path.join(SEED_DIR, 'silmarys-hero.jpg');
  if (fs.existsSync(heroFile)) {
    const img = await savePublicImage(fs.readFileSync(heroFile), 'hero', { maxWidth: 1400, thumbWidth: 720 });
    site.heroImage = img.image; site.heroImageSm = img.thumb; site.aboutImage = img.image;
    seo.ogImage = img.image;
  }
  for (const k of ['nav', 'contact', 'booking', 'schedule', 'policies', 'faq', 'aftercare']) setSetting(k, D[k]);
  setSetting('site', site);
  setSetting('seo', seo);

  D.services.forEach((s) => q.run(
    'INSERT INTO services(slug,name,description,duration_minutes,deposit_amount,requires_review,active,sort) VALUES(?,?,?,?,?,?,1,?)',
    s.slug, s.name, s.description, s.duration_minutes, s.deposit_amount, s.requires_review, s.sort));

  const catIds = {};
  D.categories.forEach((name, i) => {
    catIds[name] = Number(q.run('INSERT INTO portfolio_categories(name,slug,sort) VALUES(?,?,?)', name, slugify(name), i + 1).lastInsertRowid);
  });

  let sort = 1;
  for (const it of PORTFOLIO_SEED) {
    const f = path.join(SEED_DIR, it.file);
    if (!fs.existsSync(f)) continue;
    const img = await savePublicImage(fs.readFileSync(f), 'work');
    q.run('INSERT INTO portfolio_items(category_id,title,image,thumb,width,height,featured,sort,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
      catIds[it.cat] || null, it.title, img.image, img.thumb, img.width, img.height, it.featured, sort++, now);
  }

  // Promociones publicadas anteriormente por Silmarys: se guardan DESACTIVADAS y sin fechas
  // para que ella las reprograme. No se muestran como vigentes.
  let courseImg = null;
  const courseFile = path.join(SEED_DIR, 'curso-tatuaje-basico.jpg');
  if (fs.existsSync(courseFile)) courseImg = (await savePublicImage(fs.readFileSync(courseFile), 'promo')).image;
  q.run(`INSERT INTO promotions(title,badge,description,designs,conditions,image,price_before,price_promo,starts_on,ends_on,recurrence,recurrence_days,active,bookable,sort,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    '3 tatuajes minimalistas por $130', 'Promo del mes',
    'Negros, rojos o negro y rojo — chiquitos y de línea simple. Tú eliges el color de la tinta, el diseño y la zona.',
    'Un nombre, una fecha, una frase corta, un objeto o lo que se te ocurra (diseños pequeños de línea simple).',
    '', null, null, 130, null, null, 'none', '[]', 0, 1, 1, now, now);
  q.run(`INSERT INTO promotions(title,badge,description,designs,conditions,image,price_before,price_promo,starts_on,ends_on,recurrence,recurrence_days,active,bookable,sort,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    'Curso presencial: Tatuaje Básico', 'Curso',
    'Higiene y seguridad, agujas y stencil, demostración en vivo, práctica en piel sintética y tatuaje en piel real. Incluye kit completo, certificado y snacks. Cupos limitados.',
    '', 'Aparta tu cupo con $200.', courseImg, null, 1000, null, null, 'none', '[]', 0, 0, 2, now, now);

  // Métodos de pago: Zelle queda creado pero INACTIVO hasta que Silmarys cargue sus datos reales.
  q.run('INSERT INTO payment_methods(name,details,active,sort) VALUES(?,?,0,1)', 'Zelle', '');
  console.log('[seed] Listo.');
  return true;
}

module.exports = { seedIfEmpty };
