/* Silmarys Fontanilla — web pública (sin dependencias) */
(() => {
  'use strict';

  let DATA = JSON.parse(document.getElementById('initial-data').textContent);
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  // ---------- Utilidades ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return el;
  }
  const svgIcon = (path) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = path; return s; };
  const ICONS = {
    wa: '<path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm4.5 12.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2c0 1.3.9 2.5 1 2.7.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/>',
    tt: '<path d="M16.6 2h-3.3v13.3a2.9 2.9 0 1 1-2-2.8V9.1a6.3 6.3 0 1 0 5.3 6.2V8.6a8 8 0 0 0 4.4 1.4V6.7a4.6 4.6 0 0 1-4.4-4.7Z"/>',
    ig: '<path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 8.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4ZM17.3 5.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4ZM12 2c-2.7 0-3 0-4.1.1C4.3 2.3 2.3 4.3 2.1 7.9 2 9 2 9.3 2 12s0 3 .1 4.1c.2 3.6 2.2 5.6 5.8 5.8 1.1.1 1.4.1 4.1.1s3 0 4.1-.1c3.6-.2 5.6-2.2 5.8-5.8.1-1.1.1-1.4.1-4.1s0-3-.1-4.1c-.2-3.6-2.2-5.6-5.8-5.8C15 2 14.7 2 12 2Zm0 1.8c2.7 0 3 0 4 .1 2.6.1 3.9 1.4 4 4 .1 1 .1 1.3.1 4s0 3-.1 4c-.1 2.6-1.4 3.9-4 4-1 .1-1.3.1-4 .1s-3 0-4-.1c-2.6-.1-3.9-1.4-4-4-.1-1-.1-1.3-.1-4s0-3 .1-4c.1-2.6 1.4-3.9 4-4 1-.1 1.3-.1 4-.1Z"/>',
    mail: '<path d="M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm9 7.2L4 7.3V17h16V7.3l-8 4.9Zm7.1-5.4H4.9L12 11l7.1-4.2Z"/>',
    phone: '<path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.1.37 2.3.57 3.6.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1L6.6 10.8Z"/>',
    pin: '<path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"/>',
  };

  const money = (n) => (n == null || n === '' ? null : '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 }));
  const dObj = (d) => new Date(d + 'T12:00:00');
  const fmtDate = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => dObj(d).toLocaleDateString('es-US', o);
  const fmtTime = (t) => { if (!t) return ''; const [hh, mm] = t.split(':').map(Number); return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'a. m.' : 'p. m.'}`; };
  const DOW = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const addMonths = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  const addDaysStr = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const waLink = (msg) => { const n = String(DATA.contact.whatsapp || '').replace(/\D/g, ''); return n ? `https://wa.me/${n}?text=${encodeURIComponent(msg || DATA.contact.whatsappMessage || '')}` : null; };
  const statusLabel = { pending_review: 'Nueva solicitud', in_review: 'En revisión', design_pending: 'Diseño por aprobar', quote_sent: 'Presupuesto enviado', awaiting_deposit: 'Pendiente de depósito', confirmed: 'Confirmada', completed: 'Realizada', cancelled: 'Cancelada', rejected: 'Rechazada', no_show: 'No asistió' };
  const payLabel = { pending: 'Pago pendiente', proof_received: 'Comprobante recibido', in_review: 'En revisión', verified: 'Pago verificado', rejected: 'Pago rechazado', not_required: 'Sin depósito' };

  async function api(path, opts = {}) {
    const r = await fetch('/api/public' + path, { credentials: 'same-origin', ...opts });
    let body = null;
    try { body = await r.json(); } catch {}
    if (!r.ok) { const e = new Error(body?.error || 'No pudimos completar la acción. Revisa tu conexión.'); e.status = r.status; throw e; }
    return body;
  }
  let toastT;
  function toast(msg, err = false) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false; t.classList.toggle('is-err', err);
    clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 4200);
  }
  function openModal(...content) {
    const m = $('#modal'); const body = $('#modalBody');
    body.replaceChildren(...content); m.hidden = false; document.body.style.overflow = 'hidden';
    $('.modal__close', m).focus();
  }
  function closeModal() { $('#modal').hidden = true; document.body.style.overflow = ''; }
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); });

  // ---------- Navegación ----------
  const topbar = $('#topbar'); const burger = $('#burger'); const nav = $('#mainnav'); const mobilebar = $('#mobilebar');
  function onScroll() {
    topbar.classList.toggle('is-solid', window.scrollY > 30);
    mobilebar.classList.toggle('is-shown', window.scrollY > window.innerHeight * 0.6);
  }
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  function setMenu(open) { nav.classList.toggle('is-open', open); burger.setAttribute('aria-expanded', open); document.body.style.overflow = open ? 'hidden' : ''; }
  burger.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { setMenu(false); closeModal(); closeLightbox(); } });

  // Enlaces "/#seccion" sin recargar cuando ya estamos en la página
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="/#"]');
    if (!a || a.hasAttribute('data-book')) return;
    const id = a.getAttribute('href').slice(2); const target = document.getElementById(id);
    if (target) { e.preventDefault(); target.scrollIntoView({ behavior: 'smooth' }); history.replaceState(null, '', '#' + id); }
  });

  // Animaciones de entrada
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); } });
  }, { rootMargin: '0px 0px -8% 0px' }) : null;
  const observeReveal = (root = document) => $$('.reveal:not(.is-in)', root).forEach((el) => (io ? io.observe(el) : el.classList.add('is-in')));

  // Resaltar sección activa en el menú
  if ('IntersectionObserver' in window) {
    const links = $$('#navlist a');
    const spy = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        links.forEach((l) => l.classList.toggle('is-active', l.getAttribute('href').endsWith('#' + en.target.id)));
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    $$('main > section[id]').forEach((s) => spy.observe(s));
  }

  // ---------- Promociones ----------
  function recurrenceText(p) {
    const days = (p.recurrence_days || []).map(Number);
    if (p.recurrence === 'weekly' && days.length) return 'Cada ' + days.sort().map((d) => DOW[d]).join(', ');
    if (p.recurrence === 'monthly' && days.length) return `Días ${days.sort((a, b) => a - b).join(', ')} de cada mes`;
    return '';
  }
  function validityText(p) {
    const parts = [];
    const rec = recurrenceText(p); if (rec) parts.push(rec);
    if (p.ends_on) parts.push('Válida hasta el ' + fmtDate(p.ends_on, { day: 'numeric', month: 'long' }));
    return parts.join(' · ');
  }
  function promoCard(p) {
    const wa = waLink(`Hola Silmarys, me interesa la promoción "${p.title}".`);
    return h('article', { class: 'promo reveal' },
      p.image && h('div', { class: 'promo__img' }, h('img', { src: p.image, alt: p.title, loading: 'lazy', decoding: 'async' })),
      h('div', { class: 'promo__body' },
        p.badge && h('span', { class: 'promo__badge' }, p.badge),
        h('h3', null, p.title),
        p.price_promo != null && h('div', { class: 'promo__price' }, h('span', { class: 'promo__now grad-text' }, money(p.price_promo)), p.price_before != null && h('span', { class: 'promo__before' }, money(p.price_before))),
        validityText(p) && h('p', { class: 'promo__meta' }, validityText(p)),
        p.description && h('p', { class: 'promo__desc' }, p.description),
        (p.designs || p.conditions) && h('details', { class: 'promo__more' }, h('summary', null, 'Diseños y condiciones'),
          p.designs && h('p', null, h('strong', null, 'Diseños participantes: '), p.designs),
          p.conditions && h('p', null, h('strong', null, 'Condiciones: '), p.conditions)),
        p.bookable
          ? h('a', { class: 'btn btn--rose btn--block', href: '/#reservar', onclick: (e) => { e.preventDefault(); startBooking({ service: 'promocional', promoId: p.id }); } }, 'Reservar esta promo')
          : (wa ? h('a', { class: 'btn btn--ghost btn--block', href: wa, target: '_blank', rel: 'noopener' }, 'Más información')
            : DATA.contact.instagram && h('a', { class: 'btn btn--ghost btn--block', href: DATA.contact.instagram, target: '_blank', rel: 'noopener' }, 'Reserva por DM ' + (DATA.contact.instagramHandle || ''))),
      ));
  }
  function renderPromos() {
    const { active, upcoming } = DATA.promotions;
    $('#promosTitle').textContent = DATA.site.promoTitle || 'Promociones activas';
    const box = $('#promosActive');
    if (active.length) box.replaceChildren(...active.map(promoCard));
    else {
      const wa = waLink();
      box.replaceChildren(h('div', { class: 'empty reveal', style: 'grid-column:1/-1' },
        h('h3', null, 'No hay promociones activas en este momento'),
        h('p', null, 'Las nuevas promociones se publican aquí primero. Mientras tanto, puedes reservar tu cita o pedir una cotización.'),
        h('div', { class: 'custom__ctas' }, h('a', { class: 'btn btn--rose', href: '/#reservar', 'data-book': '' }, 'Reservar cita'),
          wa && h('a', { class: 'btn btn--ghost', href: wa, target: '_blank', rel: 'noopener' }, 'Preguntar por WhatsApp'))));
    }
    $('#promosUpcoming').hidden = !upcoming.length;
    $('#promosUpcomingList').replaceChildren(...upcoming.map((p) => h('div', { class: 'upcoming__item' },
      h('div', { class: 'upcoming__date' }, h('b', null, dObj(p.next_date).getDate()), h('small', null, fmtDate(p.next_date, { month: 'short' }))),
      h('div', null, h('strong', null, p.title), h('div', { class: 'small muted' },
        p.price_promo != null ? money(p.price_promo) + ' · ' : '', 'Desde el ' + fmtDate(p.next_date, { weekday: 'long', day: 'numeric', month: 'long' }))))));
  }

  // ---------- Portafolio + visor ----------
  let galleryList = []; let lbIndex = 0; let currentCat = 'all';
  const catName = (id) => DATA.categories.find((c) => c.id === id)?.name || '';
  function renderPortfolio() {
    const cats = DATA.categories.filter((c) => c.count > 0);
    const chip = (id, label) => h('button', { class: 'chip', role: 'tab', 'aria-selected': String(currentCat === id), onclick: () => { currentCat = id; renderPortfolio(); } }, label);
    $('#portFilters').replaceChildren(chip('all', 'Todos'), ...cats.map((c) => chip(c.id, c.name)));
    galleryList = DATA.portfolio.filter((p) => currentCat === 'all' || p.category_id === currentCat);
    const g = $('#gallery');
    if (!galleryList.length) { g.replaceChildren(h('p', { class: 'empty' }, 'Pronto habrá fotos en esta categoría.')); return; }
    g.replaceChildren(...galleryList.map((p, i) => h('button', { class: 'gallery__item', type: 'button', 'aria-label': `Ampliar: ${p.title || 'tatuaje'}`, onclick: () => openLightbox(i) },
      h('img', { src: p.thumb, alt: p.title ? `${p.title} — tatuaje de Silmarys Fontanilla` : 'Tatuaje de Silmarys Fontanilla', loading: 'lazy', decoding: 'async',
        width: p.width ? 640 : null, height: p.width ? Math.round(640 * p.height / p.width) : null }),
      h('figcaption', null, catName(p.category_id) && h('small', null, catName(p.category_id)), p.title))));
  }
  const lb = $('#lightbox');
  function openLightbox(i, list) { if (list) galleryList = list; lbIndex = i; showLb(); lb.hidden = false; document.body.style.overflow = 'hidden'; $('.lightbox__close').focus(); }
  function closeLightbox() { if (lb.hidden) return; lb.hidden = true; document.body.style.overflow = ''; }
  function showLb() {
    const p = galleryList[lbIndex]; if (!p) return;
    $('#lbImg').src = p.image; $('#lbImg').alt = p.title || 'Tatuaje';
    $('#lbCap').textContent = [catName(p.category_id), p.title].filter(Boolean).join(' · ');
    $$('.lightbox__nav').forEach((b) => { b.hidden = galleryList.length < 2; });
  }
  const lbStep = (d) => { lbIndex = (lbIndex + d + galleryList.length) % galleryList.length; showLb(); };
  lb.addEventListener('click', (e) => {
    const a = e.target.closest('[data-lb]')?.dataset.lb;
    if (a === 'close' || e.target === lb) closeLightbox(); else if (a === 'prev') lbStep(-1); else if (a === 'next') lbStep(1);
  });
  document.addEventListener('keydown', (e) => { if (lb.hidden) return; if (e.key === 'ArrowLeft') lbStep(-1); if (e.key === 'ArrowRight') lbStep(1); });
  let touchX = null;
  lb.addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener('touchend', (e) => { if (touchX == null) return; const dx = e.changedTouches[0].clientX - touchX; if (Math.abs(dx) > 50) lbStep(dx < 0 ? 1 : -1); touchX = null; });

  // ---------- Sobre / Flash / Personalizado / Pagos / Info ----------
  function renderAbout() {
    const s = DATA.site; const c = DATA.contact;
    $('#aboutImg').src = s.aboutImage || s.heroImage || '';
    $('#aboutStudio').textContent = s.studioName ? `${s.studioName} · ${c.city || ''}, ${c.region || ''}` : '';
    $('#aboutTitle').textContent = s.aboutTitle; $('#aboutText').textContent = s.aboutText;
    const facts = ['Fine line, realismo, black & grey, lettering y florales', `Estudio en ${[c.address, c.city].filter(Boolean).join(', ')} — área Dallas–Fort Worth`, 'Reserva online con depósito verificado por Silmarys'];
    $('#aboutFacts').replaceChildren(...facts.map((f) => h('li', null, f)));
  }

  function renderFlash() {
    const grid = $('#flashGrid');
    if (!DATA.flash.length) {
      grid.replaceChildren(h('div', { class: 'empty', style: 'grid-column:1/-1' }, h('h3', null, 'Nuevos diseños flash muy pronto'),
        h('p', null, 'Mientras tanto, cuéntame tu idea y creamos un diseño personalizado.'),
        h('a', { class: 'btn btn--rose', href: '/#reservar', 'data-book': 'personalizado' }, 'Solicitar diseño')));
      return;
    }
    const list = DATA.flash.map((f) => ({ ...f, title: f.name, category_id: null, image: f.image }));
    grid.replaceChildren(...DATA.flash.map((f, i) => {
      const reserved = f.status !== 'available';
      return h('article', { class: 'flashcard reveal' + (reserved ? ' is-reserved' : '') },
        h('button', { class: 'flashcard__img', type: 'button', 'aria-label': 'Ampliar ' + f.name, onclick: () => openLightbox(i, list) },
          f.thumb && h('img', { src: f.thumb, alt: 'Diseño flash: ' + f.name, loading: 'lazy', decoding: 'async' }),
          h('span', { class: 'flashcard__tag' }, reserved ? 'Reservado' : (f.exclusive ? 'Exclusivo' : 'Disponible'))),
        h('div', { class: 'flashcard__body' },
          h('h3', null, f.name),
          f.size && h('span', { class: 'small muted' }, 'Tamaño aprox.: ' + f.size),
          (f.price != null || f.promo_price != null) && h('span', { class: 'flashcard__price' },
            money(f.promo_price ?? f.price), f.promo_price != null && f.price != null && h('s', null, money(f.price))),
          reserved ? h('button', { class: 'btn btn--ghost btn--sm', disabled: true }, 'Reservado')
            : h('button', { class: 'btn btn--rose btn--sm', type: 'button', onclick: () => startBooking({ service: 'flash', flashId: f.id }) }, 'Solicitar')));
    }));
  }

  function renderCustom() {
    $('#customTitle').textContent = DATA.site.customTitle; $('#customText').textContent = DATA.site.customText;
    const wa = waLink('Hola Silmarys, tengo una idea de tatuaje personalizado y quiero una cotización.');
    const cw = $('#customWa'); cw.hidden = !wa; if (wa) cw.href = wa;
    const tt = $('#customTt'); tt.hidden = !DATA.contact.tiktok; if (DATA.contact.tiktok) tt.href = DATA.contact.tiktok;
    const mw = $('#mobileWa'); mw.hidden = !waLink(); if (waLink()) mw.href = waLink();
  }

  function payMethodsNodes() {
    const methods = DATA.paymentMethods;
    if (!methods.length) return [h('div', { class: 'paymethod' }, h('strong', null, 'Métodos de pago'), h('p', null, 'Silmarys te indicará los datos de pago al revisar tu solicitud.'))];
    return methods.map((m) => h('div', { class: 'paymethod' }, h('strong', null, m.name), h('p', null, m.details || 'Datos disponibles al confirmar tu solicitud.')));
  }
  function renderPayWarning() {
    $$('[data-beneficiary]').forEach((el) => { el.textContent = DATA.booking.beneficiaryName; });
    $('#payMethods').replaceChildren(...payMethodsNodes());
  }

  const PENDING_TEXT = 'Silmarys está terminando de redactar esta sección. Si tienes dudas, escríbele antes de reservar.';
  function renderInfo() {
    $('#faqList').replaceChildren(...DATA.faq.map((f, i) => h('details', { class: 'acc', open: i === 0 }, h('summary', null, f.q), h('div', { class: 'acc__body' + (f.a ? '' : ' is-pending') }, f.a || PENDING_TEXT))));
    $('#careTitle').textContent = DATA.aftercare.title || 'Cuidados del tatuaje';
    const cb = $('#careBody'); cb.textContent = DATA.aftercare.body || 'Las instrucciones de cuidado se publicarán aquí. Mientras tanto, sigue las indicaciones que te dé Silmarys al terminar tu sesión.';
    cb.classList.toggle('muted', !DATA.aftercare.body);
    $('#policyList').replaceChildren(...policyNodes());
  }
  const policyNodes = () => DATA.policies.map((p) => h('details', { class: 'acc' }, h('summary', null, p.title), h('div', { class: 'acc__body' + (p.body ? '' : ' is-pending') }, p.body || PENDING_TEXT)));

  function renderContact() {
    const c = DATA.contact;
    const full = [c.address, [c.city, c.region].filter(Boolean).join(', '), c.postalCode].filter(Boolean).join(', ');
    $('#contactAddr').replaceChildren(h('small', null, c.studioName || 'Estudio'), c.address, h('br'), [c.city, c.region].filter(Boolean).join(', ') + (c.postalCode ? ' ' + c.postalCode : ''),
      c.hoursText && h('span', { class: 'small muted', style: 'display:block;margin-top:8px' }, c.hoursText));
    const links = [];
    const wa = waLink();
    if (wa) links.push(['wa', wa, 'WhatsApp']);
    if (c.tiktok) links.push(['tt', c.tiktok, 'TikTok']);
    if (c.instagram) links.push(['ig', c.instagram, 'Instagram ' + (c.instagramHandle || '')]);
    if (c.email) links.push(['mail', 'mailto:' + c.email, c.email]);
    if (c.phone) links.push(['phone', 'tel:' + c.phone.replace(/[^\d+]/g, ''), c.phone]);
    links.push(['pin', 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(full), 'Cómo llegar']);
    $('#contactLinks').replaceChildren(...links.map(([ic, href, label]) => h('li', null, h('a', { href, target: href.startsWith('http') ? '_blank' : null, rel: 'noopener' }, svgIcon(ICONS[ic]), label))));
    $('#footerAddr').textContent = `${c.studioName ? c.studioName + ' · ' : ''}${full}`;
    $('#mapLoad').onclick = () => {
      $('#mapBox').replaceChildren(h('iframe', { title: 'Mapa del estudio', loading: 'lazy', referrerpolicy: 'no-referrer-when-downgrade', src: `https://www.google.com/maps?q=${encodeURIComponent(full)}&output=embed` }));
    };
    $('#year').textContent = new Date().getFullYear();
  }

  // ---------- Calendario (componente reutilizable) ----------
  function Calendar(root, { pick = false, onSelect, selected = null } = {}) {
    const today = DATA.today;
    const maxMonth = addDaysStr(today, DATA.booking.maxDaysAhead).slice(0, 7);
    const state = { month: (selected || today).slice(0, 7), selected, days: [], next: [], loading: false };
    async function load() {
      state.loading = true; render();
      try { const r = await api('/availability/month?month=' + state.month); state.days = r.days; state.next = r.next; }
      catch (e) { toast(e.message, true); }
      state.loading = false; render();
      api_cb?.(state);
    }
    let api_cb = null;
    function render() {
      const [y, m] = state.month.split('-').map(Number);
      const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
      const title = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('es-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
      const prevDis = state.month <= today.slice(0, 7); const nextDis = state.month >= maxMonth;
      const grid = h('div', { class: 'cal__grid', role: 'grid' }, ...['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'].map((d) => h('div', { class: 'cal__dow' }, d)));
      for (let i = 0; i < first; i++) grid.append(h('div', { class: 'cal__day is-empty' }));
      if (state.loading && !state.days.length) { root.replaceChildren(h('div', { class: 'spinner' })); return; }
      state.days.forEach((d) => {
        const clickable = d.status === 'available' || (!pick && d.status === 'busy');
        const label = `${fmtDate(d.date)}: ${d.status === 'available' ? 'con horarios disponibles' : d.status === 'busy' ? 'ocupado' : 'no disponible'}`;
        grid.append(h('button', {
          type: 'button', class: `cal__day is-${d.status}${d.date === today ? ' is-today' : ''}${d.date === state.selected ? ' is-selected' : ''}`,
          'aria-label': label, disabled: !clickable, 'aria-pressed': d.date === state.selected ? 'true' : null,
          onclick: () => { state.selected = d.date; render(); onSelect?.(d.date, d); },
        }, String(Number(d.date.slice(8))), h('i')));
      });
      root.replaceChildren(
        h('div', { class: 'cal__head' },
          h('button', { class: 'cal__navbtn', type: 'button', 'aria-label': 'Mes anterior', disabled: prevDis, onclick: () => { state.month = addMonths(state.month, -1); load(); } }, '‹'),
          h('h3', { class: 'cal__title' }, title),
          h('button', { class: 'cal__navbtn', type: 'button', 'aria-label': 'Mes siguiente', disabled: nextDis, onclick: () => { state.month = addMonths(state.month, 1); load(); } }, '›')),
        grid,
        h('div', { class: 'legend' }, h('span', null, h('i', { class: 'dot-ok' }), 'Disponible'), h('span', null, h('i', { class: 'dot-busy' }), 'Ocupado'), h('span', null, h('i', { class: 'dot-na' }), 'No disponible')));
    }
    load();
    return {
      state, reload: load, onLoad: (cb) => { api_cb = cb; },
      goTo: (date) => { state.selected = date; if (date.slice(0, 7) !== state.month) { state.month = date.slice(0, 7); load(); } else render(); },
    };
  }

  // Calendario público
  const SLOT_LABEL = { available: 'Disponible', busy: 'Ocupado', unavailable: 'No disponible' };
  async function showPublicDay(date) {
    const box = $('#publicDay');
    box.replaceChildren(h('div', { class: 'spinner' }));
    try {
      const r = await api('/availability/day?date=' + date);
      const head = h('h3', { class: 'subhead', style: 'text-transform:none;letter-spacing:.04em;font-size:1rem' }, fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' }));
      if (!r.slots.length) { box.replaceChildren(head, h('p', { class: 'muted' }, 'Este día no está disponible para citas.')); return; }
      box.replaceChildren(head, h('div', { class: 'slots' }, ...r.slots.map((s) => h(s.status === 'available' ? 'button' : 'div', {
        class: 'slot slot--' + s.status, type: s.status === 'available' ? 'button' : null,
        onclick: s.status === 'available' ? () => startBooking({ prefill: { date, time: s.time } }) : null,
        'aria-label': s.status === 'available' ? `Reservar ${fmtTime(s.time)}` : null,
      }, fmtTime(s.time), h('small', null, SLOT_LABEL[s.status])))),
      r.slots.some((s) => s.status === 'available') && h('p', { class: 'small muted', style: 'margin-top:12px' }, 'Toca un horario disponible para reservarlo.'));
    } catch (e) { box.replaceChildren(h('p', { class: 'notice notice--err' }, e.message)); }
  }
  let publicCal;
  function initPublicCalendar() {
    publicCal = Calendar($('#publicCal'), { onSelect: (d) => showPublicDay(d) });
    publicCal.onLoad((st) => {
      const list = $('#nextAvail');
      if (!DATA.booking.scheduleConfigured) {
        list.replaceChildren(h('li', { class: 'notice' }, 'Silmarys está actualizando su agenda. Escríbele por WhatsApp o Instagram para coordinar tu cita.'));
        return;
      }
      list.replaceChildren(...(st.next.length ? st.next.map((n) => h('li', null, h('button', { type: 'button', onclick: () => { publicCal.goTo(n.date); showPublicDay(n.date); } },
        h('span', null, fmtDate(n.date)), h('small', null, `${n.count} horario${n.count > 1 ? 's' : ''}`)))) : [h('li', { class: 'muted' }, 'No hay horarios libres en las próximas semanas.')]));
    });
  }

  // ---------- Reservas guardadas en este dispositivo ----------
  const MY = 'sf_bookings';
  const myBookings = () => { try { return JSON.parse(localStorage.getItem(MY) || '[]'); } catch { return []; } };
  function saveBooking(b) { try { const l = myBookings().filter((x) => x.code !== b.code); l.unshift(b); localStorage.setItem(MY, JSON.stringify(l.slice(0, 10))); } catch {} renderMyLink(); }
  const manageUrl = (b) => `/reserva/${b.code}?t=${encodeURIComponent(b.token)}`;
  function renderMyLink() {
    const l = myBookings(); const a = $('#myBookings');
    a.hidden = !l.length;
    a.onclick = (e) => {
      e.preventDefault();
      if (l.length === 1) { location.href = manageUrl(l[0]); return; }
      openModal(h('h3', null, 'Mis reservas'), h('div', { class: 'next-list' }, ...l.map((b) => h('a', { class: 'btn btn--ghost btn--block', href: manageUrl(b), style: 'margin-top:8px' }, `${b.code}${b.date ? ' · ' + fmtDate(b.date, { day: 'numeric', month: 'short' }) : ''}`))));
    };
  }

  // ---------- Asistente de reserva ----------
  const W = { step: 'service', serviceId: null, promoId: null, flashId: null, date: null, time: null, hold: null, form: {}, files: [], prefill: null, result: null, accept: false, msg: null };
  let holdTick = null; let wizardCal = null;
  const svc = () => DATA.services.find((s) => s.id === W.serviceId);
  const stepsFor = () => (svc()?.requires_review ? ['service', 'details', 'review', 'done'] : ['service', 'date', 'time', 'details', 'review', 'done']);
  const STEP_LABEL = { service: 'Servicio', date: 'Fecha', time: 'Hora', details: 'Tus datos', review: 'Resumen', done: 'Pago' };
  const activePromos = () => DATA.promotions.active.filter((p) => p.bookable);
  const availFlash = () => DATA.flash.filter((f) => f.status === 'available');

  function startBooking({ service, promoId, flashId, prefill } = {}) {
    releaseHold();
    if (W.step === 'done') resetWizard();
    if (service) { const s = DATA.services.find((x) => x.slug === service); if (s) W.serviceId = s.id; }
    if (promoId) W.promoId = promoId;
    if (flashId) W.flashId = flashId;
    if (prefill) W.prefill = prefill;
    W.step = 'service';
    if (W.serviceId && canLeaveService()) goNext();
    else renderWizard();
    $('#reservar').scrollIntoView({ behavior: 'smooth' });
  }
  function resetWizard() { Object.assign(W, { step: 'service', serviceId: null, promoId: null, flashId: null, date: null, time: null, hold: null, form: {}, files: [], prefill: null, result: null, accept: false, msg: null }); }

  function canLeaveService() {
    const s = svc(); if (!s) return false;
    if (s.slug === 'promocional') return !!activePromos().find((p) => p.id === W.promoId);
    if (s.slug === 'flash') return !!availFlash().find((f) => f.id === W.flashId);
    return true;
  }
  function goTo(step) { W.step = step; W.msg = null; renderWizard(); const top = $('#wizard').getBoundingClientRect().top; if (top < 0 || top > window.innerHeight * 0.5) $('#wizard').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  function goNext() { const st = stepsFor(); goTo(st[st.indexOf(W.step) + 1]); }
  function goBack() { const st = stepsFor(); goTo(st[Math.max(0, st.indexOf(W.step) - 1)]); }

  function stepper() {
    const st = stepsFor(); const cur = st.indexOf(W.step);
    return h('ol', { class: 'steps', 'aria-label': 'Pasos de la reserva' }, ...st.map((s, i) => h('li', { class: i < cur ? 'is-done' : i === cur ? 'is-current' : '', 'aria-current': i === cur ? 'step' : null },
      s === 'done' && svc()?.requires_review ? 'Enviado' : STEP_LABEL[s])));
  }
  function navButtons({ next, nextLabel = 'Continuar', nextDisabled = false, back = true } = {}) {
    return h('div', { class: 'wnav' },
      back ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { if (W.step === 'time' || W.step === 'date') releaseHold(); goBack(); } }, '← Atrás') : h('span'),
      next && h('button', { class: 'btn btn--rose', type: 'button', disabled: nextDisabled, onclick: next }, nextLabel));
  }
  function holdBar() {
    if (!W.hold) return null;
    const bar = h('div', { class: 'holdbar', id: 'holdbar' }, '⏳ Tu horario está apartado por ', h('b', { id: 'holdLeft' }, ''), ' mientras completas la reserva.');
    return bar;
  }
  function updateHoldBar() {
    const el = $('#holdLeft'); if (!el || !W.hold) return;
    const ms = W.hold.expires_at - Date.now();
    const m = Math.max(0, Math.floor(ms / 60000)); const s = Math.max(0, Math.floor((ms % 60000) / 1000));
    el.textContent = `${m}:${String(s).padStart(2, '0')}`;
    $('#holdbar')?.classList.toggle('is-low', ms < 120000);
  }
  function startHoldTimer() {
    clearInterval(holdTick);
    holdTick = setInterval(() => {
      if (!W.hold) { clearInterval(holdTick); return; }
      if (Date.now() >= W.hold.expires_at) {
        clearInterval(holdTick); W.hold = null; W.time = null;
        if (['details', 'review'].includes(W.step)) { W.step = 'time'; W.msg = 'Se acabó el tiempo de apartado. Elige tu horario de nuevo.'; renderWizard(); }
        return;
      }
      updateHoldBar();
    }, 1000);
  }
  function releaseHold() {
    if (W.hold) { const t = W.hold.token; fetch('/api/public/holds/' + encodeURIComponent(t), { method: 'DELETE', keepalive: true }).catch(() => {}); }
    W.hold = null; W.time = null; clearInterval(holdTick);
  }
  window.addEventListener('pagehide', () => { if (W.hold && W.step !== 'done') navigator.sendBeacon?.('/api/public/holds/' + encodeURIComponent(W.hold.token) + '/release'); });

  function renderWizard() {
    const box = $('#wizard');
    const body = ({ service: stepService, date: stepDate, time: stepTime, details: stepDetails, review: stepReview, done: stepDone })[W.step]();
    box.replaceChildren(stepper(), W.msg ? h('p', { class: 'notice notice--warn', style: 'margin-bottom:18px' }, W.msg) : '', body);
    updateHoldBar();
  }

  function stepService() {
    const opts = DATA.services.map((s) => {
      let disabled = false; let note = '';
      if (s.slug === 'promocional' && !activePromos().length) { disabled = true; note = 'No hay promociones activas ahora'; }
      if (s.slug === 'flash' && !availFlash().length) { disabled = true; note = 'Pronto habrá diseños disponibles'; }
      const dep = s.requires_review ? 'Requiere revisión previa' : s.deposit_amount > 0 ? `Depósito: ${money(s.deposit_amount)}` : '';
      return h('button', {
        class: 'option' + (disabled ? ' is-disabled' : ''), type: 'button', role: 'radio', 'aria-checked': String(W.serviceId === s.id), 'aria-disabled': disabled ? 'true' : null,
        onclick: () => { if (disabled) return; if (W.serviceId !== s.id) { releaseHold(); W.date = null; } W.serviceId = s.id; renderWizard(); },
      }, h('strong', null, s.name), h('span', null, s.description), (note || dep) && h('em', null, note || dep));
    });
    const s = svc();
    let sub = null;
    if (s?.slug === 'promocional') {
      sub = h('div', { class: 'subchoice' }, h('p', { class: 'subhead' }, 'Elige la promoción'), h('div', { class: 'options' }, ...activePromos().map((p) => h('button', {
        class: 'option', type: 'button', role: 'radio', 'aria-checked': String(W.promoId === p.id), onclick: () => { W.promoId = p.id; renderWizard(); },
      }, h('strong', null, p.title), h('span', null, [p.price_promo != null ? money(p.price_promo) : '', validityText(p)].filter(Boolean).join(' · '))))));
    } else if (s?.slug === 'flash') {
      sub = h('div', { class: 'subchoice' }, h('p', { class: 'subhead' }, 'Elige el diseño'), h('div', { class: 'options' }, ...availFlash().map((f) => h('button', {
        class: 'option', type: 'button', role: 'radio', 'aria-checked': String(W.flashId === f.id), onclick: () => { W.flashId = f.id; renderWizard(); },
      }, h('strong', null, f.name), h('span', null, [money(f.promo_price ?? f.price), f.size].filter(Boolean).join(' · '))))));
    }
    return h('div', { class: 'wstep' }, h('h3', null, '¿Qué te gustaría hacer?'), h('p', { class: 'muted' }, 'Elige el tipo de servicio.'),
      h('div', { class: 'options', role: 'radiogroup' }, ...opts), sub, navButtons({ back: false, next: goNext, nextDisabled: !canLeaveService() }));
  }

  function stepDate() {
    const calBox = h('div');
    const wrap = h('div', { class: 'wstep' }, h('h3', null, 'Elige la fecha'),
      h('p', { class: 'muted' }, `Los días marcados en verde tienen horarios libres. Duración estimada: ${svc().duration_minutes} min.`),
      !DATA.booking.scheduleConfigured && h('p', { class: 'notice notice--warn' }, 'Silmarys está actualizando su agenda en este momento. Puedes escribirle por WhatsApp o Instagram para coordinar tu cita.'),
      calBox, navButtons({ next: W.date ? goNext : null }));
    wizardCal = Calendar(calBox, { pick: true, selected: W.date || W.prefill?.date || null, onSelect: (d) => { if (W.date !== d) releaseHold(); W.date = d; goTo('time'); } });
    if (W.prefill?.date && !W.date) {
      const d = W.prefill.date;
      wizardCal.onLoad((st) => { const day = st.days.find((x) => x.date === d); if (day && day.status === 'available' && W.step === 'date') { W.date = d; goTo('time'); } });
    }
    return wrap;
  }

  function stepTime() {
    const list = h('div', { class: 'times' }, h('div', { class: 'spinner' }));
    const wrap = h('div', { class: 'wstep' }, h('h3', null, 'Elige la hora'), h('p', { class: 'muted' }, fmtDate(W.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })), list,
      navButtons({ next: W.hold ? goNext : null }));
    api(`/availability/day?date=${W.date}&service=${W.serviceId}${W.hold ? '&hold=' + encodeURIComponent(W.hold.token) : ''}`).then((r) => {
      const starts = r.starts || [];
      if (!starts.length) { list.replaceChildren(h('p', { class: 'notice', style: 'grid-column:1/-1' }, 'No quedan horarios para este día con la duración de este servicio. Elige otra fecha.')); return; }
      list.replaceChildren(...starts.map((t) => h('button', { class: 'time', type: 'button', 'aria-pressed': String(W.time === t), onclick: () => pickTime(t) }, fmtTime(t))));
      const pre = W.prefill; W.prefill = null;
      if (pre && pre.date === W.date && pre.time && !W.hold) { if (starts.includes(pre.time)) pickTime(pre.time); else W.msg = null; }
    }).catch((e) => list.replaceChildren(h('p', { class: 'notice notice--err' }, e.message)));
    return wrap;
  }
  async function pickTime(t) {
    try {
      $$('.time').forEach((b) => { b.disabled = true; });
      const r = await api('/holds', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date: W.date, start_time: t, service_id: W.serviceId, previous: W.hold?.token }) });
      W.hold = { token: r.token, expires_at: r.expires_at }; W.time = t; startHoldTimer();
      goTo('details');
    } catch (e) { toast(e.message, true); W.hold = null; W.time = null; renderWizard(); }
  }

  const TATTOO_TYPES = ['Fine line', 'Minimalista', 'Realismo', 'Black and grey', 'Lettering', 'Floral', 'Tinta roja / color', 'Retrato', 'Otro'];
  const SIZES = ['Mini (hasta 5 cm / 2 in)', 'Pequeño (5–10 cm / 2–4 in)', 'Mediano (10–15 cm / 4–6 in)', 'Grande (15–25 cm / 6–10 in)', 'Extra grande / varias sesiones', 'No estoy segura/o'];
  function field(name, label, input, { full = false, req = false, hint = '' } = {}) {
    input.id = 'f_' + name; input.name = name;
    if (W.form[name] != null) input.value = W.form[name];
    input.addEventListener('input', () => { W.form[name] = input.value; input.classList.remove('is-invalid'); });
    return h('div', { class: 'field' + (full ? ' field--full' : '') }, h('label', { for: 'f_' + name }, label, req && h('span', { class: 'req' }, ' *')), input, hint && h('span', { class: 'hint' }, hint));
  }
  function stepDetails() {
    const s = svc();
    const sel = (opts) => h('select', { class: 'input' }, h('option', { value: '' }, 'Selecciona…'), ...opts.map((o) => h('option', { value: o }, o)));
    const thumbs = h('div', { class: 'thumbs' });
    const drawThumbs = () => thumbs.replaceChildren(...W.files.map((f, i) => h('figure', null, h('img', { src: URL.createObjectURL(f), alt: '' }),
      h('button', { type: 'button', 'aria-label': 'Quitar foto', onclick: () => { W.files.splice(i, 1); drawThumbs(); } }, '×'))));
    const fileInput = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/heic', multiple: true, 'aria-label': 'Subir fotos de referencia' });
    fileInput.addEventListener('change', () => {
      for (const f of fileInput.files) {
        if (W.files.length >= 5) { toast('Máximo 5 fotos de referencia.', true); break; }
        if (f.size > 10 * 1024 * 1024) { toast(`"${f.name}" pesa más de 10 MB.`, true); continue; }
        W.files.push(f);
      }
      fileInput.value = ''; drawThumbs();
    });
    drawThumbs();
    const form = h('form', { class: 'form', novalidate: true, onsubmit: (e) => { e.preventDefault(); submitDetails(); } },
      field('client_name', 'Nombre y apellido', h('input', { class: 'input', autocomplete: 'name', required: true, maxlength: 120 }), { req: true }),
      field('phone', 'Teléfono (WhatsApp)', h('input', { class: 'input', type: 'tel', autocomplete: 'tel', inputmode: 'tel', required: true, maxlength: 30 }), { req: true }),
      field('email', 'Correo electrónico', h('input', { class: 'input', type: 'email', autocomplete: 'email', required: true, maxlength: 160 }), { req: true, full: true, hint: 'Aquí recibirás la confirmación y los recordatorios. Guárdalo bien: con este correo (o con tu teléfono) entras al chat 💬 de la página para ver y responder los mensajes de Silmarys desde cualquier celular o computadora.' }),
      field('tattoo_type', 'Estilo de tatuaje', sel(TATTOO_TYPES)),
      field('size', 'Tamaño aproximado', sel(SIZES)),
      field('body_part', 'Parte del cuerpo', h('input', { class: 'input', maxlength: 80, list: 'bodyParts', placeholder: 'Ej. antebrazo, espalda, muñeca' })),
      field('budget', 'Presupuesto aproximado', h('input', { class: 'input', maxlength: 60, inputmode: 'decimal', placeholder: 'Ej. $150' })),
      s.requires_review && field('preferred_date', 'Fecha preferida (opcional)', h('input', { class: 'input', type: 'date', min: DATA.today }), { hint: 'La fecha final se confirma con la propuesta.' }),
      s.requires_review && field('preferred_time', 'Horario preferido (opcional)', sel(['Mañana', 'Mediodía', 'Tarde', 'Noche', 'Cualquier horario'])),
      field('description', 'Describe tu idea', h('textarea', { class: 'input', maxlength: 3000, placeholder: 'Cuéntame qué quieres tatuarte, estilo, detalles, colores…' }), { full: true, req: !!s.requires_review }),
      h('div', { class: 'field field--full' }, h('label', null, 'Fotos de referencia (opcional, hasta 5)'),
        h('div', { class: 'dropzone' }, fileInput, h('span', null, '📎 Toca para subir fotos o arrástralas aquí'), h('br'), h('span', { class: 'hint' }, 'JPG, PNG, WEBP o HEIC · máx. 10 MB c/u')), thumbs),
      h('div', { class: 'hp', 'aria-hidden': 'true' }, h('label', null, 'Sitio web', h('input', { name: 'website', tabindex: '-1', autocomplete: 'off', id: 'f_website' }))),
      h('datalist', { id: 'bodyParts' }, ...['Antebrazo', 'Brazo', 'Muñeca', 'Mano', 'Dedos', 'Hombro', 'Espalda', 'Columna', 'Clavícula', 'Costillas', 'Pierna', 'Tobillo', 'Cuello', 'Detrás de la oreja'].map((v) => h('option', { value: v }))),
      h('button', { type: 'submit', hidden: true }));
    return h('div', { class: 'wstep' }, holdBar(), h('h3', null, 'Tus datos'), h('p', { class: 'muted' }, 'Solo Silmarys verá esta información.'), form,
      navButtons({ next: submitDetails, nextLabel: 'Revisar solicitud' }));
  }
  function submitDetails() {
    const s = svc();
    const need = [['client_name', 'tu nombre completo'], ['phone', 'tu teléfono'], ['email', 'tu correo']];
    if (s.requires_review) need.push(['description', 'la descripción de tu idea']);
    for (const [k, label] of need) {
      const v = String(W.form[k] || '').trim();
      if (!v) { const el = $('#f_' + k); el?.classList.add('is-invalid'); el?.focus(); toast('Completa ' + label + '.', true); return; }
    }
    if (String(W.form.client_name).trim().split(/\s+/).length < 2) { $('#f_client_name')?.classList.add('is-invalid'); toast('Escribe tu nombre y apellido.', true); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(W.form.email).trim())) { $('#f_email').classList.add('is-invalid'); toast('Revisa tu correo electrónico.', true); return; }
    if (String(W.form.phone).replace(/\D/g, '').length < 7) { $('#f_phone').classList.add('is-invalid'); toast('Revisa tu número de teléfono.', true); return; }
    W.form.website = $('#f_website')?.value || '';
    goNext();
  }

  // Explicación de cómo entrar al chat con el correo o teléfono de la reserva (resumen y pantalla de pago)
  function chatHelp(email, phone) {
    return h('div', { class: 'notice', style: 'margin:18px 0;text-align:left' },
      h('strong', null, '💬 Mensajes con Silmarys'), h('br'),
      'Silmarys te responderá en el chat de esta página (botón redondo abajo a la derecha). Para entrar desde otro celular o computadora solo escribe ',
      email ? ['tu correo ', h('strong', null, String(email).trim())] : 'tu correo',
      phone ? [' o tu teléfono ', h('strong', null, String(phone).trim())] : ' o tu teléfono',
      '. No necesitas ningún código.');
  }

  function depositText(s) {
    if (s.requires_review) return 'Silmarys te indicará el depósito al aprobar tu diseño';
    if (s.deposit_amount == null) return 'Por confirmar — Silmarys te indicará el monto';
    if (Number(s.deposit_amount) === 0) return 'No requiere depósito';
    return money(s.deposit_amount);
  }
  function stepReview() {
    const s = svc();
    const promo = W.promoId && s.slug === 'promocional' ? DATA.promotions.active.find((p) => p.id === W.promoId) : null;
    const flash = W.flashId && s.slug === 'flash' ? DATA.flash.find((f) => f.id === W.flashId) : null;
    const row = (k, v, cls) => v ? h('div', null, h('dt', null, k), h('dd', { class: cls || null }, v)) : null;
    const accept = h('input', { type: 'checkbox', checked: W.accept, onchange: (e) => { W.accept = e.target.checked; sendBtn.disabled = !W.accept; } });
    const sendBtn = h('button', { class: 'btn btn--rose', type: 'button', disabled: !W.accept, onclick: submitBooking }, s.requires_review ? 'Enviar solicitud' : 'Enviar reserva');
    return h('div', { class: 'wstep' }, holdBar(), h('h3', null, 'Revisa tu solicitud'),
      h('dl', { class: 'summary' },
        row('Servicio', s.name),
        row('Promoción', promo && `${promo.title}${promo.price_promo != null ? ' — ' + money(promo.price_promo) : ''}`),
        row('Diseño flash', flash && `${flash.name}${flash.price != null || flash.promo_price != null ? ' — ' + money(flash.promo_price ?? flash.price) : ''}`),
        row('Fecha', W.date ? fmtDate(W.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : 'Silmarys te propondrá la fecha'),
        row('Hora', W.time && fmtTime(W.time)),
        row('Depósito requerido', depositText(s), 'hl'),
        row('Nombre', W.form.client_name), row('Teléfono', W.form.phone), row('Correo', W.form.email),
        row('Tatuaje', [W.form.tattoo_type, W.form.size, W.form.body_part].filter(Boolean).join(' · ')),
        row('Fecha preferida', W.form.preferred_date && fmtDate(W.form.preferred_date, { weekday: 'long', day: 'numeric', month: 'long' }) + (W.form.preferred_time ? ' · ' + W.form.preferred_time : '')),
        row('Idea', W.form.description), row('Presupuesto', W.form.budget),
        row('Referencias', W.files.length ? `${W.files.length} foto${W.files.length > 1 ? 's' : ''}` : '')),
      chatHelp(W.form.email, W.form.phone),
      h('div', { class: 'paywarn paywarn--compact' }, h('p', { class: 'paywarn__label' }, 'Importante'),
        h('p', { class: 'paywarn__title' }, 'TODOS LOS PAGOS DEBEN SER VERIFICADOS'),
        h('p', { class: 'paywarn__text' }, 'Envía tu depósito únicamente a nombre de ', h('strong', { class: 'paywarn__name' }, DATA.booking.beneficiaryName),
          '. Tu cita queda pendiente hasta que Silmarys confirme que recibió el dinero.')),
      h('p', { style: 'margin:22px 0 0' }, h('label', { class: 'check' }, accept, h('span', null, 'He leído y acepto las ',
        h('button', { class: 'linkbtn', type: 'button', onclick: () => openModal(h('h3', null, 'Políticas de reserva'), h('div', { class: 'accordion' }, ...policyNodes())) }, 'políticas de reserva'),
        ', incluidas las condiciones del depósito, cancelación y requisitos de edad e identificación.'))),
      h('div', { class: 'wnav' }, h('button', { class: 'btn btn--ghost', type: 'button', onclick: goBack }, '← Editar datos'), sendBtn));
  }
  async function submitBooking(e) {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Enviando…';
    const fd = new FormData();
    const s = svc();
    fd.append('service_id', s.id);
    if (s.slug === 'promocional' && W.promoId) fd.append('promotion_id', W.promoId);
    if (s.slug === 'flash' && W.flashId) fd.append('flash_id', W.flashId);
    if (!s.requires_review) { fd.append('date', W.date); fd.append('start_time', W.time); fd.append('hold_token', W.hold?.token || ''); }
    for (const k of ['client_name', 'phone', 'email', 'tattoo_type', 'size', 'body_part', 'description', 'budget', 'website']) fd.append(k, W.form[k] || '');
    if (s.requires_review) { fd.append('preferred_date', W.form.preferred_date || ''); fd.append('preferred_time', W.form.preferred_time || ''); }
    fd.append('accept_policies', W.accept ? '1' : '0');
    W.files.forEach((f) => fd.append('references', f, f.name));
    try {
      const r = await api('/bookings', { method: 'POST', body: fd });
      clearInterval(holdTick); W.hold = null;
      W.result = r; saveBooking({ code: r.code, token: r.token, date: r.booking.date });
      goTo('done');
      refreshData();
    } catch (err) {
      btn.disabled = false; btn.textContent = 'Enviar reserva';
      if (err.status === 409) { W.hold = null; W.time = null; clearInterval(holdTick); W.step = 'time'; W.msg = err.message; renderWizard(); }
      else toast(err.message, true);
    }
  }

  function proofForm(b, token, onDone) {
    const input = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/heic,application/pdf', 'aria-label': 'Comprobante de pago' });
    const method = h('select', { class: 'input' }, ...(DATA.paymentMethods.length ? DATA.paymentMethods.map((m) => h('option', { value: m.name }, m.name)) : [h('option', { value: '' }, 'Método de pago')]));
    const note = h('input', { class: 'input', maxlength: 300, placeholder: 'Nota opcional (ej. nombre de quien envió el pago)' });
    const label = h('span', null, '📎 Toca para adjuntar la captura o comprobante');
    input.addEventListener('change', () => { label.textContent = input.files[0] ? '✓ ' + input.files[0].name : '📎 Toca para adjuntar la captura o comprobante'; });
    const btn = h('button', { class: 'btn btn--rose btn--block', type: 'submit' }, 'Enviar comprobante');
    return h('form', { class: 'form', style: 'margin-top:16px;text-align:left', onsubmit: async (e) => {
      e.preventDefault();
      if (!input.files[0]) { toast('Adjunta tu comprobante.', true); return; }
      if (input.files[0].size > 10 * 1024 * 1024) { toast('El archivo pesa más de 10 MB.', true); return; }
      const fd = new FormData(); fd.append('proof', input.files[0]); fd.append('method', method.value); fd.append('note', note.value);
      btn.disabled = true; btn.textContent = 'Subiendo…';
      try {
        const r = await api(`/bookings/${b.code}/proof`, { method: 'POST', body: fd, headers: { 'X-Booking-Token': token } });
        toast('Comprobante recibido. Silmarys lo verificará pronto.'); onDone(r);
      } catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = 'Enviar comprobante'; }
    } },
      h('div', { class: 'field field--full' }, h('label', null, 'Comprobante de pago'), h('div', { class: 'dropzone' }, input, label)),
      h('div', { class: 'field' }, h('label', null, 'Método'), method),
      h('div', { class: 'field' }, h('label', null, 'Nota'), note),
      h('div', { class: 'field field--full' }, btn));
  }

  function stepDone() {
    const { code, token } = W.result; const b = W.result.booking;
    const link = location.origin + manageUrl({ code, token });
    const copy = h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(link); toast('Enlace copiado.'); } catch { toast('Copia el enlace manualmente.', true); } } }, 'Copiar');
    let next;
    if (!b.date) next = [h('p', null, 'Silmarys revisará tu idea y te enviará el diseño, el presupuesto y una fecha. Te avisaremos por correo y en tu enlace privado podrás aprobarlos, enviarle mensajes y pagar el depósito.')];
    else if (b.payment_status === 'not_required') next = [h('p', null, 'Silmarys revisará tu solicitud y confirmará tu cita. Tu horario queda apartado mientras tanto.')];
    else if (b.deposit_amount == null) next = [h('p', null, 'Tu horario queda apartado. Silmarys revisará tu solicitud y te indicará el monto del depósito para confirmarla.')];
    else if (b.payment_status === 'proof_received') next = [h('p', { class: 'notice' }, 'Comprobante recibido. Tu cita queda pendiente hasta que Silmarys verifique que el dinero llegó a su cuenta.')];
    else next = [
      h('p', null, 'Para confirmar tu cita envía el depósito de ', h('strong', { class: 'grad-text', style: 'font-size:1.2em' }, money(b.deposit_amount)), ' y sube tu comprobante aquí mismo.'),
      h('div', { class: 'paywarn paywarn--compact', style: 'margin-top:16px' }, h('p', { class: 'paywarn__label' }, 'Importante'),
        h('p', { class: 'paywarn__title' }, 'TODOS LOS PAGOS DEBEN SER VERIFICADOS'),
        h('p', { class: 'paywarn__text' }, 'Beneficiario exacto: ', h('strong', { class: 'paywarn__name' }, DATA.booking.beneficiaryName), '. No se acepta un pago enviado a otro nombre. Subir la captura no confirma la cita: Silmarys verificará el pago manualmente.'),
        DATA.booking.depositInstructions && h('p', { class: 'paywarn__text', style: 'margin-top:10px' }, DATA.booking.depositInstructions),
        h('div', { class: 'paymethods' }, ...payMethodsNodes())),
      proofForm({ code }, token, (r) => { W.result.booking = r; renderWizard(); }),
    ];
    return h('div', { class: 'wstep done' },
      h('div', { class: 'done__icon' }, svgIcon('<path d="M5 12.5l4.5 4.5L19 7.5"/>')),
      h('h3', null, b.date ? '¡Solicitud enviada!' : '¡Idea recibida!'),
      h('p', { class: 'muted', style: 'margin:0' }, 'Tu código de reserva'),
      h('div', { class: 'code' }, code), h('br'),
      h('span', { class: 'status-pill st-' + b.status }, statusLabel[b.status]), ' ',
      b.date && h('span', { class: 'status-pill', style: 'color:var(--muted)' }, payLabel[b.payment_status]),
      b.date && h('p', { style: 'margin-top:16px' }, fmtDate(b.date, { weekday: 'long', day: 'numeric', month: 'long' }), ' · ', fmtTime(b.start_time)),
      h('div', { style: 'text-align:left;max-width:640px;margin:20px auto 0' }, ...next, chatHelp(W.form.email, W.form.phone)),
      h('p', { class: 'small muted', style: 'margin-top:26px' }, 'Guarda este enlace privado para ver el estado de tu reserva, subir comprobantes o cancelar:'),
      h('div', { class: 'linkbox' }, h('input', { class: 'input', readonly: true, value: link, onfocus: (e) => e.target.select() }), copy),
      h('div', { class: 'wnav', style: 'justify-content:center' },
        h('a', { class: 'btn btn--ghost', href: manageUrl({ code, token }) }, 'Ver mi reserva'),
        h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { resetWizard(); renderWizard(); } }, 'Hacer otra reserva')));
  }

  // Botones "Reservar" en toda la página
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-book]');
    if (!a) return;
    e.preventDefault(); setMenu(false);
    const slug = a.getAttribute('data-book');
    startBooking(slug ? { service: slug } : {});
  });

  // ---------- Datos y arranque ----------
  // ---------- Widget flotante de mensajes con la artista ----------
  // Identifica al cliente por las reservas guardadas en este dispositivo (código + token secreto, que se guardan
  // al reservar o al abrir su enlace). En un dispositivo nuevo se recupera con código de reserva + correo o teléfono.
  // Consulta al servidor cada 10 s (solo con la pestaña visible) para mostrar al instante las respuestas del panel.
  function initMessenger() {
    const artist = () => DATA.site.brandName || 'el estudio';
    const fmtTs = (ms) => new Date(ms).toLocaleString('es-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    const icon = svgIcon('<path d="M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm3 6a1.3 1.3 0 1 0 0 2.6A1.3 1.3 0 0 0 7 9Zm5 0a1.3 1.3 0 1 0 0 2.6A1.3 1.3 0 0 0 12 9Zm5 0a1.3 1.3 0 1 0 0 2.6A1.3 1.3 0 0 0 17 9Z"/>');
    const badge = h('span', { class: 'msgfab__badge', hidden: true });
    const fab = h('button', { class: 'msgfab', type: 'button', 'aria-label': 'Mensajes de mi reserva', 'aria-expanded': 'false' }, icon, badge);
    const panel = h('section', { class: 'msgpanel', hidden: true, role: 'dialog', 'aria-label': 'Mensajes de mi reserva' });
    document.body.append(fab, panel);

    const S = {}; // código → { first_name, status, date, messages, unread, can_message }
    let current = null; let lastUnread = 0; let timer = null; let shown = '';
    // Firma de lo que se ve en el panel: solo se redibuja si cambió (no interrumpe al cliente mientras escribe)
    const signature = () => current + '|' + Object.entries(S).map(([c, x]) => `${c}:${x.messages.length ? x.messages[x.messages.length - 1].id : 0}:${x.unread}`).join(',');
    const tokenOf = (code) => (myBookings().find((b) => b.code === code) || {}).token;
    const call = (code, path, opts = {}) => api(`/bookings/${encodeURIComponent(code)}${path}`, {
      ...opts, headers: { 'X-Booking-Token': tokenOf(code), ...(opts.json ? { 'Content-Type': 'application/json' } : {}) },
      body: opts.json ? JSON.stringify(opts.json) : undefined,
    });
    const isOpen = () => !panel.hidden;

    async function refresh() {
      const list = myBookings().slice(0, 5);
      await Promise.all(list.map(async (b) => {
        try { S[b.code] = await call(b.code, '/messages'); } catch (e) { if (e.status === 404) delete S[b.code]; }
      }));
      if (!current || !S[current]) current = list.map((b) => b.code).find((c) => S[c]?.unread) || list.map((b) => b.code).find((c) => S[c]) || null;
      if (isOpen() && current && S[current]?.unread) await markRead(current);
      const unread = Object.values(S).reduce((n, x) => n + (x.unread || 0), 0);
      badge.hidden = !unread; badge.textContent = unread > 9 ? '9+' : String(unread);
      fab.classList.toggle('has-unread', !!unread);
      if (unread > lastUnread && !isOpen()) toast(`Tienes un mensaje nuevo de ${artist()}.`);
      lastUnread = unread;
      if (isOpen() && signature() !== shown) renderPanel();
    }
    async function markRead(code) {
      try { S[code] = await call(code, '/messages/read', { method: 'POST', json: {} }); } catch {}
    }
    function startPolling() {
      clearInterval(timer);
      timer = setInterval(() => { if (!document.hidden && myBookings().length) refresh(); }, 10000);
    }

    function lookupForm(intro) {
      const contactIn = h('input', { class: 'input', placeholder: 'Tu correo o teléfono', autocomplete: 'email', maxlength: 120, 'aria-label': 'Correo o teléfono de la reserva' });
      const btn = h('button', { class: 'btn btn--rose btn--block', type: 'submit' }, 'Ver mis mensajes');
      return h('form', { class: 'msgpanel__lookup', onsubmit: async (e) => {
        e.preventDefault();
        if (!contactIn.value.trim()) return toast('Escribe tu correo o tu teléfono.', true);
        btn.disabled = true;
        try {
          const r = await api('/bookings/lookup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contact: contactIn.value }) });
          [...r.bookings].reverse().forEach((b) => saveBooking(b)); // la más reciente queda primero
          current = r.bookings[0].code;
          await refresh(); startPolling(); renderPanel();
          toast(r.bookings.length > 1 ? `Encontramos ${r.bookings.length} reservas con tus datos.` : 'Listo, ya puedes ver tus mensajes.');
        } catch (err) { toast(err.message, true); btn.disabled = false; }
      } },
      h('p', { class: 'muted small', style: 'margin:0' }, intro || `Escribe el correo o el teléfono que pusiste al reservar. Aquí verás los mensajes de ${artist()} sobre tu cita y podrás responderle.`),
      contactIn,
      h('p', { class: 'hint', style: 'margin:0' }, 'Usa exactamente el mismo correo o número de la reserva. No necesitas código.'),
      btn);
    }

    function renderPanel() {
      const head = h('header', { class: 'msgpanel__head' }, h('strong', null, 'Mensajes con ' + artist()),
        h('button', { class: 'msgpanel__close', type: 'button', 'aria-label': 'Cerrar', onclick: close }, '×'));
      const codes = myBookings().map((b) => b.code).filter((c) => S[c]);
      if (!codes.length) { panel.replaceChildren(head, h('div', { class: 'msgpanel__body' }, lookupForm())); return; }
      const d = S[current];
      const picker = codes.length > 1 && h('select', { class: 'input msgpanel__pick', 'aria-label': 'Elegir reserva', onchange: async (e) => { current = e.target.value; await markRead(current); refresh(); } },
        ...codes.map((c) => h('option', { value: c, selected: c === current || null }, `${c}${S[c].date ? ' · ' + fmtDate(S[c].date, { day: 'numeric', month: 'short' }) : ''}${S[c].unread ? ' • nuevo' : ''}`)));
      const list = h('div', { class: 'chat msgpanel__list' }, ...(d.messages.length ? d.messages.map((m) => h('div', { class: 'msg msg--' + m.sender },
        h('p', null, m.body), h('time', null, `${m.sender === 'admin' ? artist() : 'Tú'} · ${fmtTs(m.created_at)}`))) : [h('p', { class: 'muted small' }, `Aún no hay mensajes. Escribe a ${artist()} y te responderá aquí.`)]));
      shown = signature();
      const prev = panel.querySelector('textarea'); const draft = prev ? prev.value : ''; const hadFocus = prev && document.activeElement === prev;
      const ta = h('textarea', { class: 'input', rows: 2, maxlength: 3000, placeholder: 'Escribe tu mensaje…' }); ta.value = draft;
      const send = h('button', { class: 'btn btn--rose btn--sm', type: 'submit' }, 'Enviar');
      const form = d.can_message ? h('form', { class: 'msgpanel__form', onsubmit: async (e) => {
        e.preventDefault(); if (!ta.value.trim()) return;
        send.disabled = true;
        try { await call(current, '/messages', { method: 'POST', json: { body: ta.value } }); ta.value = ''; await refresh(); }
        catch (err) { toast(err.message, true); }
        send.disabled = false;
      } }, ta, send) : h('p', { class: 'muted small' }, 'Esta reserva ya está cerrada; para algo nuevo escríbenos por WhatsApp.');
      const b = myBookings().find((x) => x.code === current);
      panel.replaceChildren(head, h('div', { class: 'msgpanel__body' },
        picker || h('p', { class: 'muted small', style: 'margin:0' }, `Reserva ${current}`), list, form,
        h('div', { class: 'msgpanel__links' }, b && h('a', { href: manageUrl(b) }, 'Ver mi reserva completa'),
          h('button', { type: 'button', class: 'linkbtn', onclick: () => panel.replaceChildren(head, h('div', { class: 'msgpanel__body' }, lookupForm('¿Reservaste con otro correo o teléfono? Escríbelo aquí para ver también esos mensajes.'))) }, 'Usé otro correo o teléfono'))));
      requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; if (hadFocus) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } });
    }

    async function open() {
      panel.hidden = false; fab.setAttribute('aria-expanded', 'true');
      if (myBookings().length) { panel.replaceChildren(h('div', { class: 'msgpanel__body' }, h('p', { class: 'muted small' }, 'Cargando mensajes…'))); shown = ''; await refresh(); } else renderPanel();
    }
    function close() { panel.hidden = true; fab.setAttribute('aria-expanded', 'false'); }
    fab.addEventListener('click', () => (isOpen() ? close() : open()));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && myBookings().length) refresh(); });
    startPolling();
    if (myBookings().length) refresh();
  }

  async function refreshData() {
    try { DATA = await api('/site'); renderPromos(); renderFlash(); observeReveal(); publicCal?.reload(); } catch {}
  }
  function renderAll() {
    renderPromos(); renderPortfolio(); renderAbout(); renderFlash(); renderCustom(); renderPayWarning(); renderInfo(); renderContact(); renderMyLink();
    renderWizard(); initPublicCalendar(); observeReveal();
  }
  renderAll();
  initMessenger();
  requestAnimationFrame(() => $$('.hero .reveal').forEach((el) => el.classList.add('is-in')));

  // URL limpia (/portafolio, /reservar…) o ancla → desplazarse a la sección
  const target = document.body.dataset.section || location.hash.slice(1);
  if (target) { const el = document.getElementById(target); if (el) setTimeout(() => el.scrollIntoView({ behavior: 'auto' }), 60); }
  // Refrescar promociones cuando la pestaña vuelve a estar visible (las vencidas desaparecen solas)
  document.addEventListener('visibilitychange', () => { if (!document.hidden && W.step !== 'done') refreshData(); });
})();
