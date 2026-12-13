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
  const ST = { pending_review: 'En revisión', awaiting_deposit: 'Esperando depósito', confirmed: 'Confirmada', completed: 'Realizada', cancelled: 'Cancelada', no_show: 'No asistió' };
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
    ['#/', 'Inicio'], ['#/citas', 'Citas'], ['#/solicitudes', 'Solicitudes'], ['#/pagos', 'Pagos'], ['#/calendario', 'Calendario y horario'], ['#/clientes', 'Clientes'],
    null, ['#/promociones', 'Promociones'], ['#/portafolio', 'Portafolio'], ['#/flash', 'Catálogo Flash'], ['#/servicios', 'Servicios y depósitos'],
    null, ['#/contenido', 'Textos, fotos y menú'], ['#/contacto', 'Contacto y SEO'], ['#/politicas', 'Pagos, políticas y FAQ'],
    null, ['#/notificaciones', 'Notificaciones'], ['#/seguridad', 'Seguridad y respaldos'],
  ];
  const ICON = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    pay: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  };
  const svg = (p) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.innerHTML = p; return s; };

  function shell(content) {
    const route = location.hash.split('?')[0] || '#/';
    const side = h('nav', { class: 'side', id: 'side' },
      h('div', { class: 'side__brand' }, h('span', { class: 'mono' }, 'SF'), 'PANEL'),
      ...NAV.map((n) => n ? h('a', { href: n[0], class: route === n[0] || (n[0] !== '#/' && route.startsWith(n[0])) ? 'is-active' : '', onclick: () => $('#side').classList.remove('is-open') },
        n[1], n[0] === '#/notificaciones' && unread ? h('span', { class: 'badge' }, unread) : null) : h('div', { class: 'side__sep' })),
      h('div', { class: 'side__sep' }),
      h('a', { href: '/', target: '_blank', rel: 'noopener' }, 'Ver sitio público ↗'),
      h('a', { href: '#', onclick: async (e) => { e.preventDefault(); await api('/logout', { method: 'POST' }).catch(() => {}); ME = null; renderLogin(); } }, 'Cerrar sesión'),
      h('div', { class: 'side__foot' }, ME.email));
    const tab = (href, label, icon, badge) => h('a', { href, class: route === href ? 'is-active' : '' }, svg(ICON[icon]), label, badge ? h('span', { class: 'badge' }, badge) : null);
    const tabbar = h('nav', { class: 'tabbar' }, tab('#/', 'Inicio', 'home'), tab('#/citas', 'Citas', 'list'), tab('#/pagos', 'Pagos', 'pay', ME.pendingPay || null),
      tab('#/calendario', 'Agenda', 'cal'), h('button', { type: 'button', onclick: () => $('#side').classList.toggle('is-open') }, svg(ICON.more), 'Más', unread ? h('span', { class: 'badge' }, unread) : null));
    $('#app').replaceChildren(h('div', { class: 'layout' }, side, h('main', { class: 'main', id: 'main' }, content)), tabbar);
  }
  const page = (title, actions, ...body) => h('div', null, h('div', { class: 'page-head' }, h('h1', null, title), actions && h('div', { class: 'btns' }, actions)), ...body);

  const ROUTES = {
    '#/': viewDashboard, '#/citas': viewAppointments, '#/solicitudes': (a) => viewAppointments({ ...a, preset: 'requests' }), '#/cita': viewAppointment,
    '#/pagos': viewPayments, '#/calendario': viewCalendar, '#/clientes': viewClients, '#/promociones': viewPromotions, '#/portafolio': viewPortfolio,
    '#/flash': (a) => viewFlash(a), '#/servicios': (a) => viewServices(a), '#/contenido': viewContent, '#/contacto': viewContact, '#/politicas': viewPolicies,
    '#/notificaciones': viewNotifications, '#/seguridad': viewSecurity,
  };
  let routeSeq = 0;
  async function router() {
    if (!ME) return;
    const [path, query] = (location.hash || '#/').split('?');
    const parts = path.split('/'); // ['#', 'cita', '12']
    const base = parts.length > 2 && parts[1] === 'cita' ? '#/cita' : path;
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
    let hasAdmin = true;
    try { hasAdmin = (await fetch('/api/admin/setup-status').then((r) => r.json())).hasAdmin; } catch {}
    const fields = [{ name: 'email', label: 'Correo', type: 'email', autocomplete: 'username', full: true }, { name: 'password', label: 'Contraseña', type: 'password', autocomplete: 'current-password', full: true }];
    const form = buildForm(fields, {}, { submitLabel: 'Entrar', onSubmit: async ({ obj }) => { await api('/login', { method: 'POST', body: obj }); await boot(); } });
    $('#app').replaceChildren(h('div', { class: 'login' }, h('div', { class: 'card' },
      h('div', { style: 'display:flex;justify-content:center;margin-bottom:12px' }, h('span', { class: 'mono', style: 'width:52px;height:52px;font-size:1rem' }, 'SF')),
      h('h1', null, 'Panel privado'), h('p', { class: 'muted', style: 'text-align:center;margin-top:-6px' }, 'SILMARYS FONTANILLA'),
      hasAdmin ? form : h('div', { class: 'notice notice--warn' }, 'Todavía no existe la cuenta de administradora. En el servidor ejecuta: ', h('code', null, 'npm run create-admin'), ' y luego recarga esta página.'))));
  }

  async function boot() {
    try { ME = await api('/me'); } catch { ME = null; }
    if (!ME) return renderLogin();
    await refreshBadges();
    router();
  }
  async function refreshBadges() {
    try { const d = await api('/dashboard'); unread = d.unread; ME.pendingPay = d.counts.paymentsToVerify; ME.today = d.today; return d; } catch { return null; }
  }

  // ---------- Dashboard ----------
  const apptRow = (a, { showDate = true } = {}) => h('a', { class: 'row', href: '#/cita/' + a.id },
    h('div', { class: 'row__time' }, a.start_time ? fmtTime(a.start_time) : '—'),
    h('div', { class: 'row__main' }, h('strong', null, a.client_name), h('span', { class: 'small muted' }, [showDate && fmtDate(a.date), a.service_name, a.code].filter(Boolean).join(' · '))),
    pill(a.status, ST[a.status]), a.date && a.status !== 'cancelled' && pill(a.payment_status, PAY[a.payment_status]));
  const listOrEmpty = (items, render, empty) => (items.length ? h('div', { class: 'list' }, ...items.map(render)) : h('p', { class: 'empty' }, empty));

  async function viewDashboard() {
    const d = await refreshBadges() || await api('/dashboard');
    const stat = (n, label, href, alert) => h('a', { class: 'stat' + (alert && n ? ' is-alert' : ''), href }, h('b', null, n), h('span', null, label));
    return page('Hola, Silmarys', h('a', { class: 'btn btn--rose', href: '#/citas?new=1' }, '+ Nueva cita'),
      !d.scheduleConfigured && h('p', { class: 'notice notice--warn', style: 'margin-bottom:16px' }, 'Tu horario de trabajo aún no está configurado: los clientes no pueden elegir fecha. ', h('a', { href: '#/calendario' }, 'Configurar horario →')),
      h('div', { class: 'grid grid-4' },
        stat(d.counts.paymentsToVerify, 'Pagos por verificar', '#/pagos', true),
        stat(d.counts.pendingReview, 'Nuevas solicitudes', '#/solicitudes', true),
        stat(d.counts.confirmed, 'Reservas confirmadas', '#/citas?status=confirmed'),
        stat(money(d.incomeMonth.total).replace('.00', ''), 'Ingresos del mes', '#/pagos')),
      h('div', { class: 'grid grid-2', style: 'margin-top:16px' },
        h('section', { class: 'card' }, h('h2', null, 'Citas de hoy · ' + fmtDate(d.today, { weekday: 'long', day: 'numeric', month: 'long' })), listOrEmpty(d.todayAppointments, (a) => apptRow(a, { showDate: false }), 'No tienes citas hoy.')),
        h('section', { class: 'card' }, h('h2', null, 'Pagos pendientes de verificar'), listOrEmpty(d.pendingPayments, apptRow, 'No hay comprobantes por revisar.'))),
      h('div', { class: 'grid grid-2', style: 'margin-top:16px' },
        h('section', { class: 'card' }, h('h2', null, 'Próximas citas'), listOrEmpty(d.upcoming, apptRow, 'Sin próximas citas.')),
        h('section', { class: 'card' }, h('h2', null, 'Nuevas solicitudes'), listOrEmpty(d.newRequests.slice(0, 6), apptRow, 'Sin solicitudes nuevas.'))),
      h('div', { class: 'grid grid-2', style: 'margin-top:16px' },
        h('section', { class: 'card' }, h('h2', null, 'Promociones activas'), listOrEmpty(d.activePromotions, (p) => h('a', { class: 'row', href: '#/promociones' }, h('div', { class: 'row__main' }, h('strong', null, p.title), h('span', { class: 'small muted' }, p.ends_on ? 'Hasta ' + fmtDate(p.ends_on) : 'Sin fecha de fin'))), 'No hay promociones activas hoy.')),
        h('section', { class: 'card' }, h('h2', null, 'Ingresos registrados'), h('dl', { class: 'kv' },
          h('dt', null, 'Este mes'), h('dd', null, `${money(d.incomeMonth.total)} (${d.incomeMonth.n} pagos)`),
          h('dt', null, 'Total histórico'), h('dd', null, money(d.incomeTotal))),
          h('p', { class: 'hint' }, 'Incluye depósitos verificados y pagos que registres manualmente en cada cita.'))));
  }

  // ---------- Citas ----------
  async function viewAppointments({ query, preset } = {}) {
    const f = { status: query.get('status') || (preset === 'requests' ? 'pending_review' : 'pending_review,awaiting_deposit,confirmed'), q: query.get('q') || '', from: query.get('from') || (preset === 'requests' ? '' : ''), order: preset === 'requests' ? 'recent' : '' };
    const params = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
    const rows = await api('/appointments?' + params);
    const statusSel = h('select', { class: 'input' }, ...[
      ['pending_review,awaiting_deposit,confirmed', 'Activas'], ['pending_review', 'En revisión'], ['awaiting_deposit', 'Esperando depósito'], ['confirmed', 'Confirmadas'],
      ['completed', 'Realizadas'], ['cancelled', 'Canceladas'], ['no_show', 'No asistió'], ['pending_review,awaiting_deposit,confirmed,completed,cancelled,no_show', 'Todas'],
    ].map(([v, l]) => { const o = h('option', { value: v }, l); if (v === f.status) o.selected = true; return o; }));
    const search = h('input', { class: 'input', placeholder: 'Buscar nombre, teléfono, correo o código', value: f.q });
    const apply = () => { const p = new URLSearchParams({ status: statusSel.value, q: search.value }); location.hash = (preset === 'requests' ? '#/solicitudes?' : '#/citas?') + p; };
    statusSel.onchange = apply; search.onkeydown = (e) => { if (e.key === 'Enter') apply(); };
    if (query.get('new')) setTimeout(newAppointmentModal, 50);
    return page(preset === 'requests' ? 'Solicitudes' : 'Citas', h('button', { class: 'btn btn--rose', onclick: newAppointmentModal }, '+ Nueva cita'),
      preset === 'requests' && h('p', { class: 'muted', style: 'margin-top:-8px' }, 'Solicitudes de diseño personalizado y reservas pendientes de tu revisión (por ejemplo, servicios sin depósito configurado).'),
      h('div', { class: 'toolbar' }, statusSel, search, h('button', { class: 'btn', onclick: apply }, 'Buscar')),
      listOrEmpty(rows, apptRow, 'No hay citas con estos filtros.'));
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
    const active = ['pending_review', 'awaiting_deposit', 'confirmed'].includes(a.status);
    const duration = a.start_time && a.end_time ? (Number(a.end_time.slice(0, 2)) * 60 + Number(a.end_time.slice(3))) - (Number(a.start_time.slice(0, 2)) * 60 + Number(a.start_time.slice(3))) : a.duration_minutes;

    const actions = [];
    if (a.status === 'pending_review') actions.push(h('button', { class: 'btn btn--rose', onclick: () => {
      const sp = slotPicker({ date: a.date || '', time: a.start_time || '', duration: duration || 60, exclude: a.id });
      const dep = h('input', { class: 'input', type: 'number', min: 0, step: '0.01', value: a.deposit_amount ?? '' });
      openModal(h('h2', null, 'Aprobar solicitud'), h('p', { class: 'muted small' }, 'Confirma fecha, hora y el depósito. El cliente recibirá las instrucciones de pago (si el canal está configurado) y verá todo en su enlace privado.'), sp.node,
        h('div', { class: 'field', style: 'margin-top:12px' }, h('label', null, 'Depósito requerido (0 = sin depósito, se confirma de inmediato)'), dep),
        h('div', { class: 'btns', style: 'justify-content:flex-end;margin-top:16px' }, h('button', { class: 'btn btn--rose', onclick: () => act('approve', { ...sp.value(), deposit_amount: dep.value }, 'Solicitud aprobada.') }, 'Aprobar')));
    } }, 'Aprobar / proponer fecha'));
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
    if (active && a.status !== 'confirmed' && a.date && a.status !== 'pending_review') actions.push(h('button', { class: 'btn', onclick: async () => {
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
      h('div', { class: 'grid grid-2' },
        h('section', { class: 'card' }, h('h2', null, 'Cita'), h('dl', { class: 'kv' },
          h('dt', null, 'Fecha'), h('dd', null, a.date ? fmtDate(a.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : 'Por definir'),
          h('dt', null, 'Hora'), h('dd', null, a.start_time ? `${fmtTime(a.start_time)} – ${fmtTime(a.end_time)}` : '—'),
          h('dt', null, 'Servicio'), h('dd', null, a.service_name || '—'),
          a.promotion && [h('dt', null, 'Promoción'), h('dd', null, `${a.promotion.title} (${money(a.promotion.price_promo)})`)],
          a.flash && [h('dt', null, 'Flash'), h('dd', null, `${a.flash.name} (${money(a.flash.promo_price ?? a.flash.price)})`)],
          h('dt', null, 'Depósito'), h('dd', null, a.deposit_amount == null ? 'Por confirmar' : money(a.deposit_amount)),
          h('dt', null, 'Solicitada'), h('dd', null, fmtTs(a.created_at)),
          a.cancel_reason && [h('dt', null, 'Motivo cancelación'), h('dd', null, a.cancel_reason)]),
        h('h2', { style: 'margin-top:18px' }, 'Acciones'), h('div', { class: 'btns' }, ...actions)),
        h('section', { class: 'card' }, h('h2', null, 'Cliente'), h('dl', { class: 'kv' },
          h('dt', null, 'Teléfono'), h('dd', null, h('a', { href: 'tel:' + a.phone }, a.phone)),
          h('dt', null, 'Correo'), h('dd', null, a.email ? h('a', { href: 'mailto:' + a.email }, a.email) : '—'),
          h('dt', null, 'Tipo'), h('dd', null, a.tattoo_type || '—'), h('dt', null, 'Tamaño'), h('dd', null, a.size || '—'),
          h('dt', null, 'Zona'), h('dd', null, a.body_part || '—'), h('dt', null, 'Presupuesto'), h('dd', null, a.budget || '—'),
          h('dt', null, 'Idea'), h('dd', null, a.description || '—')),
        h('div', { class: 'btns', style: 'margin-top:14px' },
          waClient && h('a', { class: 'btn btn--ok', href: waClient, target: '_blank', rel: 'noopener' }, 'Escribir por WhatsApp'),
          h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(a.manage_link); ok('Enlace del cliente copiado.'); } catch { prompt('Enlace del cliente:', a.manage_link); } } }, 'Copiar enlace del cliente')))),
      h('div', { class: 'grid grid-2', style: 'margin-top:16px' },
        h('section', { class: 'card' }, h('h2', null, 'Comprobantes de pago'), files('proof').length ? h('div', { class: 'files' }, ...files('proof').map(fileNode)) : h('p', { class: 'empty' }, 'Aún no hay comprobantes.'),
          h('h2', { style: 'margin-top:18px' }, 'Fotos de referencia'), files('reference').length ? h('div', { class: 'files' }, ...files('reference').map(fileNode)) : h('p', { class: 'dim small' }, 'Sin referencias.')),
        h('section', { class: 'card' }, h('h2', null, 'Notas internas y depósito'),
          h('div', { class: 'field' }, h('label', null, 'Notas (solo tú las ves)'), notes),
          h('div', { class: 'field', style: 'margin-top:10px' }, h('label', null, 'Monto del depósito'), dep),
          h('div', { class: 'btns', style: 'justify-content:flex-end;margin-top:10px' }, h('button', { class: 'btn btn--rose', onclick: async () => { try { await api('/appointments/' + a.id, { method: 'PATCH', body: { admin_notes: notes.value, deposit_amount: dep.value } }); ok(); } catch (e) { fail(e); } } }, 'Guardar')))),
      h('div', { class: 'grid grid-2', style: 'margin-top:16px' },
        h('section', { class: 'card' }, h('h2', null, 'Historial de pagos'), a.payments.length ? h('ul', { class: 'timeline' }, ...a.payments.map((p) => h('li', null, h('strong', null, PAY[p.to_status] || p.to_status), ` · ${fmtTs(p.created_at)} · ${p.actor.replace('admin:', '')}`, p.amount != null ? ` · ${money(p.amount)}` : '', p.method ? ` · ${p.method}` : '', p.note && h('div', { class: 'muted' }, p.note)))) : h('p', { class: 'dim small' }, 'Sin movimientos.'),
          a.incomes.length > 0 && [h('h2', { style: 'margin-top:16px' }, 'Ingresos registrados'), h('ul', { class: 'timeline' }, ...a.incomes.map((i) => h('li', null, `${money(i.amount)} · ${i.concept} · ${i.method || ''} · ${fmtTs(i.created_at)}`)))]),
        h('section', { class: 'card' }, h('h2', null, 'Actividad'), h('ul', { class: 'timeline' }, ...a.events.map((ev) => h('li', null, h('strong', null, ev.type), ` · ${fmtTs(ev.created_at)} · ${ev.actor.replace('admin:', '')}`, ev.details && h('div', { class: 'muted' }, ev.details)))),
          h('h2', { style: 'margin-top:16px' }, 'Mensajes al cliente'), a.notifications.length ? h('ul', { class: 'timeline' }, ...a.notifications.map((n) => h('li', null, `${n.event} · ${n.channel} · `, pill(n.status, NST[n.status]), ` · ${fmtTs(n.created_at)}`, n.error && h('div', { class: 'dim small' }, n.error)))) : h('p', { class: 'dim small' }, 'Ninguno.'))));
  }

  // ---------- Pagos ----------
  async function viewPayments() {
    const d = await api('/payments');
    return page('Pagos y verificación', null,
      h('p', { class: 'notice notice--warn', style: 'margin-bottom:16px' }, 'Marca un pago como verificado solo después de confirmar en tu banco que el dinero llegó a nombre de SILMARYS FONTANILLA. Las capturas no confirman citas.'),
      h('section', { class: 'card' }, h('h2', null, 'Pendientes'), d.pending.length ? h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, ...['Cliente', 'Fecha', 'Hora', 'Depósito', 'Método', 'Comprobantes', 'Estado'].map((t) => h('th', null, t)))),
        h('tbody', null, ...d.pending.map((p) => h('tr', { style: 'cursor:pointer', onclick: () => { location.hash = '#/cita/' + p.id; } },
          h('td', null, h('a', { href: '#/cita/' + p.id }, p.client_name), h('div', { class: 'dim small' }, p.code)), h('td', null, fmtDate(p.date)), h('td', null, fmtTime(p.start_time)),
          h('td', null, money(p.deposit_amount)), h('td', null, p.method || '—'), h('td', null, p.proofs), h('td', null, pill(p.payment_status, PAY[p.payment_status]))))))) : h('p', { class: 'empty' }, 'No hay pagos pendientes.')),
      h('section', { class: 'card' }, h('h2', null, 'Historial de verificaciones'), d.history.length ? h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, ...['Fecha', 'Cita', 'Cambio', 'Monto', 'Método', 'Por', 'Nota'].map((t) => h('th', null, t)))),
        h('tbody', null, ...d.history.map((e) => h('tr', null, h('td', null, fmtTs(e.created_at)), h('td', null, h('a', { href: '#/cita/' + e.appointment_id }, e.client_name), h('div', { class: 'dim small' }, e.code)),
          h('td', null, e.from_status ? PAY[e.from_status] + ' → ' : '', h('strong', null, PAY[e.to_status] || e.to_status)), h('td', null, e.amount != null ? money(e.amount) : '—'), h('td', null, e.method || '—'),
          h('td', null, e.actor.replace('admin:', '')), h('td', null, e.note || '')))))) : h('p', { class: 'empty' }, 'Sin movimientos todavía.')));
  }

  // ---------- Calendario, horario y bloqueos ----------
  let calMonth = null; let calSel = null;
  async function viewCalendar() {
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
    const schedForm = h('div', { class: 'sched' }, h('span', { class: 'lbl' }, 'Día'), h('span', { class: 'lbl' }, 'Activo'), h('span', { class: 'lbl' }, 'Desde'), h('span', { class: 'lbl' }, 'Hasta'),
      ...[1, 2, 3, 4, 5, 6, 0].flatMap((d) => { const s = sch.schedule[d] || {}; return [h('span', null, DOW[d]), h('input', { type: 'checkbox', 'data-d': d, 'data-k': 'enabled', checked: !!s.enabled, style: 'width:22px;height:22px;accent-color:var(--rose)' }),
        h('input', { class: 'input', type: 'time', 'data-d': d, 'data-k': 'start', value: s.start || '' }), h('input', { class: 'input', type: 'time', 'data-d': d, 'data-k': 'end', value: s.end || '' })]; }));
    const bfields = [
      { name: 'slotInterval', label: 'Intervalo entre horarios (min)', type: 'number' }, { name: 'holdMinutes', label: 'Bloqueo temporal al reservar (min)', type: 'number' },
      { name: 'minNoticeHours', label: 'Anticipación mínima (horas)', type: 'number' }, { name: 'maxDaysAhead', label: 'Reservar hasta (días adelante)', type: 'number' }];
    const bform = buildForm(bfields, sch.booking);
    const saveSched = h('button', { class: 'btn btn--rose', onclick: async () => {
      const schedule = {};
      for (let d = 0; d < 7; d++) schedule[d] = { enabled: $(`[data-d="${d}"][data-k="enabled"]`, schedForm).checked, start: $(`[data-d="${d}"][data-k="start"]`, schedForm).value, end: $(`[data-d="${d}"][data-k="end"]`, schedForm).value };
      try { await api('/schedule', { method: 'PUT', body: { schedule, booking: readForm(bform, bfields).obj } }); ok('Horario guardado. El calendario público ya está actualizado.'); rerender(); } catch (e) { fail(e); }
    } }, 'Guardar horario');
    return page('Calendario y horario', h('button', { class: 'btn btn--rose', onclick: () => blockModal(calSel || todayStr()) }, 'Bloquear días'),
      h('div', { class: 'grid grid-2' },
        h('section', { class: 'card' }, h('div', { class: 'page-head', style: 'margin-bottom:10px' }, h('button', { class: 'btn btn--sm', onclick: () => shift(-1) }, '‹'), h('h2', { style: 'margin:0' }, title.charAt(0).toUpperCase() + title.slice(1)), h('button', { class: 'btn btn--sm', onclick: () => shift(1) }, '›')), grid,
          h('p', { class: 'hint', style: 'margin-top:8px' }, 'Los días atenuados están fuera de tu horario laboral. Rayado = día bloqueado.')),
        h('section', { class: 'card' }, dayPanel)),
      h('div', { class: 'grid grid-2', style: 'margin-top:16px' },
        h('section', { class: 'card' }, h('h2', null, 'Horario de trabajo'), h('p', { class: 'hint' }, 'Los clientes solo ven horarios dentro de estos rangos. Usa bloqueos para descansos, días libres o vacaciones.'), schedForm),
        h('section', { class: 'card' }, h('h2', null, 'Reglas de reserva'), bform, h('div', { class: 'btns', style: 'justify-content:flex-end;margin-top:14px' }, saveSched))));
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
    const rows = await api('/clients?q=' + encodeURIComponent(query.get('q') || ''));
    const search = h('input', { class: 'input', placeholder: 'Buscar cliente', value: query.get('q') || '', onkeydown: (e) => { if (e.key === 'Enter') location.hash = '#/clientes?q=' + encodeURIComponent(e.target.value); } });
    return page('Clientes', null, h('div', { class: 'toolbar' }, search),
      rows.length ? h('div', { class: 'card table-wrap' }, h('table', null, h('thead', null, h('tr', null, ...['Cliente', 'Teléfono', 'Correo', 'Solicitudes', 'Confirmadas', 'Última cita'].map((t) => h('th', null, t)))),
        h('tbody', null, ...rows.map((c) => h('tr', null, h('td', null, h('a', { href: '#/citas?status=pending_review,awaiting_deposit,confirmed,completed,cancelled,no_show&q=' + encodeURIComponent(c.phone) }, c.client_name)),
          h('td', null, c.phone), h('td', null, c.email || '—'), h('td', null, c.total), h('td', null, c.confirmed), h('td', null, c.last_date ? fmtDate(c.last_date) : '—')))))) : h('p', { class: 'empty' }, 'Aún no hay clientes.'));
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
      { name: 'brandName', label: 'Nombre de la marca' }, { name: 'studioName', label: 'Estudio' },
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
    const [audit, backups] = await Promise.all([api('/audit'), api('/backups')]);
    const pw = [{ name: 'current', label: 'Contraseña actual', type: 'password', autocomplete: 'current-password' }, { name: 'next', label: 'Nueva contraseña', type: 'password', autocomplete: 'new-password', hint: 'Mínimo 10 caracteres, con letras y números.' }];
    return page('Seguridad y respaldos', null,
      h('div', { class: 'grid grid-2' },
        h('section', { class: 'card' }, h('h2', null, 'Cambiar contraseña'), buildForm(pw, {}, { submitLabel: 'Cambiar', onSubmit: async ({ obj }, form) => { await api('/password', { method: 'POST', body: obj }); form.reset(); ok('Contraseña actualizada. Se cerraron las demás sesiones.'); } })),
        h('section', { class: 'card' }, h('h2', null, 'Copias de seguridad'), h('p', { class: 'hint' }, 'Se crea una copia automática de la base de datos cada día. Las fotos y comprobantes están en la carpeta data/uploads del servidor: inclúyela en tus copias.'),
          h('div', { class: 'btns', style: 'margin:10px 0' }, h('button', { class: 'btn btn--rose', onclick: async () => { try { await api('/backups', { method: 'POST' }); ok('Respaldo creado.'); rerender(); } catch (e) { fail(e); } } }, 'Crear respaldo ahora')),
          listOrEmpty(backups.slice(0, 10), (b) => h('div', { class: 'row' }, h('div', { class: 'row__main' }, h('strong', null, fmtTs(b.created_at)), h('span', { class: 'small muted' }, `${Math.round(b.size / 1024)} KB`)), h('a', { class: 'btn btn--sm', href: '/api/admin/backups/' + encodeURIComponent(b.name) }, 'Descargar')), 'Aún no hay respaldos.'))),
      h('section', { class: 'card', style: 'margin-top:16px' }, h('h2', null, 'Registro de cambios administrativos'), h('div', { class: 'table-wrap' }, h('table', null,
        h('thead', null, h('tr', null, ...['Fecha', 'Usuario', 'Acción', 'Elemento', 'Detalle'].map((t) => h('th', null, t)))),
        h('tbody', null, ...audit.map((a) => h('tr', null, h('td', null, fmtTs(a.created_at)), h('td', null, a.admin_email), h('td', null, a.action), h('td', null, `${a.entity} ${a.entity_id}`), h('td', { class: 'dim small' }, a.details.slice(0, 140)))))))));
  }

  boot();
})();
