'use strict';
// Renderizado del lado del servidor del HTML público: SEO, Open Graph, datos estructurados y
// contenido inicial (para que el primer pintado sea inmediato y Google lea el contenido).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const { publicSite } = require('./content');
const { escapeHtml: e } = require('./util');

const PUB = path.join(cfg.ROOT, 'public');
let cache = {};
function tpl(name) {
  if (!cfg.IS_PROD || !cache[name]) cache[name] = fs.readFileSync(path.join(PUB, name), 'utf8');
  return cache[name];
}

// Versionado de archivos estáticos para caché larga
const versions = {};
function asset(rel) {
  if (!cfg.IS_PROD || !versions[rel]) {
    try { versions[rel] = crypto.createHash('md5').update(fs.readFileSync(path.join(PUB, rel))).digest('hex').slice(0, 10); }
    catch { versions[rel] = '0'; }
  }
  return `/${rel.replace(/\\/g, '/')}?v=${versions[rel]}`;
}

const abs = (u) => (!u ? '' : /^https?:\/\//.test(u) ? u : cfg.SITE_URL + u);

function jsonLd(data) {
  const c = data.contact;
  const sameAs = [c.instagram, c.tiktok].filter(Boolean);
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'TattooParlor',
    name: `${data.site.brandName} — Tattoo Artist`,
    url: cfg.SITE_URL,
    image: abs(data.seo.ogImage || data.site.heroImage),
    description: data.seo.description,
    address: { '@type': 'PostalAddress', streetAddress: c.address, addressLocality: c.city, addressRegion: c.region, addressCountry: c.country || 'US', ...(c.postalCode ? { postalCode: c.postalCode } : {}) },
    areaServed: 'Dallas–Fort Worth, TX',
    employee: { '@type': 'Person', name: 'Silmarys Fontanilla', jobTitle: 'Tattoo Artist' },
    ...(c.phone ? { telephone: c.phone } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  };
  return JSON.stringify(ld).replace(/</g, '\\u003c');
}

// Logotipo subido desde el panel o, si no hay, monograma con las iniciales del nombre del negocio
function brandMark(s) {
  if (s.logo) return `<img class="brand__logo" src="${e(s.logo)}" alt="">`;
  const initials = String(s.brandName || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return `<span class="brand__mono" aria-hidden="true">${e(initials || '•')}</span>`;
}

function renderIndex(reqPath = '/') {
  const data = publicSite();
  const s = data.site;
  const title = data.seo.title || `${s.brandName} | Tattoo Artist`;
  const nav = data.nav.map((n) => `<li><a href="${e(n.href)}"${n.highlight ? ' class="is-highlight"' : ''}>${e(n.label)}</a></li>`).join('');
  const map = {
    TITLE: e(title), DESCRIPTION: e(data.seo.description), CANONICAL: e(cfg.SITE_URL + (reqPath === '/' ? '/' : reqPath)),
    OG_IMAGE: e(abs(data.seo.ogImage || s.heroImage)), SITE_URL: e(cfg.SITE_URL), JSONLD: jsonLd(data),
    INITIAL_DATA: JSON.stringify(data).replace(/</g, '\\u003c'),
    BRAND: e(s.brandName), BRAND_MARK: brandMark(s), HERO_IMAGE: e(s.heroImage || ''), HERO_IMAGE_SM: e(s.heroImageSm || s.heroImage || ''),
    HERO_EYEBROW: e(s.heroEyebrow), HERO_TITLE: e(s.heroTitle), HERO_SUBTITLE: e(s.heroSubtitle), HERO_PHRASE: e(s.heroPhrase),
    CTA_EXPLORE: e(s.ctaExplore), CTA_BOOK: e(s.ctaBook), NAV: nav,
    CSS: asset('css/site.css'), JS: asset('js/site.js'), SECTION: e(reqPath.replace(/^\//, '')),
  };
  return tpl('index.html').replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (k in map ? map[k] : m));
}

function renderStatic(name, extra = {}) {
  const map = { CSS: asset('css/site.css'), MANAGE_JS: asset('js/manage.js'), ADMIN_CSS: asset('admin/admin.css'), ADMIN_JS: asset('admin/admin.js'), ...extra };
  return tpl(name).replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (k in map ? map[k] : m));
}

module.exports = { renderIndex, renderStatic };
