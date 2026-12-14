/* Panel administrativo — Silmarys Fontanilla */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return el;
  }
  const money = (n) => (n == null || n === '' ? '—' : '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const fmtDate = (d, o = { weekday: 'short', day: 'numeric', month: 'short' }) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('es-US', o) : 'Sin fecha');
  const fmtTime = (t) => { if (!t) return ''; const [a, b] = t.split(':').map(Number); return `${((a + 11) % 12) + 1}:${String(b).padStart(2, '0')} ${a < 12 ? 'am' : 'pm'}`; };
  const fmtTs = (ms) => new Date(ms).toLocaleString('es-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const DOW = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const ST = {
    pending_review: 'Nueva solicitud', in_review: 'En revisión', design_pending: 'Diseño pendiente de aprobación', quote_sent: 'Presupuesto enviado',
    awaiting_deposit: 'Esperando depósito', confirmed: 'Cita confirmada', completed: 'Cita completada', cancelled: 'Cancelada', rejected: 'Rechazada', no_show: 'No asistió',
  };
  const LIVE = ['pending_review', 'in_review', 'design_pending', 'quote_sent', 'awaiting_deposit', 'confirmed'];
  const PIPE = ['pending_review', 'in_review', 'design_pending', 'quote_sent', 'awaiting_deposit'];
  const DST = { sent: 'Enviado · esperando cliente', approved: 'Aprobado', changes_requested: 'Cambios pedidos', superseded: 'Reemplazado' };
  const isOwner = () => ME && ME.role === 'owner';
  const PAY = { pending: 'Pago pendiente', proof_received: 'Comprobante recibido', in_review: 'En revisión', verified: 'Pago verificado', rejected: 'Pago rechazado', not_required: 'Sin depósito' };
  const NST = { sent: 'Enviado', failed: 'Falló', not_configured: 'Canal no configurado', queued: 'En cola', unread: 'Nueva', read: 'Leída' };
  const pill = (key, label) => h('span', { class: 'pill s-' + key }, label || key);
  const todayStr = () => ME.today || new Date().toISOString().slice(0, 10);

  // ---------- API ----------
  async function api(path, { method = 'GET', body, form } = {}) {
    const opts = { method, credentials: 'same-origin', headers: { 'X-Requested-With': 'fetch' } };
    if (form) opts.body = form;
    else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
    const r = await fetch('/api/admin' + path, opts);
    let data = null; try { data = await r.json(); } catch {}
    if (r.status === 401 && path !== '/login') { ME = null; renderLogin(); throw new Error('Sesión expirada.'); }
    if (!r.ok) throw new Error(data?.error || 'Error de conexión.');
    return data;
  }
  let toastT;
  function toast(msg, err = false) { const t = $('#toast'); t.textContent = msg; t.hidden = false; t.classList.toggle('is-err', err); clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3800); }
  const ok = (m) => toast(m || 'Guardado.');
  const fail = (e) => toast(e.message || String(e), true);
  function openModal(...content) { $('#modalBody').replaceChildren(...content); $('#modal').hidden = false; }
  function closeModal() { $('#modal').hidden = true; }
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
  const confirmBox = (title, text, label = 'Confirmar') => new Promise((resolve) => {
    openModal(h('h2', null, title), text && h('p', { class: 'muted' }, text),
      h('div', { class: 'btns', style: 'justify-content:flex-end;margin-top:18px' },
        h('button', { class: 'btn', onclick: () => { closeModal(); resolve(false); } }, 'Cancelar'),
        h('button', { class: 'btn btn--rose', onclick: () => { closeModal(); resolve(true); } }, label)));
  });

  // ---------- Formularios genéricos ----------
  // field: { name, label, type: text|textarea|number|money|date|time|email|url|check|select|days|image|password, options, hint, full, required }
  function buildForm(fields, values = {}, { onSubmit, submitLabel = 'Guardar', extra } = {}) {
    const form = h('form', { class: 'form', novalidate: true });
    for (const f of fields) {
      const v = values[f.name];
      let input;
      if (f.type === 'textarea') input = h('textarea', { class: 'input', name: f.name, rows: f.rows || 4, maxlength: f.max || null }, v ?? '');
      else if (f.type === 'select') input = h('select', { class: 'input', name: f.name }, ...f.options.map(([val, lab]) => { const o = h('option', { value: String(val) }, lab); if (String(v ?? f.default ?? '') === String(val)) o.selected = true; return o; }));
      else if (f.type === 'check') { input = h('label', { class: 'check' }, h('input', { type: 'checkbox', name: f.name, checked: v == null ? !!f.default : !!Number(v) || v === true }), f.label); }
      else if (f.type === 'days') {
        const sel = (Array.isArray(v) ? v : []).map(Number);
        const opts = f.monthly ? Array.from({ length: 31 }, (_, i) => [i + 1, String(i + 1)]) : DOW.map((d, i) => [i, d.slice(0, 3)]);
        input = h('div', { class: 'days', 'data-days': f.name }, ...opts.map(([val, lab]) => h('label', null, h('input', { type: 'checkbox', value: val, checked: sel.includes(val) }), lab)));
      } else if (f.type === 'image') {
        const prev = h('img', { class: 'preview', src: v || '', alt: '', hidden: !v });
        const inp = h('input', { type: 'file', name: f.name, accept: 'image/jpeg,image/png,image/webp', multiple: !!f.multiple, class: 'input' });
        inp.addEventListener('change', () => { if (inp.files[0]) { prev.src = URL.createObjectURL(inp.files[0]); prev.hidden = false; } });
        input = h('div', { style: 'display:grid;gap:8px' }, prev, inp);
      } else {
        const type = { money: 'number', number: 'number', date: 'date', time: 'time', email: 'email', url: 'url', password: 'password' }[f.type] || 'text';
        input = h('input', { class: 'input', name: f.name, type, value: v ?? '', step: f.type === 'money' ? '0.01' : null, min: f.type === 'money' ? '0' : f.min ?? null, maxlength: f.max || null, placeholder: f.placeholder || null, autocomplete: f.autocomplete || null });
      }
      form.append(h('div', { class: 'field' + (f.full || ['textarea', 'image', 'days'].includes(f.type) ? ' field--full' : '') },
        f.type !== 'check' && h('label', null, f.label, f.required && ' *'), input, f.hint && h('span', { class: 'hint' }, f.hint)));
    }
    if (extra) form.append(extra);
    if (onSubmit) {
      const btn = h('button', { class: 'btn btn--rose', type: 'submit' }, submitLabel);
      form.append(h('div', { class: 'field field--full' }, h('div', { class: 'btns', style: 'justify-content:flex-end' }, btn)));
      form.addEventListener('submit', async (e) => {
        e.preventDefault(); btn.disabled = true;
        try { await onSubmit(readForm(form, fields), form); } catch (err) { fail(err); }
        btn.disabled = false;
      });
    }
    return form;
  }
  function readForm(form, fields) {
    const obj = {}; const fd = new FormData(); let hasFile = false;
    for (const f of fields) {
      if (f.type === 'check') { const c = form.querySelector(`[name="${f.name}"]`); obj[f.name] = c.checked ? '1' : '0'; }
      else if (f.type === 'days') obj[f.name] = $$(`[data-days="${f.name}"] input:checked`, form).map((i) => Number(i.value));
      else if (f.type === 'image') { const inp = form.querySelector(`[name="${f.name}"]`); for (const file of inp.files) { fd.append(f.name, file); hasFile = true; } }
      else obj[f.name] = form.querySelector(`[name="${f.name}"]`).value;
    }
    for (const [k, v] of Object.entries(obj)) fd.append(k, Array.isArray(v) ? JSON.stringify(v) : v);
    return { obj, fd, hasFile };
  }

  // ---------- Estado / enrutado ----------
  let ME = null; let unread = 0;
  const NAV = [
    ['#/', 'Dashboard', 'home'], ['#/solicitudes', 'Solicitudes', 'list'], ['#/calendario', 'Calendario', 'cal'], ['#/disenos', 'Diseños', 'pen'],
    ['#/clientes', 'Clientes', 'users'], ['#/mensajes', 'Mensajes', 'chat'], ['#/pagos', 'Pagos', 'pay'], ['#/correos', 'Promociones por correo', 'mail', 'owner'], ['#/notificaciones', 'Notificaciones', 'bell'],
    ['#/configuracion', 'Configuración', 'gear'],
  ];
  // Subpáginas que se muestran dentro de "Configuración"
  const CONFIG_ROUTES = ['#/configuracion', '#/promociones', '#/portafolio', '#/flash', '#/servicios', '#/contenido', '#/contacto', '#/politicas', '#/seguridad', '#/horario'];
  const navActive = (href, route) => {
    if (href === '#/') return route === '#/';
    if (href === '#/configuracion') return CONFIG_ROUTES.includes(route);
    if (href === '#/solicitudes') return route === '#/solicitudes' || route === '#/citas' || route.startsWith('#/cita/');
    if (href === '#/clientes') return route.startsWith('#/clientes') || route.startsWith('#/cliente/');
    return route.startsWith(href);
  };
  const ICON = {
    mail: '<path d="M3 6h18v12H3z"/><path d="M3 7l9 6 9-6"/>',
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    pay: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 3.1a4 4 0 0 1 0 7.8M22 21a7 7 0 0 0-5-6.7"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  };
  const svg = (p) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.innerHTML = p; return s; };

  function shell(content) {
    const route = location.hash.split('?')[0] || '#/';
    const badgeFor = (href) => ({ '#/notificaciones': unread, '#/mensajes': ME.unreadMsg, '#/solicitudes': ME.newReq, '#/pagos': ME.pendingPay }[href] || null);
    const side = h('nav', { class: 'side', id: 'side' },
      h('div', { class: 'side__brand' }, ME.brand?.logo ? h('img', { class: 'side__logo', src: ME.brand.logo, alt: '' }) : h('span', { class: 'mono' }, ME.brand?.initials || '·'), 'PANEL'),
      ...NAV.filter((n) => n[3] !== 'owner' || isOwner()).map((n) => h('a', { href: n[0], class: navActive(n[0], route) ? 'is-active' : '', onclick: () => $('#side').classList.remove('is-open') },
        h('span', { class: 'side__item' }, svg(ICON[n[2]]), n[1]), badgeFor(n[0]) ? h('span', { class: 'badge' }, badgeFor(n[0])) : null)),
      h('div', { class: 'side__sep' }),
      h('a', { href: '/', target: '_blank', rel: 'noopener' }, 'Ver sitio público ↗'),
      h('a', { href: '#', onclick: async (e) => { e.preventDefault(); await api('/logout', { method: 'POST' }).catch(() => {}); ME = null; renderLogin(); } }, h('span', { class: 'side__item' }, svg(ICON.out), 'Cerrar sesión')),
      h('div', { class: 'side__foot' }, ME.email, h('br'), ME.role === 'owner' ? 'Propietaria' : 'Equipo'));
    const tab = (href, label, icon, badge) => h('a', { href, class: navActive(href, route) ? 'is-active' : '' }, svg(ICON[icon]), label, badge ? h('span', { class: 'badge' }, badge) : null);
    const tabbar = h('nav', { class: 'tabbar' }, tab('#/', 'Inicio', 'home'), tab('#/solicitudes', 'Solicitudes', 'list', ME.newReq || null),
      tab('#/calendario', 'Agenda', 'cal'), tab('#/mensajes', 'Mensajes', 'chat', ME.unreadMsg || null),
      h('button', { type: 'button', onclick: () => $('#side').classList.toggle('is-open') }, svg(ICON.more), 'Más', unread || ME.pendingPay ? h('span', { class: 'badge' }, (unread || 0) + (ME.pendingPay || 0)) : null));
    $('#app').replaceChildren(h('div', { class: 'layout' }, side, h('main', { class: 'main', id: 'main' }, content)), tabbar);
  }
  const page = (title, actions, ...body) => h('div', null, h('div', { class: 'page-head' }, h('h1', null, title), actions && h('div', { class: 'btns' }, actions)), ...body);

  const ROUTES = {
    '#/': viewDashboard, '#/citas': viewAppointments, '#/solicitudes': (a) => viewAppointments({ ...a, preset: 'requests' }), '#/cita': viewAppointment,
    '#/pagos': viewPayments, '#/calendario': viewCalendar, '#/clientes': viewClients, '#/promociones': viewPromotions, '#/portafolio': viewPortfolio,
    '#/flash': (a) => viewFlash(a), '#/servicios': (a) => viewServices(a), '#/contenido': viewContent, '#/contacto': viewContact, '#/politicas': viewPolicies,
    '#/notificaciones': viewNotifications, '#/seguridad': viewSecurity,
    '#/correos': (a) => viewMailing(a), '#/disenos': (a) => viewDesigns(a), '#/mensajes': (a) => viewMessages(a), '#/configuracion': (a) => viewSettingsHub(a), '#/cliente': (a) => viewClient(a),
  };
  let routeSeq = 0;
  async function router() {
    if (!ME) return;
    const [path, query] = (location.hash || '#/').split('?');
    const parts = path.split('/'); // ['#', 'cita', '12']
    const base = parts.length > 2 && ['cita', 'cliente'].includes(parts[1]) ? '#/' + parts[1] : path;
    const view = ROUTES[base] || viewDashboard;
    const seq = ++routeSeq;
    shell(h('div', { class: 'spinner' }));
    try { const node = await view({ id: parts[2], query: new URLSearchParams(query || '') }); if (seq === routeSeq) { $('#main').replaceChildren(node); window.scrollTo(0, 0); } }
    catch (e) { if (ME && seq === routeSeq) $('#main').replaceChildren(h('p', { class: 'notice notice--bad' }, e.message)); }
  }
  window.addEventListener('hashchange', router);
  const rerender = () => router();

  // ---------- Login ----------
  async function renderLogin() {
    let setup = { hasAdmin: true, emailReady: false };
    try { setup = await fetch('/api/admin/setup-status').then((r) => r.json()); } catch {}
    const [path, query] = (location.hash || '').split('?');
    const card = (...kids) => $('#app').replaceChildren(h('div', { class: 'login' }, h('div', { class: 'card' },
      h('div', { style: 'display:flex;justify-content:center;margin-bottom:12px' }, h('span', { class: 'mono', style: 'width:52px;height:52px;font-size:1rem' }, '✦')),
      h('h1', null, 'Panel privado'), ...kids)));

    // Enlace de restablecimiento recibido por correo
    if (path === '#/restablecer') {
      const token = new URLSearchParams(query || '').get('token') || '';
      const f = [{ name: 'password', label: 'Nueva contraseña', type: 'password', autocomplete: 'new-password', full: true, hint: 'Mínimo 10 caracteres, con letras y números.' },
        { name: 'password2', label: 'Repite la contraseña', type: 'password', autocomplete: 'new-password', full: true }];
      return card(h('p', { class: 'muted', style: 'text-align:center' }, 'Elige una contraseña nueva.'), buildForm(f, {}, { submitLabel: 'Guardar contraseña', onSubmit: async ({ obj }) => {
        if (obj.password !== obj.password2) throw new Error('Las contraseñas no coinciden.');
        await api('/reset', { method: 'POST', body: { token, password: obj.password } });
        toast('Contraseña actualizada. Ya puedes entrar.'); location.hash = '#/'; renderLogin();
      } }));
    }
    if (path === '#/olvide') {
      return card(h('p', { class: 'muted', style: 'text-align:center' }, 'Te enviaremos un enlace para restablecer la contraseña.'),
        !setup.emailReady && h('p', { class: 'notice notice--warn small' }, 'El envío de correos aún no está configurado en el servidor, así que el enlace no podrá llegar. Mientras tanto, restablece la contraseña en el servidor con: ', h('code', null, 'npm run create-admin'), '.'),
        buildForm([{ name: 'email', label: 'Correo de la cuenta', type: 'email', autocomplete: 'username', full: true }], {}, { submitLabel: 'Enviar enlace', onSubmit: async ({ obj }) => {
          const r = await api('/forgot', { method: 'POST', body: obj }); toast(r.message);
        } }), h('p', { style: 'text-align:center;margin-top:14px' }, h('a', { href: '#/', onclick: () => setTimeout(renderLogin) }, '← Volver a entrar')));
    }
    const fields = [{ name: 'email', label: 'Correo', type: 'email', autocomplete: 'username', full: true }, { name: 'password', label: 'Contraseña', type: 'password', autocomplete: 'current-password', full: true },
      { name: 'remember', label: 'Mantener la sesión iniciada en este dispositivo (30 días)', type: 'check', default: true, full: true }];
    const form = buildForm(fields, {}, { submitLabel: 'Entrar', onSubmit: async ({ obj }) => { await api('/login', { method: 'POST', body: obj }); await boot(); } });
    card(hasAdminNode(setup.hasAdmin, form), setup.hasAdmin && h('p', { style: 'text-align:center;margin-top:14px' }, h('a', { href: '#/olvide', onclick: () => setTimeout(renderLogin) }, '¿Olvidaste tu contraseña?')));
  }
  const hasAdminNode = (has, form) => (has ? form : h('div', { class: 'notice notice--warn' }, 'Todavía no existe la cuenta de administrador. En el servidor ejecuta: ', h('code', null, 'npm run create-admin'), ' (o define ADMIN_EMAIL y ADMIN_PASSWORD en el hosting) y luego recarga esta página.'));

  async function boot() {
    try { ME = await api('/me'); } catch { ME = null; }
    if (!ME) return renderLogin();
    await refreshBadges();
    router();
  }
  async function refreshBadges() {
    try {
      const d = await api('/dashboard');
      unread = d.unread; ME.pendingPay = d.counts.paymentsToVerify; ME.today = d.today; ME.unreadMsg = d.counts.unreadMessages; ME.newReq = d.counts.newRequests;
      return d;
    } catch { return null; }
  }

  // ---------- Dashboard ----------
  const apptRow = (a, { showDate = true } = {}) => h('a', { class: 'row', href: '#/cita/' + a.id },
    h('div', { class: 'row__time' }, a.start_time ? fmtTime(a.start_time) : '—'),
    h('div', { class: 'row__main' }, h('strong', null, a.client_name, a.unread ? h('span', { class: 'badge', title: 'Mensajes sin leer' }, a.unread) : null),
      h('span', { class: 'small muted' }, [showDate && (a.date ? fmtDate(a.date) : a.preferred_date ? 'Prefiere ' + fmtDate(a.preferred_date) : 'Sin fecha'), a.service_name, a.tattoo_type, a.code, a.created_at && !a.date && 'recibida ' + fmtTs(a.created_at)].filter(Boolean).join(' · '))),
    pill(a.status, ST[a.status]), a.date && a.deposit_amount > 0 && LIVE.includes(a.status) && pill(a.payment_status, PAY[a.payment_status]));
  const listOrEmpty = (items, render, empty) => (items.length ? h('div', { class: 'list' }, ...items.map(render)) : h('p', { class: 'empty' }, empty));

  // ---------- Gráfico de barras (SVG) con tooltip, leyenda y vista de tabla ----------
  // Paleta validada para el fondo oscuro del panel (contraste ≥ 3:1 y separación para daltonismo).
  const SERIES_COLORS = ['#c4736f', '#5a9be0'];
  const monthLabel = (m) => new Date(m + '-15T12:00:00').toLocaleDateString('es-US', { month: 'short' }).replace('.', '');
  function barChart({ rows, series, format = (v) => String(v), title, integer = false }) {
    const W = 560; const H = 220; const pad = { l: 44, r: 8, t: 12, b: 28 };
    const max = Math.max(1, ...rows.flatMap((r) => series.map((s) => r[s.key])));
    // Paso "redondo" (1, 2, 2.5, 5 × 10ⁿ) para que el eje muestre valores legibles: 0, 25, 50…
    const stepV = (() => { const raw = max / 4; const p = 10 ** Math.floor(Math.log10(raw)); const m = [1, 2, 2.5, 5, 10].find((k) => k * p >= raw); return Math.max(integer ? 1 : 0, m * p); })();
    const ticks = Math.ceil(max / stepV); const nice = stepV * ticks;
    const ns = 'http://www.w3.org/2000/svg';
    const el = (tag, attrs) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); return e; };
    const chart = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': title });
    const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / nice);
    for (let i = 0; i <= ticks; i++) {
      const v = stepV * i;
      chart.append(el('line', { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), class: 'chart__grid' }));
      const t = el('text', { x: pad.l - 6, y: y(v) + 4, class: 'chart__axis', 'text-anchor': 'end' }); t.textContent = format(v); chart.append(t);
    }
    const band = (W - pad.l - pad.r) / rows.length;
    const bw = Math.min(26, (band - 14) / series.length - 2);
    const tip = h('div', { class: 'chart__tip', hidden: true });
    rows.forEach((r, i) => {
      const x0 = pad.l + band * i + (band - (bw + 2) * series.length + 2) / 2;
      series.forEach((s, j) => {
        const v = r[s.key]; const top = y(v); const hgt = Math.max(0, y(0) - top);
        const x = x0 + j * (bw + 2);
        // Barra con esquinas superiores redondeadas (4px) apoyada en la línea base
        const rr = Math.min(4, hgt, bw / 2);
        chart.append(el('path', { d: `M${x},${y(0)} V${top + rr} Q${x},${top} ${x + rr},${top} H${x + bw - rr} Q${x + bw},${top} ${x + bw},${top + rr} V${y(0)} Z`, fill: s.color, class: 'chart__bar' }));
      });
      const lab = el('text', { x: pad.l + band * i + band / 2, y: H - 8, class: 'chart__axis', 'text-anchor': 'middle' }); lab.textContent = monthLabel(r.month); chart.append(lab);
      // Zona de hover más grande que la barra
      const hit = el('rect', { x: pad.l + band * i, y: pad.t, width: band, height: H - pad.t - pad.b, fill: 'transparent', class: 'chart__hit' });
      const show = () => {
        tip.replaceChildren(h('strong', null, new Date(r.month + '-15T12:00:00').toLocaleDateString('es-US', { month: 'long', year: 'numeric' })),
          ...series.map((s) => h('div', null, h('i', { style: `background:${s.color}` }), `${s.label}: `, h('b', null, format(r[s.key])))));
        tip.hidden = false; tip.style.left = `${((pad.l + band * i + band / 2) / W) * 100}%`;
      };
      hit.addEventListener('mouseenter', show); hit.addEventListener('focus', show); hit.addEventListener('click', show);
      hit.addEventListener('mouseleave', () => { tip.hidden = true; });
      hit.setAttribute('tabindex', '0');
      chart.append(hit);
    });
    const table = h('table', { class: 'chart__table', hidden: true }, h('thead', null, h('tr', null, h('th', null, 'Mes'), ...series.map((s) => h('th', null, s.label)))),
      h('tbody', null, ...rows.map((r) => h('tr', null, h('td', null, monthLabel(r.month)), ...series.map((s) => h('td', null, format(r[s.key])))))));
    const toggle = h('button', { class: 'btn btn--sm', type: 'button', onclick: () => { table.hidden = !table.hidden; wrap.hidden = !table.hidden; toggle.textContent = table.hidden ? 'Ver tabla' : 'Ver gráfico'; } }, 'Ver tabla');
    const wrap = h('div', { class: 'chart__wrap' }, chart, tip);
    return h('div', null, h('div', { class: 'chart__head' }, series.length > 1 ? h('div', { class: 'chart__legend' }, ...series.map((s) => h('span', null, h('i', { style: `background:${s.color}` }), s.label))) : h('span'), toggle), wrap, table);
  }

  const EVT = { created: 'Solicitud recibida', status: 'Cambio de estado', design_sent: 'Diseño enviado', design_approved: 'Diseño aprobado', design_changes: 'Cliente pidió cambios', quote_sent: 'Presupuesto enviado',
    quote_accepted: 'Presupuesto aceptado', date_proposed: 'Fecha propuesta', date_confirmed: 'Fecha confirmada', confirmed: 'Cita confirmada', payment: 'Pago', cancelled: 'Cancelada', rejected: 'Rechazada',
    slot: 'Horario asignado', approved: 'Aprobada', completed: 'Completada', no_show: 'No asistió', changes_requested: 'Cambios solicitados al cliente', references_added: 'Nuevas referencias', stripe_checkout: 'Pago con tarjeta iniciado' };

  async function viewDashboard() {
    const d = await refreshBadges() || await api('/dashboard');
    const c = d.counts;
    const stat = (n, label, href, alert, sub) => h('a', { class: 'stat' + (alert && Number(String(n).replace(/[^0-9.]/g, '')) ? ' is-alert' : ''), href }, h('b', null, n), h('span', null, label), sub && h('small', { class: 'dim' }, sub));
    const m0 = (v) => money(v).replace('.00', '');
    return page('Dashboard', h('a', { class: 'btn btn--rose', href: '#/citas?new=1' }, '+ Nueva cita'),
      !d.scheduleConfigured && h('p', { class: 'notice notice--warn', style: 'margin-bottom:16px' }, 'Tu horario de trabajo aún no está configurado: los clientes no pueden elegir fecha. ', h('a', { href: '#/calendario' }, 'Configurar horario →')),
      h('div', { class: 'grid grid-4' },
        stat(c.newRequests, 'Nuevas solicitudes', '#/solicitudes?status=pending_review', true),
        stat(c.pendingRequests, 'Solicitudes pendientes', '#/solicitudes?status=in_review,design_pending,quote_sent', false, 'En revisión, diseño o presupuesto'),
        stat(c.confirmed, 'Citas confirmadas', '#/solicitudes?status=confirmed', false, 'Próximas, ya confirmadas'),
        stat(c.today, 'Citas de hoy', '#/calendario?view=day')),
      h('div', { class: 'grid grid-4', style: 'margin-top:12px' },
        stat(c.upcoming, 'Próximas citas', '#/calendario?view=week'),
        stat(c.clients, 'Clientes registrados', '#/clientes'),
        stat(m0(d.incomeMonth.total), 'Ingresos del mes', '#/pagos', false, `${d.incomeMonth.n} pago(s)`),
        stat(m0(d.depositsMonth.total), 'Depósitos recibidos', '#/pagos', false, 'Este mes')),
      h('div', { class: 'grid grid-4', style: 'margin-top:12px' },
        stat(m0(d.pendingDeposits.total), 'Pagos pendientes', '#/pagos', true, `${d.pendingDeposits.n} depósito(s) por cobrar`),
        stat(c.paymentsToVerify, 'Comprobantes por verificar', '#/pagos', true),
        stat(m0(d.balancePending), 'Saldos pendientes', '#/pagos', false, 'Precio final − pagado'),
        stat(c.unreadMessages, 'Mensajes sin leer', '#/mensajes', true)),
      h('div', { class: 'grid grid-2', style: 'margin-top:16px' },
        h('section', { class: 'card' }, h('h2', null, 'Ingresos por mes'), barChart({ rows: d.series, title: 'Ingresos de los últimos 6 meses', series: [{ key: 'income', label: 'Ingresos', color: SERIES_COLORS[0] }], format: (v) => '$' + Math.round(v).toLocaleString('en-US') })),
        h('section', { class: 'card' }, h('h2', null, 'Reservas por mes'), barChart({ rows: d.series, title: 'Solicitudes y citas confirmadas por mes',
          series: [{ key: 'requests', label: 'Solicitudes recibidas', color: SERIES_COLORS[0] }, { key: 'confirmed', label: 'Citas confirmadas', color: SERIES_COLORS[1] }], format: (v) => String(Math.round(v)), integer: true }))),
      h('div', { class: 'grid grid-2', style: 'margin-top:16px' },
        h('section', { class: 'card' }, h('h2', null, 'Citas de hoy · ' + fmtDate(d.today, { weekday: 'long', day: 'numeric', month: 'long' })), listOrEmpty(d.todayAppointments, (a) => apptRow(a, { showDate: false }), 'No tienes citas hoy.')),
        h('section', { class: 'card' }, h('h2', null, 'Próximas citas'), listOrEmpty(d.upcoming, apptRow, 'Sin próximas citas.'))),
      h('div', { class: 'grid grid-2', style: 'margin-top:16px' },
        h('section', { class: 'card' }, h('h2', null, 'Nuevas solicitudes'), listOrEmpty(d.newRequests.slice(0, 6), apptRow, 'Sin solicitudes nuevas.'),
          d.pendingRequests.length > 0 && [h('h3', { style: 'margin-top:14px' }, 'En proceso'), listOrEmpty(d.pendingRequests.slice(0, 5), apptRow, '')]),
        h('section', { class: 'card' }, h('h2', null, 'Actividad reciente'), d.activity.length ? h('ul', { class: 'timeline' }, ...d.activity.map((e) => h('li', null,
          h('a', { href: '#/cita/' + e.appointment_id }, h('strong', null, EVT[e.type] || e.type), ' · ', e.client_name), h('div', { class: 'dim small' }, `${fmtTs(e.created_at)} · ${actorLabel(e.actor)}`)))) : h('p', { class: 'empty' }, 'Sin actividad todavía.'))),
      h('div', { class: 'grid grid-2', style: 'margin-top:16px' },
        h('section', { class: 'card' }, h('h2', null, 'Pagos pendientes de verificar'), listOrEmpty(d.pendingPayments, apptRow, 'No hay comprobantes por revisar.')),
        h('section', { class: 'card' }, h('h2', null, 'Promociones activas'), listOrEmpty(d.activePromotions, (p) => h('a', { class: 'row', href: '#/promociones' }, h('div', { class: 'row__main' }, h('strong', null, p.title), h('span', { class: 'small muted' }, p.ends_on ? 'Hasta ' + fmtDate(p.ends_on) : 'Sin fecha de fin'))), 'No hay promociones activas hoy.'))));
  }
  const actorLabel = (a) => (a === 'client' ? 'Cliente' : a === 'stripe' ? 'Stripe' : a === 'system' ? 'Sistema' : String(a).replace('admin:', ''));

  // ---------- Citas ----------
  const ALL_ST = Object.keys(ST).join(',');
  const TABS = [
    [LIVE.join(','), 'Activas'], ['pending_review', 'Nuevas'], ['in_review', 'En revisión'], ['design_pending', 'Diseño por aprobar'], ['quote_sent', 'Presupuesto enviado'],
    ['awaiting_deposit', 'Esperando depósito'], ['confirmed', 'Confirmadas'], ['completed', 'Completadas'], ['cancelled,rejected,no_show', 'Canceladas / rechazadas'], [ALL_ST, 'Todas'],
  ];
  async function viewAppointments({ query } = {}) {
    const f = { status: query.get('status') || LIVE.join(','), q: query.get('q') || '', order: query.get('order') || 'recent' };
    const rows = await api('/appointments?' + new URLSearchParams(Object.entries(f).filter(([, v]) => v)));
    const search = h('input', { class: 'input', placeholder: 'Buscar nombre, teléfono, correo o código', value: f.q });
    const go = (status, q = search.value, order = f.order) => { location.hash = '#/solicitudes?' + new URLSearchParams({ status, q, order }); };
    search.onkeydown = (e) => { if (e.key === 'Enter') go(f.status); };
    const orderSel = h('select', { class: 'input', onchange: (e) => go(f.status, search.value, e.target.value) },
      ...[['recent', 'Más recientes primero'], ['date', 'Por fecha de cita']].map(([v, l]) => { const o = h('option', { value: v }, l); if (v === f.order) o.selected = true; return o; }));
    if (query.get('new')) setTimeout(newAppointmentModal, 50);
    return page('Solicitudes', h('button', { class: 'btn btn--rose', onclick: newAppointmentModal }, '+ Nueva cita'),
      h('p', { class: 'muted', style: 'margin-top:-8px' }, 'Todas las solicitudes que llegan desde la web aparecen aquí al instante. Ábrelas para revisar, enviar diseño, presupuesto y fecha.'),
      h('div', { class: 'tabs' }, ...TABS.map(([v, l]) => h('button', { type: 'button', class: 'tab' + (v === f.status ? ' is-active' : ''), onclick: () => go(v) }, l))),
      h('div', { class: 'toolbar' }, search, orderSel, h('button', { class: 'btn', onclick: () => go(f.status) }, 'Buscar')),
      listOrEmpty(rows, apptRow, 'No hay solicitudes con estos filtros.'));
  }

  async function newAppointmentModal() {
    const services = await api('/c/services');
    const fields = [
      { name: 'client_name', label: 'Nombre del cliente', required: true }, { name: 'phone', label: 'Teléfono', required: true }, { name: 'email', label: 'Correo', type: 'email' },
      { name: 'service_id', label: 'Servicio', type: 'select', options: services.map((s) => [s.id, s.name]) },
      { name: 'date', label: 'Fecha', type: 'date', required: true }, { name: 'start_time', label: 'Hora', type: 'time', required: true },
      { name: 'duration', label: 'Duración (min)', type: 'number', placeholder: 'Según servicio' }, { name: 'deposit_amount', label: 'Depósito', type: 'money', hint: 'Vacío = por confirmar · 0 = sin depósito' },
      { name: 'initial_status', label: 'Estado inicial', type: 'select', options: [['awaiting_deposit', 'Esperando depósito'], ['confirmed', 'Confirmada (ya pagó o no requiere)']] },
      { name: 'body_part', label: 'Zona' }, { name: 'description', label: 'Descripción', type: 'textarea' },
      { name: 'force', label: 'Permitir fuera del horario laboral (sin cruzarse con otras citas)', type: 'check' },
      { name: 'notify_client', label: 'Enviar confirmación al cliente (si el canal está configurado)', type: 'check' },
    ];
    openModal(h('h2', null, 'Nueva cita manual'), h('p', { class: 'muted small' }, 'Para citas acordadas por Instagram, WhatsApp o en persona. El horario se bloquea en el calendario público.'),
      buildForm(fields, {}, { submitLabel: 'Crear cita', onSubmit: async ({ obj }) => { const a = await api('/appointments', { method: 'POST', body: obj }); closeModal(); ok('Cita creada.'); location.hash = '#/cita/' + a.id; } }));
  }

  // Selector de horario con disponibilidad real
  function slotPicker({ date = '', time = '', duration = 60, exclude = null }) {
    const state = { date, time };
    const dateIn = h('input', { class: 'input', type: 'date', value: date });
    const durIn = h('input', { class: 'input', type: 'number', min: 15, step: 15, value: duration });
    const manual = h('input', { class: 'input', type: 'time', value: time });
    const times = h('div', { class: 'times' });
    const force = h('input', { type: 'checkbox' });
    async function load() {
      if (!dateIn.value) { times.replaceChildren(h('span', { class: 'hint' }, 'Elige una fecha.')); return; }
      times.replaceChildren(h('span', { class: 'hint' }, 'Cargando…'));
      try {
        const r = await api(`/availability/day?date=${dateIn.value}&duration=${durIn.value || 60}${exclude ? '&exclude=' + exclude : ''}`);
        times.replaceChildren(...(r.starts.length ? r.starts.map((t) => h('button', { type: 'button', 'aria-pressed': String(manual.value === t), onclick: () => { manual.value = t; $$('button', times).forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === fmtTime(t)))); } }, fmtTime(t)))
          : [h('span', { class: 'hint' }, 'Sin horarios libres ese día (o fuera del horario laboral). Puedes escribir la hora y marcar "forzar".')]));
      } catch (e) { times.replaceChildren(h('span', { class: 'hint' }, e.message)); }
    }
    dateIn.onchange = load; durIn.onchange = load; load();
    const node = h('div', { class: 'form' },
      h('div', { class: 'field' }, h('label', null, 'Fecha'), dateIn), h('div', { class: 'field' }, h('label', null, 'Duración (min)'), durIn),
      h('div', { class: 'field field--full' }, h('label', null, 'Horarios libres'), times),
      h('div', { class: 'field' }, h('label', null, 'Hora'), manual),
      h('div', { class: 'field' }, h('label', { class: 'check' }, force, 'Forzar (fuera del horario, sin cruzarse con citas)')));
    return { node, value: () => ({ date: dateIn.value, start_time: manual.value, duration: durIn.value, force: force.checked }) };
  }

  async function viewAppointment({ id }) {
    const a = await api('/appointments/' + id);
    const act = async (path, body, msg) => { try { await api(`/appointments/${a.id}/${path}`, { method: 'POST', body }); ok(msg); closeModal(); refreshBadges(); rerender(); } catch (e) { fail(e); } };
    const active = LIVE.includes(a.status);
    const inPipe = PIPE.includes(a.status);
    const duration = a.start_time && a.end_time ? (Number(a.end_time.slice(0, 2)) * 60 + Number(a.end_time.slice(3))) - (Number(a.start_time.slice(0, 2)) * 60 + Number(a.start_time.slice(3))) : a.duration_minutes;

    const actions = [];
    if (['pending_review', 'in_review'].includes(a.status) && !a.quote_sent_at && !a.designs.length) actions.push(h('button', { class: 'btn', onclick: () => {
      const sp = slotPicker({ date: a.date || '', time: a.start_time || '', duration: duration || 60, exclude: a.id });
      const dep = h('input', { class: 'input', type: 'number', min: 0, step: '0.01', value: a.deposit_amount ?? '' });
      openModal(h('h2', null, 'Aprobar solicitud'), h('p', { class: 'muted small' }, 'Confirma fecha, hora y el depósito. El cliente recibirá las instrucciones de pago (si el canal está configurado) y verá todo en su enlace privado.'), sp.node,
        h('div', { class: 'field', style: 'margin-top:12px' }, h('label', null, 'Depósito requerido (0 = sin depósito, se confirma de inmediato)'), dep),
        h('div', { class: 'btns', style: 'justify-content:flex-end;margin-top:16px' }, h('button', { class: 'btn btn--rose', onclick: () => act('approve', { ...sp.value(), deposit_amount: dep.value }, 'Solicitud aprobada.') }, 'Aprobar')));
    } }, 'Aprobación rápida (fecha + depósito)'));
    if (active && a.date && ['proof_received'].includes(a.payment_status)) actions.push(h('button', { class: 'btn', onclick: () => act('payment', { to: 'in_review' }, 'Marcado en revisión.') }, 'Marcar pago en revisión'));
    if (active && a.date && ['pending', 'proof_received', 'in_review', 'rejected'].includes(a.payment_status)) {
      actions.push(h('button', { class: 'btn btn--ok', onclick: () => {
        const fields = [{ name: 'amount', label: 'Monto recibido', type: 'money' }, { name: 'method', label: 'Método', placeholder: 'Zelle, efectivo…' }, { name: 'note', label: 'Nota interna', full: true },
          { name: 'confirm_received', label: 'Confirmo que revisé mi cuenta y el dinero llegó a nombre de SILMARYS FONTANILLA', type: 'check', full: true }];
        openModal(h('h2', null, 'Verificar pago'), h('p', { class: 'notice notice--warn small' }, 'Solo verifica después de comprobar en tu banco o app que el dinero llegó realmente. Una captura no es prueba suficiente.'),
          buildForm(fields, { amount: a.deposit_amount, method: a.payments.find((p) => p.method)?.method || '' }, { submitLabel: 'Verificar y confirmar cita', onSubmit: ({ obj }) => act('payment', { to: 'verified', ...obj }, 'Pago verificado. Cita confirmada.') }));
      } }, 'Verificar pago'));
    }
    if (active && a.date && ['proof_received', 'in_review', 'pending'].includes(a.payment_status)) actions.push(h('button', { class: 'btn btn--danger', onclick: () => {
      openModal(h('h2', null, 'Rechazar pago'), buildForm([{ name: 'note', label: 'Motivo (lo verá el cliente)', type: 'textarea', required: true }], {}, { submitLabel: 'Rechazar pago', onSubmit: ({ obj }) => act('payment', { to: 'rejected', ...obj }, 'Pago rechazado.') }));
    } }, 'Rechazar pago'));
    if (active && a.status !== 'confirmed' && a.date && a.flags.all && a.status !== 'pending_review') actions.push(h('button', { class: 'btn', onclick: async () => {
      if (['verified', 'not_required'].includes(a.payment_status)) return act('status', { status: 'confirmed' }, 'Cita confirmada.');
      if (await confirmBox('¿Confirmar sin depósito?', 'El pago no está verificado. La cita quedará confirmada como "sin depósito".', 'Confirmar sin depósito')) act('status', { status: 'confirmed', waive_deposit: true }, 'Cita confirmada.');
    } }, 'Confirmar sin depósito'));
    if (a.status === 'confirmed') {
      actions.push(h('button', { class: 'btn btn--ok', onclick: () => act('status', { status: 'completed' }, 'Marcada como realizada.') }, 'Marcar realizada'));
      actions.push(h('button', { class: 'btn', onclick: () => act('status', { status: 'no_show' }, 'Marcada como no asistió.') }, 'No asistió'));
    }
    if (active && a.date) actions.push(h('button', { class: 'btn', onclick: () => {
      const sp = slotPicker({ date: a.date, time: a.start_time, duration, exclude: a.id });
      openModal(h('h2', null, 'Reprogramar cita'), sp.node, h('div', { class: 'btns', style: 'justify-content:flex-end;margin-top:16px' }, h('button', { class: 'btn btn--rose', onclick: () => act('reschedule', sp.value(), 'Cita reprogramada.') }, 'Guardar nuevo horario')));
    } }, 'Reprogramar'));
    actions.push(h('button', { class: 'btn', onclick: () => openModal(h('h2', null, 'Registrar pago'), buildForm([{ name: 'amount', label: 'Monto', type: 'money', required: true }, { name: 'method', label: 'Método' }, { name: 'concept', label: 'Concepto', placeholder: 'Pago final, propina…', full: true }], {}, { submitLabel: 'Registrar', onSubmit: async ({ obj }) => { await api(`/appointments/${a.id}/income`, { method: 'POST', body: obj }); closeModal(); ok('Pago registrado.'); rerender(); } })) }, 'Registrar pago'));
    if (active) actions.push(h('button', { class: 'btn btn--danger', onclick: () => {
      openModal(h('h2', null, 'Cancelar cita'), h('p', { class: 'muted small' }, 'El horario quedará libre en el calendario público.'), buildForm([{ name: 'reason', label: 'Motivo (lo verá el cliente)', type: 'textarea' }], {}, { submitLabel: 'Cancelar cita', onSubmit: ({ obj }) => act('cancel', obj, 'Cita cancelada.') }));
    } }, 'Cancelar cita'));

    const phoneDigits = String(a.phone).replace(/\D/g, '');
    const waClient = phoneDigits ? `https://wa.me/${phoneDigits.length === 10 ? '1' + phoneDigits : phoneDigits}?text=${encodeURIComponent(`Hola ${a.client_name.split(' ')[0]}, te escribe Silmarys sobre tu reserva ${a.code}. Puedes ver el estado aquí: ${a.manage_link}`)}` : null;
    const files = (kind) => a.files.filter((f) => f.kind === kind);
    const fileNode = (f) => h('a', { href: '/api/admin/files/' + f.id, target: '_blank', rel: 'noopener' }, f.mime.startsWith('image/') && f.mime !== 'image/heic' ? h('img', { src: '/api/admin/files/' + f.id, alt: f.original_name, loading: 'lazy' }) : h('div', { class: 'doc' }, f.mime === 'application/pdf' ? 'PDF' : 'Archivo'), h('span', null, f.original_name || 'archivo'));
    const notes = h('textarea', { class: 'input', rows: 3 }, a.admin_notes || '');
    const dep = h('input', { class: 'input', type: 'number', min: 0, step: '0.01', value: a.deposit_amount ?? '' });

    return page(a.client_name, h('a', { class: 'btn', href: '#/citas' }, '← Citas'),
      h('div', { class: 'btns', style: 'margin:-6px 0 16px' }, h('span', { class: 'pill', style: 'color:var(--muted)' }, a.code), pill(a.status, ST[a.status]), a.date && pill(a.payment_status, PAY[a.payment_status]), a.source === 'admin' && h('span', { class: 'pill', style: 'color:var(--dim)' }, 'Manual')),
      proposalCard(a, inPipe, duration),
      h('div', { class: 'grid grid-2' },
        h('section', { class: 'card' }, h('h2', null, 'Cita'), h('dl', { class: 'kv' },
          h('dt', null, 'Fecha'), h('dd', null, a.date ? fmtDate(a.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : 'Por definir'),
          h('dt', null, 'Hora'), h('dd', null, a.start_time ? `${fmtTime(a.start_time)} – ${fmtTime(a.end_time)}` : '—'),
          h('dt', null, 'Servicio'), h('dd', null, a.service_name || '—'),
          a.promotion && [h('dt', null, 'Promoción'), h('dd', null, `${a.promotion.title} (${money(a.promotion.price_promo)})`)],
          a.flash && [h('dt', null, 'Flash'), h('dd', null, `${a.flash.name} (${money(a.flash.promo_price ?? a.flash.price)})`)],
          h('dt', null, 'Precio final'), h('dd', null, a.price_final == null ? 'Sin presupuesto' : money(a.price_final)),
          h('dt', null, 'Depósito'), h('dd', null, a.deposit_amount == null ? 'Por confirmar' : money(a.deposit_amount) + (a.deposit_mode === 'percent' && a.deposit_value != null ? ` (${a.deposit_value}%)` : '')),
          h('dt', null, 'Pagado / saldo'), h('dd', null, `${money(a.paid_total)}${a.balance != null ? ' · saldo ' + money(a.balance) : ''}`),
          h('dt', null, 'Solicitada'), h('dd', null, fmtTs(a.created_at)),
          a.cancel_reason && [h('dt', null, 'Motivo cancelación'), h('dd', null, a.cancel_reason)]),
        h('h2', { style: 'margin-top:18px' }, 'Acciones'), h('div', { class: 'btns' }, ...actions)),
        h('section', { class: 'card' }, h('h2', null, 'Cliente'), h('dl', { class: 'kv' },
          h('dt', null, 'Teléfono'), h('dd', null, h('a', { href: 'tel:' + a.phone }, a.phone)),
          h('dt', null, 'Correo'), h('dd', null, a.email ? h('a', { href: 'mailto:' + a.email }, a.email) : '—'),
          h('dt', null, 'Estilo'), h('dd', null, a.tattoo_type || '—'), h('dt', null, 'Tamaño'), h('dd', null, a.size || '—'),
          h('dt', null, 'Fecha preferida'), h('dd', null, a.preferred_date ? fmtDate(a.preferred_date) + (a.preferred_time ? ' · ' + a.preferred_time : '') : '—'),
          h('dt', null, 'Zona'), h('dd', null, a.body_part || '—'), h('dt', null, 'Presupuesto'), h('dd', null, a.budget || '—'),
          h('dt', null, 'Idea'), h('dd', null, a.description || '—')),
        h('div', { class: 'btns', style: 'margin-top:14px' },
          waClient && h('a', { class: 'btn btn--ok', href: waClient, target: '_blank', rel: 'noopener' }, 'Escribir por WhatsApp'),
          h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(a.manage_link); ok('Enlace del cliente copiado.'); } catch { prompt('Enlace del cliente:', a.manage_link); } } }, 'Copiar enlace del cliente'),
          h('a', { class: 'btn', href: '#/cliente/' + b64url(a.client_key) }, 'Ficha del cliente')))),
      messagesCard(a),
      h('div', { class: 'grid grid-2', style: 'margin-top:16px' },
        h('section', { class: 'card' }, h('h2', null, 'Comprobantes de pago'), files('proof').length ? h('div', { class: 'files' }, ...files('proof').map(fileNode)) : h('p', { class: 'empty' }, 'Aún no hay comprobantes.'),
          h('h2', { style: 'margin-top:18px' }, 'Fotos de referencia'), files('reference').length ? h('div', { class: 'files files--big' }, ...files('reference').map(fileNode)) : h('p', { class: 'dim small' }, 'Sin referencias.'), h('p', { class: 'hint' }, 'Toca una imagen para verla en alta resolución.')),
        h('section', { class: 'card' }, h('h2', null, 'Notas privadas y depósito'),
          h('div', { class: 'field' }, h('label', null, 'Notas (solo tú las ves)'), notes),
          h('div', { class: 'field', style: 'margin-top:10px' }, h('label', null, 'Monto del depósito'), dep),
          h('div', { class: 'btns', style: 'justify-content:flex-end;margin-top:10px' }, h('button', { class: 'btn btn--rose', onclick: async () => { try { await api('/appointments/' + a.id, { method: 'PATCH', body: { admin_notes: notes.value, deposit_amount: dep.value } }); ok(); } catch (e) { fail(e); } } }, 'Guardar')))),
      h('div', { class: 'grid grid-2', style: 'margin-top:16px' },
        h('section', { class: 'card' }, h('h2', null, 'Historial de pagos'), a.payments.length ? h('ul', { class: 'timeline' }, ...a.payments.map((p) => h('li', null, h('strong', null, PAY[p.to_status] || p.to_status), ` · ${fmtTs(p.created_at)} · ${p.actor.replace('admin:', '')}`, p.amount != null ? ` · ${money(p.amount)}` : '', p.method ? ` · ${p.method}` : '', p.note && h('div', { class: 'muted' }, p.note)))) : h('p', { class: 'dim small' }, 'Sin movimientos.'),
          a.incomes.length > 0 && [h('h2', { style: 'margin-top:16px' }, 'Ingresos registrados'), h('ul', { class: 'timeline' }, ...a.incomes.map((i) => h('li', null, `${money(i.amount)} · ${i.concept} · ${i.method || ''} · ${fmtTs(i.created_at)}`)))]),
        h('section', { class: 'card' }, h('h2', null, 'Actividad'), h('ul', { class: 'timeline' }, ...a.events.map((ev) => h('li', null, h('strong', null, ev.type), ` · ${fmtTs(ev.created_at)} · ${ev.actor.replace('admin:', '')}`, ev.details && h('div', { class: 'muted' }, ev.details)))),
          h('h2', { style: 'margin-top:16px' }, 'Mensajes al cliente'), a.notifications.length ? h('ul', { class: 'timeline' }, ...a.notifications.map((n) => h('li', null, `${n.event} · ${n.channel} · `, pill(n.status, NST[n.status]), ` · ${fmtTs(n.created_at)}`, n.error && h('div', { class: 'dim small' }, n.error)))) : h('p', { class: 'dim small' }, 'Ninguno.'))));
  }

  const b64url = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const designUrl = (d) => '/api/admin/designs/' + d.id + '/file';
  const designThumb = (d) => h('a', { href: designUrl(d), target: '_blank', rel: 'noopener', class: 'dthumb' },
    d.mime.startsWith('image/') && d.mime !== 'image/heic' ? h('img', { src: designUrl(d), alt: 'Diseño', loading: 'lazy' }) : h('div', { class: 'doc' }, d.mime === 'application/pdf' ? 'PDF' : 'Archivo'));

  // Panel de propuesta: diseño → presupuesto → fecha → depósito
  function proposalCard(a, inPipe, duration) {
    const call = async (path, body, msg) => { await api(`/appointments/${a.id}/${path}`, { method: 'POST', body }); ok(msg); closeModal(); refreshBadges(); rerender(); };
    const check = (done, label, detail) => h('li', { class: done ? 'is-done' : '' }, h('span', { class: 'chk' }, done ? '✓' : ''), h('div', null, h('strong', null, label), detail && h('div', { class: 'small muted' }, detail)));
    const latest = a.designs.find((d) => d.status !== 'superseded');
    const steps = h('ul', { class: 'checklist' },
      check(a.flags.design, 'Diseño', latest ? DST[latest.status] : 'Sin diseño enviado (opcional)'),
      check(a.flags.quote && !!a.quote_sent_at, 'Presupuesto', a.quote_sent_at ? `${money(a.price_final)} · depósito ${money(a.deposit_amount)} · ${a.quote_accepted_at ? 'aceptado ' + fmtTs(a.quote_accepted_at) : 'esperando al cliente'}` : 'No enviado'),
      check(a.flags.date, 'Fecha', a.date ? `${fmtDate(a.date)} ${fmtTime(a.start_time)} · ${a.date_proposed_at ? (a.date_confirmed_at ? 'confirmada por el cliente' : 'esperando confirmación') : 'elegida por el cliente'}` : 'Sin fecha'),
      check(a.flags.paid && a.deposit_amount != null, 'Depósito', a.deposit_amount == null ? 'Por definir' : a.deposit_amount === 0 ? 'No requiere' : `${money(a.deposit_amount)} · ${PAY[a.payment_status]}`));

    const designModal = () => {
      const file = h('input', { type: 'file', class: 'input', accept: 'image/jpeg,image/png,image/webp,image/heic,application/pdf' });
      const note = h('textarea', { class: 'input', rows: 3, maxlength: 2000, placeholder: 'Mensaje para el cliente sobre el diseño (opcional)' });
      const btn = h('button', { class: 'btn btn--rose', onclick: async () => {
        if (!file.files[0]) return toast('Selecciona el archivo del diseño.', true);
        const fd = new FormData(); fd.append('design', file.files[0]); fd.append('note', note.value);
        btn.disabled = true; try { await api(`/appointments/${a.id}/design`, { method: 'POST', form: fd }); ok('Diseño enviado al cliente.'); closeModal(); rerender(); } catch (e) { fail(e); btn.disabled = false; }
      } }, 'Enviar diseño');
      openModal(h('h2', null, 'Subir propuesta de diseño'), h('p', { class: 'muted small' }, 'El cliente lo verá en su enlace privado y podrá aprobarlo o pedir cambios. El archivo es privado: no aparece en la web pública.'),
        h('div', { class: 'field' }, h('label', null, 'Imagen o PDF (máx. 15 MB)'), file), h('div', { class: 'field', style: 'margin-top:10px' }, h('label', null, 'Nota'), note),
        h('div', { class: 'btns', style: 'justify-content:flex-end;margin-top:16px' }, btn));
    };
    const quoteModal = () => {
      const price = h('input', { class: 'input', type: 'number', min: 0, step: '0.01', value: a.price_final ?? '' });
      const mode = h('select', { class: 'input' }, h('option', { value: 'fixed' }, 'Cantidad fija ($)'), h('option', { value: 'percent' }, 'Porcentaje del precio (%)'));
      mode.value = a.deposit_mode || 'fixed';
      const val = h('input', { class: 'input', type: 'number', min: 0, step: '0.01', value: a.deposit_value ?? a.deposit_amount ?? '' });
      const dur = h('input', { class: 'input', type: 'number', min: 15, step: 15, value: a.session_minutes || duration || 60 });
      const note = h('textarea', { class: 'input', rows: 3, maxlength: 2000, placeholder: 'Detalles: qué incluye, sesiones, retoques… (opcional)' }, a.quote_note || '');
      const preview = h('p', { class: 'hint' });
      const upd = () => { const p = Number(price.value) || 0; const v = Number(val.value) || 0; const dep = mode.value === 'percent' ? Math.round(p * v) / 100 : v; preview.textContent = `Depósito que pagará el cliente: ${money(dep)} · saldo el día de la cita: ${money(Math.max(0, p - dep))}`; };
      [price, mode, val].forEach((x) => x.addEventListener('input', upd)); upd();
      const withDate = h('input', { type: 'checkbox' });
      const spBox = h('div', { hidden: true });
      let sp = null;
      withDate.addEventListener('change', () => { spBox.hidden = !withDate.checked; if (withDate.checked && !sp) { sp = slotPicker({ date: a.date || a.preferred_date || '', time: a.start_time || '', duration: Number(dur.value) || 60, exclude: a.id }); spBox.append(sp.node); } });
      const btn = h('button', { class: 'btn btn--rose', onclick: async () => {
        const body = { price_final: price.value, deposit_mode: mode.value, deposit_value: val.value, duration: dur.value, note: note.value };
        if (withDate.checked && sp) { const v = sp.value(); Object.assign(body, { date: v.date, start_time: v.start_time, force: v.force, duration: v.duration || dur.value }); }
        btn.disabled = true; try { await call('quote', body, 'Presupuesto enviado al cliente.'); } catch (e) { fail(e); btn.disabled = false; }
      } }, 'Enviar presupuesto');
      openModal(h('h2', null, 'Enviar presupuesto'), h('p', { class: 'muted small' }, 'El cliente lo acepta desde su enlace. Si ya había aceptado uno anterior, tendrá que aceptar este de nuevo.'),
        h('div', { class: 'form' },
          h('div', { class: 'field' }, h('label', null, 'Precio final *'), price), h('div', { class: 'field' }, h('label', null, 'Duración estimada (min)'), dur),
          h('div', { class: 'field' }, h('label', null, 'Tipo de depósito'), mode), h('div', { class: 'field' }, h('label', null, 'Valor del depósito (0 = sin depósito)'), val),
          h('div', { class: 'field field--full' }, preview), h('div', { class: 'field field--full' }, h('label', null, 'Nota'), note),
          h('div', { class: 'field field--full' }, h('label', { class: 'check' }, withDate, 'Proponer también la fecha y hora'))),
        spBox, h('div', { class: 'btns', style: 'justify-content:flex-end;margin-top:16px' }, btn));
    };
    const dateModal = () => {
      const sp = slotPicker({ date: a.date || a.preferred_date || '', time: a.start_time || '', duration: a.session_minutes || duration || 60, exclude: a.id });
      openModal(h('h2', null, 'Proponer fecha y horario'), h('p', { class: 'muted small' }, 'Solo se muestran horarios libres. El horario queda apartado y el cliente debe confirmarlo desde su enlace.'), sp.node,
        h('div', { class: 'btns', style: 'justify-content:flex-end;margin-top:16px' }, h('button', { class: 'btn btn--rose', onclick: async (e) => { e.currentTarget.disabled = true; try { await call('propose-date', sp.value(), 'Fecha propuesta al cliente.'); } catch (err) { fail(err); e.target.disabled = false; } } }, 'Proponer fecha')));
    };
    const textModal = (title, hint, label, path, field, msg) => openModal(h('h2', null, title), hint && h('p', { class: 'muted small' }, hint),
      buildForm([{ name: field, label, type: 'textarea', required: true }], {}, { submitLabel: title, onSubmit: ({ obj }) => call(path, obj, msg) }));

    const btns = [];
    if (a.status === 'pending_review') btns.push(h('button', { class: 'btn', onclick: () => call('review', {}, 'Marcada en revisión.').catch(fail) }, 'Marcar en revisión'));
    if (inPipe && a.payment_status !== 'verified') {
      btns.push(h('button', { class: 'btn btn--rose', onclick: designModal }, latest ? 'Subir nueva versión del diseño' : 'Subir propuesta de diseño'));
      btns.push(h('button', { class: 'btn btn--rose', onclick: quoteModal }, a.quote_sent_at ? 'Modificar presupuesto' : 'Enviar presupuesto'));
    }
    if (inPipe) {
      btns.push(h('button', { class: 'btn', onclick: dateModal }, a.date ? 'Proponer otra fecha' : 'Proponer fecha'));
      btns.push(h('button', { class: 'btn', onclick: () => textModal('Pedir cambios al cliente', 'Por ejemplo: más referencias, otro tamaño o zona. El cliente recibe el mensaje y puede responder y subir imágenes.', 'Qué necesitas que cambie o complete', 'request-changes', 'body', 'Solicitud enviada al cliente.') }, 'Pedir cambios al cliente'));
      btns.push(h('button', { class: 'btn btn--danger', onclick: () => textModal('Rechazar solicitud', 'El horario apartado (si lo hay) se libera. El cliente verá el motivo.', 'Motivo (lo verá el cliente)', 'reject', 'reason', 'Solicitud rechazada.') }, 'Rechazar'));
    }
    return h('section', { class: 'card', style: 'margin-bottom:16px' }, h('h2', null, 'Propuesta y aprobaciones del cliente'),
      h('div', { class: 'grid grid-2' }, h('div', null, steps,
        a.flags.all && a.status !== 'confirmed' && a.deposit_amount > 0 && !a.flags.paid && h('p', { class: 'notice small' }, 'El cliente ya aceptó todo: falta el depósito. Se confirma solo cuando Stripe confirma el pago o cuando verificas una transferencia.')),
      h('div', null, a.designs.length ? h('div', { class: 'files' }, ...a.designs.filter((d) => d.status !== 'superseded').concat(a.designs.filter((d) => d.status === 'superseded').slice(0, 3)).map((d) => h('div', { class: 'dcard' }, designThumb(d),
        h('div', { class: 'small' }, pill(d.status === 'approved' ? 'confirmed' : d.status === 'sent' ? 'awaiting_deposit' : d.status === 'superseded' ? 'cancelled' : 'rejected', DST[d.status])),
        d.note && h('div', { class: 'small muted' }, d.note), d.client_comment && h('div', { class: 'small' }, '💬 ' + d.client_comment), h('div', { class: 'dim small' }, fmtTs(d.created_at))))) : h('p', { class: 'dim small' }, 'Aún no has enviado diseños.'))),
      btns.length ? h('div', { class: 'btns', style: 'margin-top:14px' }, ...btns) : null);
  }

  function messagesCard(a) {
    const ta = h('textarea', { class: 'input', rows: 3, maxlength: 3000, placeholder: `Escribe a ${a.client_name.split(' ')[0]}…` });
    const send = h('button', { class: 'btn btn--rose', onclick: async () => {
      if (!ta.value.trim()) return;
      send.disabled = true; try { await api(`/appointments/${a.id}/message`, { method: 'POST', body: { body: ta.value } }); ok('Mensaje enviado.'); rerender(); } catch (e) { fail(e); send.disabled = false; }
    } }, 'Enviar mensaje');
    return h('section', { class: 'card', style: 'margin-top:16px' }, h('h2', null, 'Mensajes con el cliente'),
      a.messages.length ? h('div', { class: 'chat' }, ...a.messages.map((m) => h('div', { class: 'msg msg--' + m.sender },
        m.kind === 'changes_request' && h('span', { class: 'msg__tag' }, m.sender === 'admin' ? 'Pediste cambios' : 'Cambios pedidos por el cliente'),
        h('p', null, m.body), h('time', null, `${m.sender === 'admin' ? actorLabel(m.author) : a.client_name.split(' ')[0]} · ${fmtTs(m.created_at)}`)))) : h('p', { class: 'dim small' }, 'Sin mensajes todavía.'),
      h('div', { class: 'field', style: 'margin-top:12px' }, ta),
      h('div', { class: 'btns', style: 'justify-content:space-between;margin-top:10px' }, h('span', { class: 'hint' }, ME.notify.email ? 'El cliente recibe un aviso por correo con el enlace para responder.' : 'El correo no está configurado: el cliente verá el mensaje en su enlace privado.'), send));
  }

  // ---------- Diseños ----------
  async function viewDesigns({ query }) {
    const st = query.get('status') || '';
    const rows = await api('/designs' + (st ? '?status=' + st : ''));
    const tabs = [['', 'Vigentes'], ['sent', 'Esperando al cliente'], ['changes_requested', 'Cambios pedidos'], ['approved', 'Aprobados']];
    return page('Diseños', null, h('p', { class: 'muted', style: 'margin-top:-8px' }, 'Propuestas de diseño enviadas a tus clientes. Para subir una nueva, abre la solicitud correspondiente.'),
      h('div', { class: 'tabs' }, ...tabs.map(([v, l]) => h('a', { class: 'tab' + (v === st ? ' is-active' : ''), href: '#/disenos' + (v ? '?status=' + v : '') }, l))),
      rows.length ? h('div', { class: 'dgrid' }, ...rows.map((d) => h('div', { class: 'card dcard' }, designThumb(d),
        h('a', { href: '#/cita/' + d.appointment_id }, h('strong', null, d.client_name)), h('div', { class: 'small muted' }, `${d.code} · ${fmtTs(d.created_at)}`),
        h('div', null, pill(d.status === 'approved' ? 'confirmed' : d.status === 'sent' ? 'awaiting_deposit' : 'rejected', DST[d.status])),
        d.client_comment && h('div', { class: 'small' }, '💬 ' + d.client_comment)))) : h('p', { class: 'empty' }, 'No hay diseños en esta vista.'));
  }

  // ---------- Mensajes ----------
  async function viewMessages() {
    const rows = await api('/messages');
    return page('Mensajes', null, h('p', { class: 'muted', style: 'margin-top:-8px' }, 'Conversaciones con tus clientes. Responde desde cada solicitud; el cliente contesta desde su enlace privado.'),
      listOrEmpty(rows, (m) => h('a', { class: 'row', href: '#/cita/' + m.appointment_id },
        h('div', { class: 'row__main' }, h('strong', null, m.client_name, m.unread ? h('span', { class: 'badge' }, m.unread) : null),
          h('span', { class: 'small muted' }, `${m.last_sender === 'client' ? 'Cliente' : 'Tú'}: ${m.last_body.slice(0, 120)}`)),
        h('span', { class: 'small dim' }, fmtTs(m.last_at)), pill(m.status, ST[m.status])), 'Todavía no hay conversaciones.'));
  }

  // ---------- Configuración (centro de ajustes del negocio) ----------
  async function viewSettingsHub() {
    const tile = (href, title, text, owner = true) => (!owner || isOwner()) && h('a', { class: 'card tile', href }, h('strong', null, title), h('span', { class: 'small muted' }, text));
    const st = ME.stripe || {};
    return page('Configuración', null,
      !isOwner() && h('p', { class: 'notice notice--warn' }, 'Tu usuario es de equipo: la configuración del negocio solo la puede cambiar la cuenta propietaria.'),
      h('div', { class: 'grid grid-3' },
        tile('#/contenido', 'Negocio, logotipo y textos', 'Nombre del negocio, logotipo, fotos principales, textos y menú de la web.'),
        tile('#/contacto', 'Contacto y redes sociales', 'Teléfono, WhatsApp, Instagram, TikTok, dirección y SEO.'),
        tile('#/calendario', 'Horarios de trabajo', 'Días laborales, horario, descansos, vacaciones y reglas de reserva.', false),
        tile('#/servicios', 'Servicios y precios', 'Duración, depósito y si requieren revisión.'),
        tile('#/portafolio', 'Galería de tatuajes', 'Sube, ordena y clasifica tus trabajos.'),
        tile('#/promociones', 'Promociones', 'Ofertas con fechas, repetición semanal o mensual.'),
        tile('#/flash', 'Catálogo Flash', 'Diseños listos para tatuar.'),
        tile('#/politicas', 'Políticas y depósitos', 'Cancelación, condiciones del depósito, métodos de pago, FAQ y cuidados.'),
        tile('#/seguridad', 'Usuarios, seguridad y respaldos', 'Contraseña, usuarios del equipo, copias de seguridad y registro de actividad.')),
      h('section', { class: 'card', style: 'margin-top:16px' }, h('h2', null, 'Integraciones'), h('div', { class: 'list' },
        h('div', { class: 'row' }, h('div', { class: 'row__main' }, h('strong', null, 'Pagos con tarjeta (Stripe Checkout)'), h('span', { class: 'small muted' }, st.ready ? `Activo en modo ${st.mode === 'test' ? 'PRUEBA (no cobra dinero real)' : 'REAL'}` : st.reason || 'No configurado')), pill(st.ready ? 'confirmed' : 'not_configured', st.ready ? 'Configurado' : 'No configurado')),
        h('div', { class: 'row' }, h('div', { class: 'row__main' }, h('strong', null, 'Correo electrónico (SMTP)'), h('span', { class: 'small muted' }, 'Avisos a clientes, recordatorios y recuperación de contraseña.')), pill(ME.notify.email ? 'confirmed' : 'not_configured', ME.notify.email ? 'Configurado' : 'No configurado')),
        h('div', { class: 'row' }, h('div', { class: 'row__main' }, h('strong', null, 'WhatsApp Cloud API'), h('span', { class: 'small muted' }, 'Opcional.')), pill(ME.notify.whatsapp ? 'confirmed' : 'not_configured', ME.notify.whatsapp ? 'Configurado' : 'No configurado'))),
        h('p', { class: 'hint', style: 'margin-top:10px' }, 'Las claves se configuran en las variables de entorno del servidor (archivo .env o panel del hosting), nunca aquí: así no quedan expuestas en el navegador. Ver DESPLIEGUE-HOSTINGER.md.')));
  }

  // ---------- Promociones por correo ----------
  // El borrador se conserva mientras navegas por el panel (no se pierde al cambiar de sección).
  let MAIL_DRAFT = null;
  const CAMP_ST = { sending: 'Enviando…', sent: 'Enviado', partial: 'Enviado con errores', failed: 'Falló', interrupted: 'Interrumpido' };
  async function viewMailing({ query }) {
    if (!isOwner()) return page('Promociones por correo', null, h('p', { class: 'notice notice--warn' }, 'Solo la cuenta propietaria puede enviar promociones por correo.'));
    const filter = query.get('filter') || 'active';
    const [m, hist] = await Promise.all([api('/mailing?' + new URLSearchParams({ filter, q: query.get('q') || '' })), api('/campaigns')]);
    const D0 = MAIL_DRAFT || { subject: '', title: '', body: '', deadline: '', with_cta: true, cta_label: 'Reservar mi cita', cta_url: ME.siteUrl + '/#reservar' };

    // --- Formulario de la campaña ---
    const f = {
      subject: h('input', { class: 'input', maxlength: 150, placeholder: 'Ej.: 20 % en tatuajes fine line este mes', value: D0.subject }),
      title: h('input', { class: 'input', maxlength: 150, placeholder: 'Ej.: Promo de aniversario', value: D0.title }),
      body: h('textarea', { class: 'input', rows: 7, maxlength: 5000, placeholder: 'Cuenta la oferta o la novedad: qué incluye, condiciones, cupos…' }, D0.body),
      deadline: h('input', { class: 'input', type: 'date', min: ME.today, value: D0.deadline }),
      with_cta: h('input', { type: 'checkbox', checked: D0.with_cta || null }),
      cta_label: h('input', { class: 'input', maxlength: 40, value: D0.cta_label }),
      cta_url: h('input', { class: 'input', type: 'url', value: D0.cta_url }),
    };
    const ctaBox = h('div', { class: 'form', hidden: !D0.with_cta }, h('div', { class: 'field' }, h('label', null, 'Texto del botón'), f.cta_label), h('div', { class: 'field' }, h('label', null, 'Enlace del botón'), f.cta_url));
    const values = () => ({ subject: f.subject.value, title: f.title.value, body: f.body.value, deadline: f.deadline.value, with_cta: f.with_cta.checked, cta_label: f.cta_label.value, cta_url: f.cta_url.value });
    const payload = () => { const v = values(); return { ...v, cta_label: v.with_cta ? v.cta_label : '', cta_url: v.with_cta ? v.cta_url : '' }; };
    const saveDraft = () => { MAIL_DRAFT = values(); };
    Object.values(f).forEach((el) => el.addEventListener('input', saveDraft));
    f.with_cta.addEventListener('change', () => { ctaBox.hidden = !f.with_cta.checked; saveDraft(); });

    // --- Vista previa (aislada con Shadow DOM para que los estilos del correo no afecten al panel) ---
    const previewHost = h('div', { class: 'mailprev__frame' });
    const shadow = previewHost.attachShadow({ mode: 'open' });
    const previewSubject = h('div', { class: 'mailprev__subject' }, 'Escribe la promoción y pulsa "Vista previa".');
    const sizeBtns = h('div', { class: 'tabs', style: 'margin:0' },
      ...[['Computadora', ''], ['Celular', 'is-mobile']].map(([l, cls], i) => h('button', { type: 'button', class: 'tab' + (i === 0 ? ' is-active' : ''), onclick: (e) => {
        sizeBtns.querySelectorAll('.tab').forEach((b) => b.classList.remove('is-active')); e.currentTarget.classList.add('is-active');
        previewHost.classList.toggle('is-mobile', !!cls);
      } }, l)));
    async function preview(silent) {
      try {
        const p = await api('/campaigns/preview', { method: 'POST', body: payload() });
        previewSubject.replaceChildren(h('span', { class: 'dim small' }, 'Asunto: '), h('strong', null, p.subject));
        // El HTML lo genera el servidor con todo el texto escapado
        shadow.innerHTML = p.html.replace(/^[\s\S]*?<body[^>]*>/i, '<div style="background:#f4eeec">').replace(/<\/body>[\s\S]*$/i, '</div>');
        return true;
      } catch (e) { if (!silent) fail(e); return false; }
    }

    // --- Estado del envío ---
    const status = h('div', { class: 'mailstatus', hidden: true });
    const showStatus = (c) => {
      status.hidden = false;
      const done = c.sent + c.failed; const pct = c.total ? Math.round((done / c.total) * 100) : 0;
      status.className = 'mailstatus mailstatus--' + c.status;
      status.replaceChildren(
        h('strong', null, c.status === 'sending' ? `Enviando… ${done} de ${c.total}` : c.status === 'sent' ? `✓ Enviado a ${c.sent} correo${c.sent === 1 ? '' : 's'}`
          : c.status === 'partial' ? `Enviado a ${c.sent} de ${c.total}. ${c.failed} con error.` : c.status === 'interrupted' ? `Interrumpido: se enviaron ${c.sent} de ${c.total}.` : `No se pudo enviar (${c.failed} errores).`),
        h('div', { class: 'mailstatus__bar' }, h('span', { style: `width:${pct}%` })),
        c.last_error && h('div', { class: 'small' }, 'Último error: ', c.last_error));
    };
    async function follow(id) {
      const c = await api('/campaigns/' + id);
      showStatus(c);
      if (c.status === 'sending') setTimeout(() => follow(id).catch(() => {}), 1500);
      else { toast(c.status === 'sent' ? `Promoción enviada a ${c.sent} correos.` : 'El envío terminó con errores. Revisa el detalle.', c.status !== 'sent'); MAIL_DRAFT = c.status === 'sent' ? null : MAIL_DRAFT; }
    }

    const canSend = m.emailReady && m.active > 0;
    const sendBtn = h('button', { class: 'btn btn--rose', type: 'button', disabled: !canSend || null, onclick: async () => {
      if (!(await preview())) return;
      const v = payload();
      if (!(await confirmBox('¿Enviar esta promoción?', `Se enviará «${v.subject}» a ${m.active} correo${m.active === 1 ? '' : 's'}. Revisa la vista previa: una vez enviado no se puede deshacer.`, `Sí, enviar a ${m.active}`))) return;
      sendBtn.disabled = true;
      try { const c = await api('/campaigns', { method: 'POST', body: { ...v, confirm_count: m.active } }); showStatus(c); follow(c.id); }
      catch (e) { fail(e); sendBtn.disabled = false; }
    } }, `Enviar a ${m.active} correo${m.active === 1 ? '' : 's'}`);
    const testBtn = h('button', { class: 'btn', type: 'button', disabled: !m.emailReady || null, onclick: async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { const r = await api('/campaigns/test', { method: 'POST', body: payload() }); ok(`Prueba enviada a ${r.to}.`); } catch (err) { fail(err); }
      b.disabled = false;
    } }, 'Enviarme una prueba');

    const composer = h('section', { class: 'card' }, h('h2', null, 'Nueva promoción o novedad'),
      h('div', { class: 'form' },
        h('div', { class: 'field field--full' }, h('label', null, 'Asunto del correo *'), f.subject),
        h('div', { class: 'field field--full' }, h('label', null, 'Título de la promoción *'), f.title),
        h('div', { class: 'field field--full' }, h('label', null, 'Mensaje / oferta *'), f.body, h('span', { class: 'hint' }, 'Deja una línea en blanco para separar párrafos. No incluyas precios que no estén confirmados.')),
        h('div', { class: 'field' }, h('label', null, 'Fecha límite (opcional)'), f.deadline),
        h('div', { class: 'field' }, h('label', { class: 'check', style: 'margin-top:26px' }, f.with_cta, 'Incluir botón de reserva'))),
      ctaBox,
      h('div', { class: 'btns', style: 'margin-top:16px' }, h('button', { class: 'btn', type: 'button', onclick: () => preview() }, 'Vista previa'), testBtn, sendBtn),
      !m.emailReady ? h('p', { class: 'notice notice--warn', style: 'margin-top:12px' }, 'El correo (SMTP) no está configurado en el servidor: puedes preparar la promoción y ver la vista previa, pero no se enviará nada hasta configurarlo (ver DESPLIEGUE-HOSTINGER.md, sección Correo).')
        : !m.active ? h('p', { class: 'notice', style: 'margin-top:12px' }, 'Todavía no hay correos activos en la lista.') : null,
      status);

    const previewCard = h('section', { class: 'card mailprev' }, h('div', { class: 'page-head', style: 'margin-bottom:10px' }, h('h2', { style: 'margin:0' }, 'Vista previa'), sizeBtns), previewSubject, previewHost,
      h('p', { class: 'hint' }, 'Cada correo incluye la dirección del estudio y un enlace para darse de baja (obligatorio por ley en EE. UU.).'));

    // --- Lista de correos ---
    const search = h('input', { class: 'input', placeholder: 'Buscar correo o nombre', value: query.get('q') || '' });
    const go = (fl = filter) => { saveDraft(); location.hash = '#/correos?' + new URLSearchParams({ filter: fl, q: search.value }); };
    search.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    const addEmail = h('input', { class: 'input', type: 'email', placeholder: 'correo@ejemplo.com' });
    const addName = h('input', { class: 'input', placeholder: 'Nombre (opcional)', maxlength: 80 });
    const listCard = h('section', { class: 'card' }, h('h2', null, 'Lista de correos'),
      h('p', { class: 'hint' }, 'Se forma sola con los correos de quienes reservaron o consultaron. Quien se da de baja no vuelve a recibir promociones.'),
      h('div', { class: 'tabs' }, ...[['active', `Activos (${m.active})`], ['unsubscribed', `Dados de baja (${m.unsubscribed})`], ['all', `Todos (${m.total})`]].map(([v, l]) =>
        h('button', { type: 'button', class: 'tab' + (v === filter ? ' is-active' : ''), onclick: () => go(v) }, l))),
      h('div', { class: 'toolbar' }, search, h('button', { class: 'btn', type: 'button', onclick: () => go() }, 'Buscar')),
      m.list.length ? h('div', { class: 'list mail-list' }, ...m.list.map((c) => h('div', { class: 'row' },
        h('div', { class: 'row__main' }, h('strong', null, c.name || c.email), h('span', { class: 'small muted' }, `${c.email} · ${c.source === 'manual' ? 'añadido a mano' : `${c.bookings} reserva${c.bookings === 1 ? '' : 's'}`} · desde ${fmtTs(c.created_at)}`)),
        c.unsubscribed_at ? pill('cancelled', c.unsubscribed_by === 'cliente' ? 'Se dio de baja' : 'Quitado') : h('button', { class: 'btn btn--sm', type: 'button', onclick: async () => {
          if (!(await confirmBox('¿Quitar de la lista?', `${c.email} dejará de recibir promociones. Los avisos de sus citas no se ven afectados.`, 'Quitar'))) return;
          try { await api('/mailing/' + encodeURIComponent(c.email), { method: 'DELETE' }); ok('Quitado de la lista.'); saveDraft(); rerender(); } catch (e) { fail(e); }
        } }, 'Quitar')))) : h('p', { class: 'empty' }, 'No hay correos en esta vista.'),
      h('details', { class: 'mail-add' }, h('summary', null, '+ Añadir un correo a mano'),
        h('p', { class: 'hint' }, 'Solo añade personas que te pidieron recibir promociones.'),
        h('div', { class: 'toolbar' }, addEmail, addName, h('button', { class: 'btn btn--rose', type: 'button', onclick: async () => {
          try { await api('/mailing', { method: 'POST', body: { email: addEmail.value, name: addName.value } }); ok('Correo añadido.'); saveDraft(); rerender(); } catch (e) { fail(e); }
        } }, 'Añadir'))));

    const histCard = h('section', { class: 'card' }, h('h2', null, 'Historial de envíos'), hist.length ? h('div', { class: 'list' }, ...hist.map((c) => h('div', { class: 'row' },
      h('div', { class: 'row__main' }, h('strong', null, c.subject), h('span', { class: 'small muted' }, `${fmtTs(c.created_at)} · ${c.sent} de ${c.total} enviados${c.failed ? ` · ${c.failed} con error` : ''}`),
        c.last_error && h('span', { class: 'small dim' }, c.last_error)),
      pill('c-' + c.status, CAMP_ST[c.status] || c.status)))) : h('p', { class: 'empty' }, 'Aún no has enviado promociones.'));

    const view = page('Promociones por correo', null,
      h('div', { class: 'grid grid-3', style: 'margin-bottom:16px' },
        h('div', { class: 'stat' }, h('b', null, m.active), h('span', null, 'Correos activos'), h('small', { class: 'muted' }, 'Recibirán la promoción')),
        h('div', { class: 'stat' }, h('b', null, m.unsubscribed), h('span', null, 'Dados de baja')),
        h('div', { class: 'stat' }, h('b', null, hist.filter((c) => ['sent', 'partial'].includes(c.status)).length), h('span', null, 'Campañas enviadas'))),
      h('div', { class: 'grid grid-2 mail-grid' }, composer, previewCard),
      h('div', { class: 'grid grid-2', style: 'margin-top:16px' }, listCard, histCard));
    const running = hist.find((c) => c.status === 'sending');
    if (running) { showStatus(running); follow(running.id).catch(() => {}); }
    if (D0.subject || D0.title || D0.body) preview(true);
    return view;
  }

  // ---------- Pagos ----------
  async function viewPayments() {
    const d = await api('/payments');
    const totalLedger = d.ledger.reduce((s, i) => s + i.amount, 0);
    return page('Pagos', null,
      h('div', { class: 'grid grid-3', style: 'margin-bottom:16px' },
        h('div', { class: 'stat' }, h('b', null, money(totalLedger)), h('span', null, 'Cobrado (últimos 300 pagos)')),
        h('div', { class: 'stat' }, h('b', null, money(d.balances.reduce((s, b) => s + b.price_final - b.paid, 0))), h('span', null, 'Saldos pendientes')),
        h('div', { class: 'stat' }, h('b', null, d.stripe.ready ? (d.stripe.mode === 'test' ? 'Prueba' : 'Real') : 'No'), h('span', null, 'Stripe ' + (d.stripe.ready ? 'activo' : 'configurado')))),
      !d.stripe.ready && h('p', { class: 'notice', style: 'margin-bottom:16px' }, 'Pago con tarjeta desactivado: ', d.stripe.reason, '. Mientras tanto los clientes pagan por transferencia y tú verificas el pago manualmente.'),
      h('p', { class: 'notice notice--warn', style: 'margin-bottom:16px' }, 'Los pagos con Stripe se confirman solos (Stripe verifica el cobro). Las transferencias (Zelle, etc.) márcalas como verificadas solo después de confirmar en tu banco que el dinero llegó. Las capturas no confirman citas.'),
      h('section', { class: 'card' }, h('h2', null, 'Pendientes'), d.pending.length ? h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, ...['Cliente', 'Fecha', 'Hora', 'Depósito', 'Método', 'Comprobantes', 'Estado'].map((t) => h('th', null, t)))),
        h('tbody', null, ...d.pending.map((p) => h('tr', { style: 'cursor:pointer', onclick: () => { location.hash = '#/cita/' + p.id; } },
          h('td', null, h('a', { href: '#/cita/' + p.id }, p.client_name), h('div', { class: 'dim small' }, p.code)), h('td', null, fmtDate(p.date)), h('td', null, fmtTime(p.start_time)),
          h('td', null, money(p.deposit_amount)), h('td', null, p.method || '—'), h('td', null, p.proofs), h('td', null, pill(p.payment_status, PAY[p.payment_status]))))))) : h('p', { class: 'empty' }, 'No hay pagos pendientes.')),
      h('section', { class: 'card' }, h('h2', null, 'Historial de verificaciones'), d.history.length ? h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, ...['Fecha', 'Cita', 'Cambio', 'Monto', 'Método', 'Por', 'Nota'].map((t) => h('th', null, t)))),
        h('tbody', null, ...d.history.map((e) => h('tr', null, h('td', null, fmtTs(e.created_at)), h('td', null, h('a', { href: '#/cita/' + e.appointment_id }, e.client_name), h('div', { class: 'dim small' }, e.code)),
          h('td', null, e.from_status ? PAY[e.from_status] + ' → ' : '', h('strong', null, PAY[e.to_status] || e.to_status)), h('td', null, e.amount != null ? money(e.amount) : '—'), h('td', null, e.method || '—'),
          h('td', null, actorLabel(e.actor)), h('td', null, e.note || '')))))) : h('p', { class: 'empty' }, 'Sin movimientos todavía.')),
      h('section', { class: 'card' }, h('h2', null, 'Saldos pendientes'), d.balances.length ? h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, ...['Cliente', 'Cita', 'Estado', 'Precio final', 'Pagado', 'Saldo'].map((t) => h('th', null, t)))),
        h('tbody', null, ...d.balances.map((b) => h('tr', null, h('td', null, h('a', { href: '#/cita/' + b.id }, b.client_name), h('div', { class: 'dim small' }, b.code)),
          h('td', null, b.date ? fmtDate(b.date) : 'Sin fecha'), h('td', null, pill(b.status, ST[b.status])), h('td', null, money(b.price_final)), h('td', null, money(b.paid)), h('td', null, h('strong', null, money(b.price_final - b.paid)))))))) : h('p', { class: 'empty' }, 'No hay saldos pendientes.')),
      h('section', { class: 'card' }, h('h2', null, 'Registro de pagos y depósitos'), d.ledger.length ? h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, ...['Fecha', 'Cliente', 'Concepto', 'Método', 'Monto', 'Referencia'].map((t) => h('th', null, t)))),
        h('tbody', null, ...d.ledger.map((i) => h('tr', null, h('td', null, fmtTs(i.created_at)), h('td', null, i.appointment_id ? h('a', { href: '#/cita/' + i.appointment_id }, i.client_name || '—') : '—', h('div', { class: 'dim small' }, i.code || '')),
          h('td', null, i.concept, ' ', h('span', { class: 'dim small' }, i.kind === 'deposit' ? '(depósito)' : '(pago)')), h('td', null, i.method || '—'), h('td', null, money(i.amount)), h('td', { class: 'dim small' }, i.reference || '—')))))) : h('p', { class: 'empty' }, 'Aún no hay pagos registrados.')));
  }

  // ---------- Calendario, horario y bloqueos ----------
  let calMonth = null; let calSel = null;
  async function viewCalendar({ query } = {}) {
    const view = query?.get('view') || 'month';
    if (view === 'week' || view === 'day') return viewCalendarRange(view, query.get('date'));
    calMonth = calMonth || todayStr().slice(0, 7);
    const [cal, sch] = await Promise.all([api('/calendar?month=' + calMonth), api('/schedule')]);
    const [y, m] = calMonth.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const nDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const title = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('es-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const shift = (n) => { const d = new Date(Date.UTC(y, m - 1 + n, 1)); calMonth = d.toISOString().slice(0, 7); rerender(); };
    const grid = h('div', { class: 'acal' }, ...['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'].map((d) => h('div', { class: 'acal__dow' }, d)));
    for (let i = 0; i < first; i++) grid.append(h('div', { class: 'acal__day is-empty' }));
    for (let d = 1; d <= nDays; d++) {
      const date = `${calMonth}-${String(d).padStart(2, '0')}`;
      const appts = cal.appointments.filter((a) => a.date === date);
      const blocks = cal.blocks.filter((b) => b.date === date);
      const off = !sch.schedule[new Date(date + 'T00:00:00Z').getUTCDay()]?.enabled;
      grid.append(h('button', { type: 'button', class: `acal__day${date === todayStr() ? ' is-today' : ''}${date === calSel ? ' is-sel' : ''}${blocks.some((b) => !b.start_time) ? ' is-blocked' : ''}${off ? ' is-off' : ''}`, onclick: () => { calSel = date; rerender(); } },
        h('b', null, d), appts.length ? h('span', { class: 'cnt' }, `${appts.length} cita${appts.length > 1 ? 's' : ''}`) : null,
        ...appts.slice(0, 3).map((a) => h('span', { class: 'acal__chip' + (a.status === 'confirmed' || a.status === 'completed' ? '' : ' w') }, `${fmtTime(a.start_time)} ${a.client_name.split(' ')[0]}`)),
        appts.length > 3 && h('span', { class: 'dim', style: 'font-size:.65rem' }, `+${appts.length - 3}`),
        blocks.length > 0 && h('span', { style: 'font-size:.62rem;color:var(--bad)' }, blocks.some((b) => !b.start_time) ? 'Bloqueado' : 'Bloqueo parcial')));
    }
    let dayPanel = h('p', { class: 'muted' }, 'Toca un día para ver sus citas y bloquearlo.');
    if (calSel && calSel.startsWith(calMonth)) {
      const appts = cal.appointments.filter((a) => a.date === calSel);
      const blocks = cal.blocks.filter((b) => b.date === calSel);
      dayPanel = h('div', null, h('h2', null, fmtDate(calSel, { weekday: 'long', day: 'numeric', month: 'long' })),
        listOrEmpty(appts, (a) => apptRow(a, { showDate: false }), 'Sin citas este día.'),
        h('h3', { style: 'margin-top:16px' }, 'Bloqueos'),
        blocks.length ? h('div', { class: 'list' }, ...blocks.map((b) => h('div', { class: 'row' }, h('div', { class: 'row__main' }, h('strong', null, b.start_time ? `${fmtTime(b.start_time)} – ${fmtTime(b.end_time)}` : 'Día completo'), h('span', { class: 'small muted' }, b.reason || 'Sin motivo')),
          h('button', { class: 'btn btn--sm btn--danger', onclick: async () => { await api('/blocks/' + b.id, { method: 'DELETE' }); ok('Bloqueo eliminado.'); rerender(); } }, 'Quitar')))) : h('p', { class: 'dim small' }, 'Ningún bloqueo.'),
        h('div', { class: 'btns', style: 'margin-top:12px' }, h('button', { class: 'btn btn--rose', onclick: () => blockModal(calSel) }, 'Bloquear día u horas')));
    }
    const schedForm = h('div', { class: 'sched' }, h('span', { class: 'lbl' }, 'Día'), h('span', { class: 'lbl' }, 'Activo'), h('span', { class: 'lbl' }, 'Desde'), h('span', { class: 'lbl' }, 'Hasta'), h('span', { class: 'lbl' }, 'Descanso desde'), h('span', { class: 'lbl' }, 'Descanso hasta'),
      ...[1, 2, 3, 4, 5, 6, 0].flatMap((d) => { const s = sch.schedule[d] || {}; return [h('span', null, DOW[d]), h('input', { type: 'checkbox', 'data-d': d, 'data-k': 'enabled', checked: !!s.enabled, style: 'width:22px;height:22px;accent-color:var(--rose)' }),
        h('input', { class: 'input', type: 'time', 'data-d': d, 'data-k': 'start', value: s.start || '' }), h('input', { class: 'input', type: 'time', 'data-d': d, 'data-k': 'end', value: s.end || '' }),
        h('input', { class: 'input', type: 'time', 'data-d': d, 'data-k': 'breakStart', value: s.breakStart || '' }), h('input', { class: 'input', type: 'time', 'data-d': d, 'data-k': 'breakEnd', value: s.breakEnd || '' })]; }));
    const bfields = [
      { name: 'slotInterval', label: 'Intervalo entre horarios (min)', type: 'number' }, { name: 'holdMinutes', label: 'Bloqueo temporal al reservar (min)', type: 'number' },
      { name: 'minNoticeHours', label: 'Anticipación mínima (horas)', type: 'number' }, { name: 'maxDaysAhead', label: 'Reservar hasta (días adelante)', type: 'number' }];
    const bform = buildForm(bfields, sch.booking);
    const saveSched = h('button', { class: 'btn btn--rose', onclick: async () => {
      const schedule = {};
      for (let d = 0; d < 7; d++) schedule[d] = { enabled: $(`[data-d="${d}"][data-k="enabled"]`, schedForm).checked, start: $(`[data-d="${d}"][data-k="start"]`, schedForm).value, end: $(`[data-d="${d}"][data-k="end"]`, schedForm).value,
        breakStart: $(`[data-d="${d}"][data-k="breakStart"]`, schedForm).value, breakEnd: $(`[data-d="${d}"][data-k="breakEnd"]`, schedForm).value };
      try { await api('/schedule', { method: 'PUT', body: { schedule, booking: readForm(bform, bfields).obj } }); ok('Horario guardado. El calendario público ya está actualizado.'); rerender(); } catch (e) { fail(e); }
    } }, 'Guardar horario');
    return page('Calendario y horario', [calViews('month', calSel || todayStr()), h('button', { class: 'btn btn--rose', onclick: () => blockModal(calSel || todayStr()) }, 'Bloquear días o vacaciones')],
      h('div', { class: 'grid grid-2' },
        h('section', { class: 'card' }, h('div', { class: 'page-head', style: 'margin-bottom:10px' }, h('button', { class: 'btn btn--sm', onclick: () => shift(-1) }, '‹'), h('h2', { style: 'margin:0' }, title.charAt(0).toUpperCase() + title.slice(1)), h('button', { class: 'btn btn--sm', onclick: () => shift(1) }, '›')), grid,
          h('p', { class: 'hint', style: 'margin-top:8px' }, 'Los días atenuados están fuera de tu horario laboral. Rayado = día bloqueado.')),
        h('section', { class: 'card' }, dayPanel)),
      h('div', { class: 'grid grid-2', style: 'margin-top:16px' },
        h('section', { class: 'card' }, h('h2', null, 'Horario de trabajo'), h('p', { class: 'hint' }, 'Los clientes solo ven horarios dentro de estos rangos. El descanso diario (ej. almuerzo) queda bloqueado automáticamente. Para vacaciones o días libres usa "Bloquear días". La duración de cada sesión se define en Servicios o en el presupuesto.'), h('div', { class: 'table-wrap' }, schedForm)),
        h('section', { class: 'card' }, h('h2', null, 'Reglas de reserva'), bform, h('div', { class: 'btns', style: 'justify-content:flex-end;margin-top:14px' }, saveSched))));
  }
  // Selector Mes / Semana / Día
  function calViews(cur, date) {
    const b = (v, l) => h('a', { class: 'tab' + (cur === v ? ' is-active' : ''), href: '#/calendario?view=' + v + (date ? '&date=' + date : '') }, l);
    return h('div', { class: 'tabs', style: 'margin:0' }, b('day', 'Día'), b('week', 'Semana'), b('month', 'Mes'));
  }
  const addDaysStr = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const toMinutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  async function viewCalendarRange(view, dateParam) {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dateParam || '') ? dateParam : (calSel || todayStr());
    const dow = new Date(date + 'T12:00:00Z').getUTCDay();
    const from = view === 'week' ? addDaysStr(date, -((dow + 6) % 7)) : date; // semana de lunes a domingo
    const to = view === 'week' ? addDaysStr(from, 6) : date;
    const cal = await api(`/calendar?from=${from}&to=${to}`);
    const days = []; for (let d = from; d <= to; d = addDaysStr(d, 1)) days.push(d);
    // Rango horario mostrado: el más amplio del horario laboral (o 9:00–20:00)
    let minH = 24; let maxH = 0;
    for (const d of days) { const s = cal.schedule[new Date(d + 'T12:00:00Z').getUTCDay()]; if (s?.enabled && s.start && s.end) { minH = Math.min(minH, Math.floor(toMinutes(s.start) / 60)); maxH = Math.max(maxH, Math.ceil(toMinutes(s.end) / 60)); } }
    for (const a of cal.appointments) { minH = Math.min(minH, Math.floor(toMinutes(a.start_time) / 60)); maxH = Math.max(maxH, Math.ceil(toMinutes(a.end_time) / 60)); }
    if (minH >= maxH) { minH = 9; maxH = 20; }
    const HPX = 56; // alto de una hora
    const top = (t) => ((toMinutes(t) - minH * 60) / 60) * HPX;
    const col = (d) => {
      const s = cal.schedule[new Date(d + 'T12:00:00Z').getUTCDay()] || {};
      const blocks = cal.blocks.filter((b) => b.date === d);
      const kids = [];
      if (!s.enabled) kids.push(h('div', { class: 'tg__off' }, 'Día libre'));
      if (s.enabled && s.breakStart && s.breakEnd) kids.push(h('div', { class: 'tg__block', style: `top:${top(s.breakStart)}px;height:${top(s.breakEnd) - top(s.breakStart)}px` }, 'Descanso'));
      for (const b of blocks) kids.push(b.start_time ? h('div', { class: 'tg__block', style: `top:${top(b.start_time)}px;height:${top(b.end_time) - top(b.start_time)}px` }, b.reason || 'Bloqueado') : h('div', { class: 'tg__off is-blocked' }, 'Bloqueado' + (b.reason ? ': ' + b.reason : '')));
      for (const a of cal.appointments.filter((x) => x.date === d)) {
        kids.push(h('a', { class: 'tg__ev' + (a.status === 'confirmed' || a.status === 'completed' ? '' : ' is-pending'), href: '#/cita/' + a.id, style: `top:${top(a.start_time)}px;height:${Math.max(22, top(a.end_time) - top(a.start_time) - 2)}px` },
          h('strong', null, `${fmtTime(a.start_time)} ${a.client_name}`), h('span', null, ST[a.status])));
      }
      return h('div', { class: 'tg__col' + (d === todayStr() ? ' is-today' : '') }, h('a', { class: 'tg__head', href: '#/calendario?view=day&date=' + d }, fmtDate(d, view === 'week' ? { weekday: 'short', day: 'numeric' } : { weekday: 'long', day: 'numeric', month: 'long' })),
        h('div', { class: 'tg__body', style: `height:${(maxH - minH) * HPX}px` }, ...Array.from({ length: maxH - minH }, (_, i) => h('div', { class: 'tg__line', style: `top:${i * HPX}px` })), ...kids));
    };
    const hours = h('div', { class: 'tg__hours' }, h('div', { class: 'tg__head' }, ''), h('div', { class: 'tg__body', style: `height:${(maxH - minH) * HPX}px` },
      ...Array.from({ length: maxH - minH }, (_, i) => h('span', { style: `top:${i * HPX}px` }, fmtTime(String(minH + i).padStart(2, '0') + ':00')))));
    const step = view === 'week' ? 7 : 1;
    const nav = (n) => { calSel = addDaysStr(date, n * step); location.hash = `#/calendario?view=${view}&date=${calSel}`; };
    const title = view === 'week' ? `${fmtDate(from, { day: 'numeric', month: 'short' })} – ${fmtDate(to, { day: 'numeric', month: 'short', year: 'numeric' })}` : fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const n = cal.appointments.length;
    return page('Calendario', [calViews(view, date), h('button', { class: 'btn btn--rose', onclick: () => blockModal(date) }, 'Bloquear')],
      h('section', { class: 'card' }, h('div', { class: 'page-head', style: 'margin-bottom:10px' }, h('button', { class: 'btn btn--sm', onclick: () => nav(-1) }, '‹'),
        h('h2', { style: 'margin:0;text-transform:capitalize' }, title), h('div', { class: 'btns' }, h('button', { class: 'btn btn--sm', onclick: () => { calSel = todayStr(); location.hash = `#/calendario?view=${view}&date=${calSel}`; } }, 'Hoy'), h('button', { class: 'btn btn--sm', onclick: () => nav(1) }, '›'))),
        h('p', { class: 'hint' }, `${n} cita${n === 1 ? '' : 's'} en este periodo. Verde = confirmada · Ámbar = pendiente (horario apartado). Toca una cita para abrirla.`),
        h('div', { class: 'tg-wrap' }, h('div', { class: 'tg tg--' + view }, hours, ...days.map(col)))),
      h('p', { class: 'hint', style: 'margin-top:12px' }, 'El horario de trabajo, descansos y reglas de reserva se editan en la vista "Mes".'));
  }

  function blockModal(date) {
    const fields = [{ name: 'date', label: 'Desde', type: 'date' }, { name: 'until', label: 'Hasta (opcional, para varios días)', type: 'date' },
      { name: 'full_day', label: 'Día completo', type: 'check', default: true, full: true }, { name: 'start_time', label: 'Hora inicio', type: 'time' }, { name: 'end_time', label: 'Hora fin', type: 'time' },
      { name: 'reason', label: 'Motivo (privado)', full: true, placeholder: 'Vacaciones, evento, descanso…' }];
    openModal(h('h2', null, 'Bloquear horario'), buildForm(fields, { date }, { submitLabel: 'Bloquear', onSubmit: async ({ obj }) => {
      const r = await api('/blocks', { method: 'POST', body: obj }); closeModal();
      ok(`Bloqueo guardado (${r.created} día${r.created > 1 ? 's' : ''}).`);
      if (r.conflicts.length) openModal(h('h2', null, 'Atención: hay citas en ese rango'), h('p', { class: 'muted' }, 'El bloqueo no cancela citas existentes. Revísalas:'), h('ul', null, ...r.conflicts.map((c) => h('li', null, `${c.code} · ${fmtDate(c.date)} ${fmtTime(c.start_time)}`))));
      rerender();
    } }));
  }

  // ---------- Clientes ----------
  async function viewClients({ query }) {
    const qs = new URLSearchParams({ q: query.get('q') || '', filter: query.get('filter') || '' });
    const rows = await api('/clients?' + qs);
    const search = h('input', { class: 'input', placeholder: 'Buscar por nombre, teléfono o correo', value: query.get('q') || '' });
    const go = (filter = qs.get('filter')) => { location.hash = '#/clientes?' + new URLSearchParams({ q: search.value, filter }); };
    search.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    const filters = [['', 'Todos'], ['upcoming', 'Con cita próxima'], ['balance', 'Con saldo pendiente'], ['recurring', 'Recurrentes (2+ sesiones)'], ['new', 'Sin sesiones completadas']];
    return page('Clientes', h('a', { class: 'btn', href: '/api/admin/clients.csv?' + qs, download: '' }, 'Exportar CSV'),
      h('div', { class: 'tabs' }, ...filters.map(([v, l]) => h('button', { type: 'button', class: 'tab' + (v === qs.get('filter') ? ' is-active' : ''), onclick: () => go(v) }, l))),
      h('div', { class: 'toolbar' }, search, h('button', { class: 'btn', onclick: () => go() }, 'Buscar')),
      h('p', { class: 'hint' }, `${rows.length} cliente${rows.length === 1 ? '' : 's'}. La exportación CSV respeta la búsqueda y el filtro.`),
      rows.length ? h('div', { class: 'card table-wrap' }, h('table', null, h('thead', null, h('tr', null, ...['Cliente', 'Contacto', 'Solicitudes', 'Sesiones', 'Pagado', 'Saldo', 'Última cita'].map((t) => h('th', null, t)))),
        h('tbody', null, ...rows.map((c) => h('tr', { style: 'cursor:pointer', onclick: () => { location.hash = '#/cliente/' + c.key; } },
          h('td', null, h('a', { href: '#/cliente/' + c.key }, c.name), c.notes ? h('div', { class: 'dim small' }, '📝 ' + c.notes.slice(0, 50)) : null),
          h('td', null, c.phone, h('div', { class: 'dim small' }, c.email || '—')), h('td', null, c.total), h('td', null, c.completed),
          h('td', null, money(c.paid)), h('td', null, c.balance > 0 ? h('strong', null, money(c.balance)) : '—'), h('td', null, c.last_date ? fmtDate(c.last_date) : '—')))))) : h('p', { class: 'empty' }, 'No hay clientes con estos filtros.'));
  }

  async function viewClient({ id }) {
    const c = await api('/clients/' + id);
    const notes = h('textarea', { class: 'input', rows: 5, maxlength: 5000, placeholder: 'Alergias, preferencias, piel, historial… (solo visible en el panel)' }, c.notes || '');
    const digits = String(c.phone || '').replace(/\D/g, '');
    return page(c.name, h('a', { class: 'btn', href: '#/clientes' }, '← Clientes'),
      h('div', { class: 'grid grid-4' },
        h('div', { class: 'stat' }, h('b', null, c.total), h('span', null, 'Solicitudes')), h('div', { class: 'stat' }, h('b', null, c.completed), h('span', null, 'Sesiones completadas')),
        h('div', { class: 'stat' }, h('b', null, money(c.paid)), h('span', null, 'Pagos realizados')), h('div', { class: 'stat' + (c.balance > 0 ? ' is-alert' : '') }, h('b', null, money(c.balance)), h('span', null, 'Saldo pendiente'))),
      h('div', { class: 'grid grid-2', style: 'margin-top:16px' },
        h('section', { class: 'card' }, h('h2', null, 'Contacto'), h('dl', { class: 'kv' },
          h('dt', null, 'Teléfono'), h('dd', null, c.phone ? h('a', { href: 'tel:' + c.phone }, c.phone) : '—'),
          h('dt', null, 'Correo'), h('dd', null, c.email ? h('a', { href: 'mailto:' + c.email }, c.email) : '—'),
          h('dt', null, 'Cliente desde'), h('dd', null, fmtTs(c.first)), h('dt', null, 'Próximas citas'), h('dd', null, c.upcoming)),
          digits && h('div', { class: 'btns', style: 'margin-top:12px' }, h('a', { class: 'btn btn--ok', href: `https://wa.me/${digits.length === 10 ? '1' + digits : digits}`, target: '_blank', rel: 'noopener' }, 'WhatsApp'))),
        h('section', { class: 'card' }, h('h2', null, 'Notas privadas'), notes, h('div', { class: 'btns', style: 'justify-content:flex-end;margin-top:10px' },
          h('button', { class: 'btn btn--rose', onclick: async () => { try { await api(`/clients/${id}/notes`, { method: 'PUT', body: { notes: notes.value } }); ok('Notas guardadas.'); } catch (e) { fail(e); } } }, 'Guardar notas')))),
      h('section', { class: 'card', style: 'margin-top:16px' }, h('h2', null, 'Historial de citas'), listOrEmpty(c.appointments, apptRow, 'Sin citas.')),
      h('div', { class: 'grid grid-2', style: 'margin-top:16px' },
        h('section', { class: 'card' }, h('h2', null, 'Diseños anteriores'), c.designs.length ? h('div', { class: 'files' }, ...c.designs.map((d) => h('div', { class: 'dcard' }, designThumb(d), h('div', { class: 'small' }, h('a', { href: '#/cita/' + d.appointment_id }, d.code), ' · ', DST[d.status])))) : h('p', { class: 'dim small' }, 'Sin diseños.')),
        h('section', { class: 'card' }, h('h2', null, 'Pagos realizados'), c.payments.length ? h('ul', { class: 'timeline' }, ...c.payments.map((p) => h('li', null, h('strong', null, money(p.amount)), ` · ${p.concept} · ${p.method || '—'} · ${fmtTs(p.created_at)} · `, h('a', { href: '#/cita/' + p.appointment_id }, p.code)))) : h('p', { class: 'dim small' }, 'Sin pagos.'))));
  }

  // ---------- CRUD genérico ----------
  function crudPage({ title, entity, fields, intro, card, defaults = {}, multiNew = false, canDelete = true, canCreate = true, extraTop }) {
    return async () => {
      const rows = await api('/c/' + entity);
      const edit = (row) => {
        const isNew = !row;
        openModal(h('h2', null, isNew ? 'Nuevo' : 'Editar'), buildForm(fields, row || defaults, { submitLabel: isNew ? 'Crear' : 'Guardar', onSubmit: async ({ fd }) => {
          await api(`/c/${entity}${isNew ? '' : '/' + row.id}`, { method: isNew ? 'POST' : 'PUT', form: fd }); closeModal(); ok(); rerender();
        } }));
      };
      const move = async (i, d) => { const ids = rows.map((r) => r.id); const j = i + d; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; await api(`/c/${entity}/reorder`, { method: 'POST', body: { ids } }); rerender(); };
      const del = async (row) => {
        if (!(await confirmBox('¿Eliminar?', 'Esta acción no se puede deshacer.', 'Eliminar'))) return;
        try { await api(`/c/${entity}/${row.id}`, { method: 'DELETE' }); ok('Eliminado.'); rerender(); }
        catch (e) { if (/Muévelas|confirma/.test(e.message) && (await confirmBox('La categoría tiene fotos', e.message, 'Eliminar igualmente'))) { await api(`/c/${entity}/${row.id}?force=1`, { method: 'DELETE' }); rerender(); } else fail(e); }
      };
      return page(title, canCreate && h('button', { class: 'btn btn--rose', onclick: () => edit(null) }, multiNew ? '+ Subir fotos' : '+ Nuevo'), intro && h('p', { class: 'muted', style: 'margin-top:-6px' }, intro), extraTop,
        rows.length ? h('div', { class: 'list' }, ...rows.map((row, i) => h('div', { class: 'row' }, ...card(row),
          h('div', { class: 'btns' }, h('button', { class: 'btn btn--sm', title: 'Subir', onclick: () => move(i, -1), disabled: i === 0 }, '↑'), h('button', { class: 'btn btn--sm', title: 'Bajar', onclick: () => move(i, 1), disabled: i === rows.length - 1 }, '↓'),
            h('button', { class: 'btn btn--sm', onclick: () => edit(row) }, 'Editar'), canDelete && h('button', { class: 'btn btn--sm btn--danger', onclick: () => del(row) }, 'Eliminar'))))) : h('p', { class: 'empty' }, 'Todavía no hay elementos.'));
    };
  }

  const promoFields = [
    { name: 'title', label: 'Título', required: true, full: true }, { name: 'badge', label: 'Etiqueta', placeholder: 'Promo del mes, Curso…' },
    { name: 'active', label: 'Activa (visible cuando esté vigente)', type: 'check', default: true },
    { name: 'price_before', label: 'Precio anterior', type: 'money' }, { name: 'price_promo', label: 'Precio promocional', type: 'money' },
    { name: 'starts_on', label: 'Fecha de inicio', type: 'date', hint: 'Vacío = desde hoy' }, { name: 'ends_on', label: 'Fecha de vencimiento', type: 'date', hint: 'Al pasar esta fecha desaparece sola' },
    { name: 'recurrence', label: 'Repetición', type: 'select', options: [['none', 'Todos los días del periodo'], ['weekly', 'Semanal (días de la semana)'], ['monthly', 'Mensual (días del mes)']] },
    { name: 'bookable', label: 'Se puede reservar online', type: 'check', default: true },
    { name: 'recurrence_days', label: 'Días de la semana (si es semanal)', type: 'days' },
    { name: 'recurrence_days_m', label: 'Días del mes (si es mensual)', type: 'days', monthly: true },
    { name: 'description', label: 'Descripción', type: 'textarea' }, { name: 'designs', label: 'Diseños o tatuajes que participan', type: 'textarea' },
    { name: 'conditions', label: 'Condiciones particulares', type: 'textarea' }, { name: 'image', label: 'Imagen', type: 'image' }, { name: 'sort', label: 'Orden', type: 'number' },
  ];
  async function viewPromotions() {
    const today = todayStr();
    const state = (p) => { if (!p.active) return ['cancelled', 'Desactivada']; if (p.ends_on && p.ends_on < today) return ['no_show', 'Vencida']; if (p.starts_on && p.starts_on > today) return ['awaiting_deposit', 'Próxima']; return ['confirmed', 'Vigente']; };
    const rows = await api('/c/promotions');
    const edit = (row) => {
      const vals = row ? { ...row, recurrence_days_m: row.recurrence === 'monthly' ? row.recurrence_days : [], recurrence_days: row.recurrence === 'weekly' ? row.recurrence_days : [] } : { active: 1, bookable: 1, recurrence: 'none' };
      openModal(h('h2', null, row ? 'Editar promoción' : 'Nueva promoción'), buildForm(promoFields, vals, { submitLabel: 'Guardar', onSubmit: async ({ obj, fd }) => {
        const days = obj.recurrence === 'monthly' ? obj.recurrence_days_m : obj.recurrence === 'weekly' ? obj.recurrence_days : [];
        if (obj.recurrence !== 'none' && !days.length) throw new Error('Elige al menos un día para la repetición.');
        fd.set('recurrence_days', JSON.stringify(days)); fd.delete('recurrence_days_m');
        await api(`/c/promotions${row ? '/' + row.id : ''}`, { method: row ? 'PUT' : 'POST', form: fd }); closeModal(); ok(); rerender();
      } }));
    };
    const del = async (row) => { if (await confirmBox('¿Eliminar promoción?', row.title, 'Eliminar')) { await api('/c/promotions/' + row.id, { method: 'DELETE' }); ok('Eliminada.'); rerender(); } };
    const toggle = async (row) => { const fd = new FormData(); fd.append('active', row.active ? '0' : '1'); await api('/c/promotions/' + row.id, { method: 'PUT', form: fd }); ok(row.active ? 'Desactivada.' : 'Activada.'); rerender(); };
    return page('Promociones', h('button', { class: 'btn btn--rose', onclick: () => edit(null) }, '+ Nueva promoción'),
      h('p', { class: 'muted', style: 'margin-top:-6px' }, 'Las promociones vigentes aparecen solas en la página principal y desaparecen al vencer. Las programadas a futuro se muestran en "Próximamente".'),
      rows.length ? h('div', { class: 'list' }, ...rows.map((p) => h('div', { class: 'row' }, p.image ? h('img', { class: 'thumb', src: p.image, alt: '' }) : null,
        h('div', { class: 'row__main' }, h('strong', null, p.title), h('span', { class: 'small muted' }, [p.price_promo != null && money(p.price_promo), p.starts_on && 'desde ' + fmtDate(p.starts_on), p.ends_on && 'hasta ' + fmtDate(p.ends_on), p.recurrence !== 'none' && (p.recurrence === 'weekly' ? 'semanal' : 'mensual')].filter(Boolean).join(' · '))),
        pill(...state(p)), h('div', { class: 'btns' }, h('button', { class: 'btn btn--sm', onclick: () => toggle(p) }, p.active ? 'Desactivar' : 'Activar'), h('button', { class: 'btn btn--sm', onclick: () => edit(p) }, 'Editar'), h('button', { class: 'btn btn--sm btn--danger', onclick: () => del(p) }, 'Eliminar'))))) : h('p', { class: 'empty' }, 'Sin promociones.'));
  }

  async function viewPortfolio() {
    const cats = await api('/c/categories');
    const catOpts = [['', 'Sin categoría'], ...cats.map((c) => [c.id, c.name])];
    const catsNode = h('section', { class: 'card', style: 'margin-bottom:16px' }, h('h2', null, 'Categorías'),
      h('div', { class: 'btns' }, ...cats.map((c, i) => h('span', { class: 'row', style: 'padding:6px 10px;gap:6px' }, c.name,
        h('button', { class: 'btn btn--sm', title: 'Subir', disabled: i === 0, onclick: async () => { const ids = cats.map((x) => x.id); [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; await api('/c/categories/reorder', { method: 'POST', body: { ids } }); rerender(); } }, '←'),
        h('button', { class: 'btn btn--sm', onclick: () => openModal(h('h2', null, 'Renombrar categoría'), buildForm([{ name: 'name', label: 'Nombre', required: true, full: true }], c, { onSubmit: async ({ fd }) => { await api('/c/categories/' + c.id, { method: 'PUT', form: fd }); closeModal(); ok(); rerender(); } })) }, '✎'),
        h('button', { class: 'btn btn--sm btn--danger', onclick: async () => {
          if (!(await confirmBox('¿Eliminar categoría?', c.name, 'Eliminar'))) return;
          try { await api('/c/categories/' + c.id, { method: 'DELETE' }); rerender(); }
          catch (e) { if (await confirmBox('La categoría tiene fotos', e.message, 'Eliminar y dejarlas sin categoría')) { await api(`/c/categories/${c.id}?force=1`, { method: 'DELETE' }); rerender(); } }
        } }, '×'))),
        h('button', { class: 'btn btn--sm btn--rose', onclick: () => openModal(h('h2', null, 'Nueva categoría'), buildForm([{ name: 'name', label: 'Nombre', required: true, full: true }], {}, { onSubmit: async ({ fd }) => { await api('/c/categories', { method: 'POST', form: fd }); closeModal(); ok(); rerender(); } })) }, '+ Categoría')));
    return crudPage({
      title: 'Portafolio', entity: 'portfolio', multiNew: true, extraTop: catsNode,
      intro: 'Sube varias fotos a la vez. Se optimizan automáticamente (sin datos de ubicación) para que la web cargue rápido.',
      fields: [{ name: 'image', label: 'Fotos', type: 'image', multiple: true }, { name: 'title', label: 'Título / descripción corta' }, { name: 'category_id', label: 'Categoría', type: 'select', options: catOpts }, { name: 'featured', label: 'Destacada', type: 'check' }],
      card: (r) => [h('img', { class: 'thumb', src: r.thumb, alt: '' }), h('div', { class: 'row__main' }, h('strong', null, r.title || 'Sin título'), h('span', { class: 'small muted' }, cats.find((c) => c.id === r.category_id)?.name || 'Sin categoría'))],
    })();
  }

  const viewFlash = crudPage({
    title: 'Catálogo Flash', entity: 'flash', defaults: { active: 1, exclusive: 1, status: 'available' },
    intro: 'Los diseños exclusivos pasan a "Reservado" automáticamente cuando confirmas la cita (al verificar el pago). Si la cita se cancela, vuelven a estar disponibles.',
    fields: [{ name: 'name', label: 'Nombre o referencia', required: true }, { name: 'size', label: 'Tamaño aproximado' }, { name: 'price', label: 'Precio', type: 'money' }, { name: 'promo_price', label: 'Precio promocional', type: 'money' },
      { name: 'status', label: 'Estado', type: 'select', options: [['available', 'Disponible'], ['reserved', 'Reservado']] }, { name: 'exclusive', label: 'Diseño exclusivo (se tatúa una sola vez)', type: 'check', default: true },
      { name: 'active', label: 'Visible en la web', type: 'check', default: true }, { name: 'image', label: 'Imagen', type: 'image' }],
    card: (r) => [r.thumb ? h('img', { class: 'thumb', src: r.thumb, alt: '' }) : null, h('div', { class: 'row__main' }, h('strong', null, r.name), h('span', { class: 'small muted' }, [money(r.promo_price ?? r.price), r.size, r.exclusive ? 'Exclusivo' : '', r.active ? '' : 'Oculto'].filter(Boolean).join(' · '))), pill(r.status === 'available' ? 'confirmed' : 'no_show', r.status === 'available' ? 'Disponible' : 'Reservado')],
  });

  const viewServices = crudPage({
    title: 'Servicios y depósitos', entity: 'services', canDelete: false, canCreate: false,
    intro: 'Define la duración y el depósito de cada servicio. Depósito vacío = "por confirmar" (la reserva queda en revisión y tú indicas el monto). 0 = sin depósito.',
    fields: [{ name: 'name', label: 'Nombre', required: true }, { name: 'duration_minutes', label: 'Duración (min)', type: 'number' }, { name: 'deposit_amount', label: 'Depósito', type: 'money' },
      { name: 'requires_review', label: 'Requiere revisión antes de dar fecha', type: 'check' }, { name: 'active', label: 'Visible al reservar', type: 'check', default: true }, { name: 'description', label: 'Descripción', type: 'textarea' }],
    card: (r) => [h('div', { class: 'row__main' }, h('strong', null, r.name), h('span', { class: 'small muted' }, `${r.duration_minutes} min · Depósito: ${r.deposit_amount == null ? 'por confirmar' : money(r.deposit_amount)}${r.requires_review ? ' · Revisión previa' : ''}${r.active ? '' : ' · Oculto'}`))],
  });

  // ---------- Contenido ----------
  async function viewContent() {
    const s = await api('/settings');
    const siteFields = [
      { name: 'brandName', label: 'Nombre del negocio / artista' }, { name: 'studioName', label: 'Estudio' },
      { name: 'heroEyebrow', label: 'Texto pequeño sobre el título' }, { name: 'heroTitle', label: 'Título principal' }, { name: 'heroSubtitle', label: 'Subtítulo' },
      { name: 'heroPhrase', label: 'Frase comercial', type: 'textarea', rows: 2 }, { name: 'ctaExplore', label: 'Botón 1 (trabajos)' }, { name: 'ctaBook', label: 'Botón 2 (reservar)' },
      { name: 'promoTitle', label: 'Título de la sección de promociones' }, { name: 'aboutTitle', label: 'Título "Sobre mí"' }, { name: 'aboutText', label: 'Texto "Sobre mí"', type: 'textarea' },
      { name: 'customTitle', label: 'Título de diseño personalizado' }, { name: 'customText', label: 'Texto de diseño personalizado', type: 'textarea' }];
    const imgCard = (slot, label, src) => {
      const inp = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', class: 'input' });
      const img = h('img', { class: 'preview', src: src || '', alt: '' });
      return h('div', { class: 'field' }, h('label', null, label), img, inp, h('button', { class: 'btn btn--sm', onclick: async () => {
        if (!inp.files[0]) return toast('Selecciona una imagen.', true);
        const fd = new FormData(); fd.append('image', inp.files[0]);
        try { const r = await api('/settings/image/' + slot, { method: 'POST', form: fd }); img.src = r.image; ok('Imagen actualizada.'); } catch (e) { fail(e); }
      } }, 'Subir'));
    };
    // Editor del menú
    let nav = s.nav.map((n) => ({ ...n }));
    const navBox = h('div', { class: 'list' });
    const drawNav = () => navBox.replaceChildren(...nav.map((n, i) => h('div', { class: 'row' },
      h('input', { class: 'input', style: 'flex:1;min-width:120px', value: n.label, oninput: (e) => { n.label = e.target.value; } }),
      h('input', { class: 'input', style: 'flex:1;min-width:120px', value: n.href, oninput: (e) => { n.href = e.target.value; } }),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: n.visible, onchange: (e) => { n.visible = e.target.checked; } }), 'Visible'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: n.highlight, onchange: (e) => { n.highlight = e.target.checked; } }), 'Destacar'),
      h('button', { class: 'btn btn--sm', disabled: i === 0, onclick: () => { [nav[i - 1], nav[i]] = [nav[i], nav[i - 1]]; drawNav(); } }, '↑'),
      h('button', { class: 'btn btn--sm btn--danger', onclick: () => { nav.splice(i, 1); drawNav(); } }, '×'))));
    drawNav();
    return page('Textos, fotos y menú', h('a', { class: 'btn', href: '/', target: '_blank' }, 'Ver sitio ↗'),
      h('section', { class: 'card' }, h('h2', null, 'Logotipo'), h('p', { class: 'hint' }, 'PNG con fondo transparente o WEBP. Si no subes logotipo, se muestran las iniciales del nombre del negocio.'),
        h('div', { class: 'grid grid-3' }, imgCard('logo', 'Logotipo del negocio', s.site.logo)),
        s.site.logo && h('button', { class: 'btn btn--sm btn--danger', style: 'margin-top:10px', onclick: async () => { try { await api('/settings/image/logo?remove=1', { method: 'POST', form: new FormData() }); ok('Logotipo quitado.'); rerender(); } catch (e) { fail(e); } } }, 'Quitar logotipo')),
      h('section', { class: 'card' }, h('h2', null, 'Fotografías principales'), h('div', { class: 'grid grid-3' },
        imgCard('heroImage', 'Foto de portada (Silmarys tatuando)', s.site.heroImage), imgCard('aboutImage', 'Foto "Sobre mí"', s.site.aboutImage), imgCard('ogImage', 'Imagen al compartir en redes', s.seo.ogImage))),
      h('section', { class: 'card' }, h('h2', null, 'Textos de la página'), buildForm(siteFields, s.site, { onSubmit: async ({ obj }) => { await api('/settings/site', { method: 'PUT', body: obj }); ok(); } })),
      h('section', { class: 'card' }, h('h2', null, 'Menú de navegación'), h('p', { class: 'hint' }, 'Texto y enlace de cada opción. Enlaces internos: /#portafolio, /#promociones, /#reservar, /#calendario, /#flash, /#contacto…'), navBox,
        h('div', { class: 'btns', style: 'justify-content:space-between;margin-top:12px' }, h('button', { class: 'btn', onclick: () => { nav.push({ label: 'Nuevo', href: '/#', visible: true, highlight: false }); drawNav(); } }, '+ Opción'),
          h('button', { class: 'btn btn--rose', onclick: async () => { try { nav = await api('/settings/nav', { method: 'PUT', body: nav }); ok(); drawNav(); } catch (e) { fail(e); } } }, 'Guardar menú'))));
  }

  async function viewContact() {
    const s = await api('/settings');
    const cf = [
      { name: 'whatsapp', label: 'WhatsApp (con código de país)', placeholder: '1XXXXXXXXXX', hint: 'Solo números. Ej. 1 + número de 10 dígitos.' }, { name: 'whatsappMessage', label: 'Mensaje inicial de WhatsApp' },
      { name: 'tiktok', label: 'Enlace de TikTok', placeholder: 'https://www.tiktok.com/@usuario' }, { name: 'instagram', label: 'Enlace de Instagram', placeholder: 'https://www.instagram.com/usuario' },
      { name: 'instagramHandle', label: 'Usuario de Instagram', placeholder: '@usuario' }, { name: 'email', label: 'Correo público', type: 'email' }, { name: 'phone', label: 'Teléfono público' },
      { name: 'studioName', label: 'Nombre del estudio' }, { name: 'address', label: 'Dirección' }, { name: 'city', label: 'Ciudad' }, { name: 'region', label: 'Estado' }, { name: 'postalCode', label: 'Código postal' },
      { name: 'country', label: 'País (código)' }, { name: 'hoursText', label: 'Texto de horario (opcional)', full: true }];
    const seo = [{ name: 'title', label: 'Título SEO (pestaña y Google)', full: true }, { name: 'description', label: 'Descripción para Google y redes', type: 'textarea', rows: 3 }];
    return page('Contacto y SEO', null,
      h('section', { class: 'card' }, h('h2', null, 'Datos de contacto y redes'), buildForm(cf, s.contact, { onSubmit: async ({ obj }) => { await api('/settings/contact', { method: 'PUT', body: obj }); ok(); } })),
      h('section', { class: 'card' }, h('h2', null, 'SEO'), buildForm(seo, s.seo, { onSubmit: async ({ obj }) => { await api('/settings/seo', { method: 'PUT', body: obj }); ok(); } })));
  }

  function listEditor(items, schema, saveFn, addLabel) {
    let data = items.map((x) => ({ ...x }));
    const box = h('div', { class: 'list' });
    const draw = () => box.replaceChildren(...data.map((it, i) => h('div', { class: 'card', style: 'padding:14px' },
      ...schema.map((f) => h('div', { class: 'field', style: 'margin-bottom:8px' }, h('label', null, f.label),
        f.type === 'textarea' ? h('textarea', { class: 'input', rows: 4, oninput: (e) => { it[f.name] = e.target.value; }, placeholder: f.placeholder || '' }, it[f.name] || '')
          : h('input', { class: 'input', value: it[f.name] || '', oninput: (e) => { it[f.name] = e.target.value; } }))),
      h('div', { class: 'btns' }, h('button', { class: 'btn btn--sm', disabled: i === 0, onclick: () => { [data[i - 1], data[i]] = [data[i], data[i - 1]]; draw(); } }, '↑'),
        h('button', { class: 'btn btn--sm btn--danger', onclick: () => { data.splice(i, 1); draw(); } }, 'Quitar')))));
    draw();
    return h('div', null, box, h('div', { class: 'btns', style: 'justify-content:space-between;margin-top:12px' },
      h('button', { class: 'btn', onclick: () => { data.push({}); draw(); } }, addLabel),
      h('button', { class: 'btn btn--rose', onclick: async () => { try { data = await saveFn(data); ok(); draw(); } catch (e) { fail(e); } } }, 'Guardar')));
  }

  async function viewPolicies() {
    const s = await api('/settings');
    const methods = await crudPage({
      title: 'Métodos de pago', entity: 'payment_methods', defaults: { active: 1 },
      fields: [{ name: 'name', label: 'Método', required: true, placeholder: 'Zelle, efectivo, Cash App…' }, { name: 'active', label: 'Visible para clientes', type: 'check', default: true },
        { name: 'details', label: 'Datos que verá el cliente', type: 'textarea', placeholder: 'Ej. Zelle: correo o número registrado a nombre de SILMARYS FONTANILLA' }],
      card: (r) => [h('div', { class: 'row__main' }, h('strong', null, r.name), h('span', { class: 'small muted', style: 'white-space:pre-line' }, r.details || 'Sin datos (configurar)')), pill(r.active ? 'confirmed' : 'cancelled', r.active ? 'Visible' : 'Oculto')],
    })();
    const missing = s.policies.filter((p) => !p.body).length;
    return page('Pagos, políticas y FAQ', null,
      h('section', { class: 'card' }, h('h2', null, 'Beneficiario y depósito'),
        buildForm([{ name: 'beneficiaryName', label: 'Nombre exacto del beneficiario', required: true, hint: 'Se muestra en letras grandes en la advertencia de pagos.' },
          { name: 'depositInstructions', label: 'Instrucciones del depósito', type: 'textarea', placeholder: 'Ej. plazo para enviar el depósito, qué escribir en la nota del pago…' }], s.booking,
        { onSubmit: async ({ obj }) => { await api('/settings/booking', { method: 'PUT', body: obj }); ok(); } })),
      h('section', { class: 'card' }, methods),
      h('section', { class: 'card' }, h('h2', null, 'Políticas de reserva'), missing ? h('p', { class: 'notice notice--warn' }, `${missing} política(s) sin texto. Los clientes deben aceptarlas antes de reservar: complétalas con tus condiciones reales.`) : null,
        listEditor(s.policies, [{ name: 'title', label: 'Título' }, { name: 'body', label: 'Texto', type: 'textarea', placeholder: 'Escribe aquí tu política…' }], (d) => api('/settings/policies', { method: 'PUT', body: d }), '+ Política')),
      h('section', { class: 'card' }, h('h2', null, 'Cuidados del tatuaje'), buildForm([{ name: 'title', label: 'Título', full: true }, { name: 'body', label: 'Instrucciones', type: 'textarea', rows: 10 }], s.aftercare,
        { onSubmit: async ({ obj }) => { await api('/settings/aftercare', { method: 'PUT', body: obj }); ok(); } })),
      h('section', { class: 'card' }, h('h2', null, 'Preguntas frecuentes'), listEditor(s.faq, [{ name: 'q', label: 'Pregunta' }, { name: 'a', label: 'Respuesta', type: 'textarea' }], (d) => api('/settings/faq', { method: 'PUT', body: d }), '+ Pregunta')));
  }

  // ---------- Notificaciones ----------
  async function viewNotifications() {
    const d = await api('/notifications');
    await api('/notifications/read', { method: 'POST', body: {} }).catch(() => {});
    unread = 0;
    const chan = (okv, label) => h('div', { class: 'row' }, h('div', { class: 'row__main' }, h('strong', null, label)), pill(okv ? 'confirmed' : 'not_configured', okv ? 'Configurado' : 'No configurado'));
    return page('Notificaciones', null,
      h('section', { class: 'card' }, h('h2', null, 'Canales'), h('div', { class: 'list' }, chan(true, 'Avisos en este panel'), chan(d.status.email, 'Correo a clientes (SMTP)'), chan(d.status.whatsapp, 'WhatsApp a clientes (WhatsApp Cloud API)'),
        chan(d.status.adminEmail && d.status.email, 'Correo a Silmarys'), chan(d.status.adminWhatsapp && d.status.whatsapp, 'WhatsApp a Silmarys')),
        h('p', { class: 'hint', style: 'margin-top:10px' }, 'Los canales se activan con las variables del archivo .env del servidor (ver README). Mientras no estén configurados, los mensajes no se envían y quedan registrados como "Canal no configurado".')),
      h('section', { class: 'card' }, h('h2', null, 'Avisos recientes'), listOrEmpty(d.panel, (n) => h(n.appointment_id ? 'a' : 'div', { class: 'row', href: n.appointment_id ? '#/cita/' + n.appointment_id : null },
        h('div', { class: 'row__main' }, h('strong', null, n.subject), h('span', { class: 'small muted' }, n.body)), h('span', { class: 'small dim' }, fmtTs(n.created_at)), n.status === 'unread' && pill('unread', 'Nueva')), 'Sin avisos.')),
      h('section', { class: 'card' }, h('h2', null, 'Mensajes enviados a clientes'), d.outbound.length ? h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, ...['Fecha', 'Cita', 'Evento', 'Canal', 'Destino', 'Estado'].map((t) => h('th', null, t)))),
        h('tbody', null, ...d.outbound.map((n) => h('tr', null, h('td', null, fmtTs(n.created_at)), h('td', null, n.code ? h('a', { href: '#/cita/' + n.appointment_id }, n.code) : '—'), h('td', null, n.event),
          h('td', null, n.channel), h('td', null, n.recipient), h('td', null, pill(n.status, NST[n.status]), n.error && h('div', { class: 'dim small' }, n.error))))))) : h('p', { class: 'empty' }, 'Ninguno todavía.')));
  }

  // ---------- Seguridad ----------
  async function viewSecurity() {
    if (!isOwner()) return page('Seguridad', null, h('section', { class: 'card' }, h('h2', null, 'Cambiar contraseña'), passwordForm()));
    const [audit, backups, admins] = await Promise.all([api('/audit'), api('/backups'), api('/admins')]);
    const usersCard = h('section', { class: 'card', style: 'margin-top:16px' }, h('h2', null, 'Usuarios del panel'),
      h('p', { class: 'hint' }, 'Propietaria: acceso completo. Equipo: solicitudes, calendario, diseños, clientes, mensajes y pagos, sin configuración del negocio ni usuarios.'),
      listOrEmpty(admins, (u) => h('div', { class: 'row' }, h('div', { class: 'row__main' }, h('strong', null, u.name || u.email), h('span', { class: 'small muted' }, `${u.email} · desde ${fmtTs(u.created_at)}`)),
        pill(u.role === 'owner' ? 'confirmed' : 'in_review', u.role === 'owner' ? 'Propietaria' : 'Equipo'),
        u.email !== ME.email && h('button', { class: 'btn btn--sm btn--danger', onclick: async () => { if (await confirmBox('¿Eliminar usuario?', u.email, 'Eliminar')) { try { await api('/admins/' + u.id, { method: 'DELETE' }); ok('Usuario eliminado.'); rerender(); } catch (e) { fail(e); } } } }, 'Eliminar')), ''),
      h('div', { class: 'btns', style: 'margin-top:12px' }, h('button', { class: 'btn btn--rose', onclick: () => openModal(h('h2', null, 'Nuevo usuario'),
        buildForm([{ name: 'name', label: 'Nombre' }, { name: 'email', label: 'Correo', type: 'email', required: true }, { name: 'password', label: 'Contraseña inicial', type: 'password', autocomplete: 'new-password', required: true, hint: 'Mín. 10 caracteres con letras y números. Pídele que la cambie al entrar.' },
          { name: 'role', label: 'Rol', type: 'select', options: [['staff', 'Equipo'], ['owner', 'Propietaria (acceso total)']] }], {}, { submitLabel: 'Crear usuario', onSubmit: async ({ obj }) => { await api('/admins', { method: 'POST', body: obj }); closeModal(); ok('Usuario creado.'); rerender(); } })) }, '+ Nuevo usuario')));
    return page('Seguridad y respaldos', null,
      h('div', { class: 'grid grid-2' },
        h('section', { class: 'card' }, h('h2', null, 'Cambiar contraseña'), passwordForm()),
        h('section', { class: 'card' }, h('h2', null, 'Copias de seguridad'), h('p', { class: 'hint' }, 'Se crea una copia automática de la base de datos cada día. Las fotos y comprobantes están en la carpeta data/uploads del servidor: inclúyela en tus copias.'),
          h('div', { class: 'btns', style: 'margin:10px 0' }, h('button', { class: 'btn btn--rose', onclick: async () => { try { await api('/backups', { method: 'POST' }); ok('Respaldo creado.'); rerender(); } catch (e) { fail(e); } } }, 'Crear respaldo ahora')),
          listOrEmpty(backups.slice(0, 10), (b) => h('div', { class: 'row' }, h('div', { class: 'row__main' }, h('strong', null, fmtTs(b.created_at)), h('span', { class: 'small muted' }, `${Math.round(b.size / 1024)} KB`)), h('a', { class: 'btn btn--sm', href: '/api/admin/backups/' + encodeURIComponent(b.name) }, 'Descargar')), 'Aún no hay respaldos.'))),
      usersCard,
      h('section', { class: 'card', style: 'margin-top:16px' }, h('h2', null, 'Registro de actividad administrativa'), h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, ...['Fecha', 'Usuario', 'Acción', 'Elemento', 'Detalle'].map((t) => h('th', null, t)))),
        h('tbody', null, ...audit.map((a) => h('tr', null, h('td', null, fmtTs(a.created_at)), h('td', null, a.admin_email), h('td', null, a.action), h('td', null, `${a.entity} ${a.entity_id}`), h('td', { class: 'dim small' }, a.details.slice(0, 140)))))))));
  }

  function passwordForm() {
    const pw = [{ name: 'current', label: 'Contraseña actual', type: 'password', autocomplete: 'current-password' }, { name: 'next', label: 'Nueva contraseña', type: 'password', autocomplete: 'new-password', hint: 'Mínimo 10 caracteres, con letras y números.' }];
    return buildForm(pw, {}, { submitLabel: 'Cambiar', onSubmit: async ({ obj }, form) => { await api('/password', { method: 'POST', body: obj }); form.reset(); ok('Contraseña actualizada. Se cerraron las demás sesiones.'); } });
  }

  boot();
})();
