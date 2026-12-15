/* Página privada del cliente: seguimiento de su solicitud, diseño, presupuesto, fecha, pago y mensajes */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return el;
  }
  const money = (n) => (n == null ? null : '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 }));
  const fmtDate = (d) => new Date(d + 'T12:00:00').toLocaleDateString('es-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const fmtTime = (t) => { if (!t) return ''; const [hh, mm] = t.split(':').map(Number); return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'a. m.' : 'p. m.'}`; };
  const fmtTs = (ms) => new Date(ms).toLocaleString('es-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const statusLabel = {
    pending_review: 'Nueva solicitud', in_review: 'En revisión', design_pending: 'Diseño por aprobar', quote_sent: 'Presupuesto enviado',
    awaiting_deposit: 'Esperando depósito', confirmed: 'Cita confirmada', completed: 'Cita completada', cancelled: 'Cancelada', rejected: 'Rechazada', no_show: 'No asistió',
  };
  const payLabel = { pending: 'Pago pendiente', proof_received: 'Comprobante recibido', in_review: 'Pago en revisión', verified: 'Pago verificado', rejected: 'Pago rechazado', not_required: 'Sin depósito' };
  let toastT;
  const toast = (m, err) => { const t = $('#toast'); t.textContent = m; t.hidden = false; t.classList.toggle('is-err', !!err); clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 4200); };
  const openModal = (...c) => { $('#modalBody').replaceChildren(...c); $('#modal').hidden = false; };
  const closeModal = () => { $('#modal').hidden = true; };
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); });

  // El token viaja en la URL solo la primera vez; luego se guarda en este dispositivo y se limpia de la barra de direcciones.
  const code = decodeURIComponent(location.pathname.split('/').pop() || '').toUpperCase();
  const params = new URLSearchParams(location.search);
  const payReturn = params.get('pago'); // vuelta desde Stripe Checkout: ok | cancelado
  const KEY = 'sf_tok_' + code;
  let token = params.get('t') || sessionStorage.getItem(KEY) || '';
  if (!token) { try { token = (JSON.parse(localStorage.getItem('sf_bookings') || '[]').find((b) => b.code === code) || {}).token || ''; } catch {} }
  if (params.get('t')) sessionStorage.setItem(KEY, token);
  if (location.search) history.replaceState(null, '', location.pathname);

  let SITE = null; let B = null;
  async function api(path, opts = {}) {
    const headers = { ...(opts.headers || {}), 'X-Booking-Token': token };
    if (opts.json) { headers['Content-Type'] = 'application/json'; opts = { ...opts, body: JSON.stringify(opts.json) }; }
    const r = await fetch('/api/public' + path, { ...opts, headers });
    let b = null; try { b = await r.json(); } catch {}
    if (!r.ok) throw new Error(b?.error || 'Error de conexión.');
    return b;
  }
  const act = async (path, body, msg, btn) => {
    if (btn) btn.disabled = true;
    try { render(await api(`/bookings/${encodeURIComponent(code)}${path}`, { method: 'POST', json: body || {} })); if (msg) toast(msg); closeModal(); }
    catch (e) { toast(e.message, true); if (btn) btn.disabled = false; }
  };

  const box = $('#manage');
  async function load() {
    try {
      const [b, site] = await Promise.all([api('/bookings/' + encodeURIComponent(code)), SITE ? Promise.resolve(SITE) : api('/site')]);
      SITE = site;
      brand();
      try { const l = JSON.parse(localStorage.getItem('sf_bookings') || '[]').filter((x) => x.code !== code); l.unshift({ code, token, date: b.date }); localStorage.setItem('sf_bookings', JSON.stringify(l.slice(0, 10))); } catch {}
      render(b);
      return b;
    } catch (e) {
      box.replaceChildren(h('h2', null, 'No encontramos tu reserva'), h('p', { class: 'muted' }, e.message), h('a', { class: 'btn btn--rose', href: '/#reservar' }, 'Ir a reservar'));
      return null;
    }
  }
  function brand() {
    const n = $('.brand__name'); if (n && SITE.site.brandName) n.textContent = SITE.site.brandName;
    if (SITE.site.logo) { const m = $('.brand__mono'); if (m) m.replaceWith(h('img', { class: 'brand__logo', src: SITE.site.logo, alt: '' })); }
  }
  const artist = () => (SITE?.site?.brandName || 'el estudio');

  // Progreso según lo que aplica a esta solicitud
  function progress(b) {
    if (b.status === 'cancelled') return h('p', { class: 'notice notice--err' }, 'Esta cita fue cancelada.' + (b.cancel_reason ? ' Motivo: ' + b.cancel_reason : ''));
    if (b.status === 'rejected') return h('p', { class: 'notice notice--err' }, 'Tu solicitud no pudo ser aceptada.' + (b.reject_reason ? ' Motivo: ' + b.reject_reason : ''));
    const steps = [['Solicitud', true]];
    if (b.designs.length) steps.push(['Diseño', b.flags.design]);
    if (b.quote_sent_at) steps.push(['Presupuesto', b.flags.quote]);
    steps.push(['Fecha', b.flags.date]);
    if (b.deposit_amount > 0) steps.push(['Depósito', b.flags.paid]);
    steps.push(['Confirmada', ['confirmed', 'completed'].includes(b.status)]);
    return h('ol', { class: 'steps', style: 'margin-top:26px' }, ...steps.map(([label, done], i) => {
      const cur = !done && steps.slice(0, i).every((s) => s[1]);
      return h('li', { class: done ? 'is-done' : cur ? 'is-current' : '', style: 'font-size:.6rem' }, label);
    }));
  }

  function nextStepNotice(b) {
    const s = b.status;
    if (s === 'pending_review' && !b.date) return `Recibimos tu idea. ${artist()} la revisará y te enviará el diseño, el presupuesto y una fecha. Te avisaremos por correo.`;
    if (s === 'pending_review' && b.deposit_amount == null) return `Tu horario está apartado. ${artist()} revisará tu solicitud y te indicará el depósito.`;
    if (s === 'in_review') return `${artist()} está trabajando en tu solicitud. Te avisaremos cuando haya novedades.`;
    if (s === 'design_pending') return 'Tienes un diseño por revisar: apruébalo o pide cambios más abajo.';
    if (s === 'quote_sent') return 'Revisa la propuesta: acepta el presupuesto y confirma la fecha para continuar.';
    if (s === 'awaiting_deposit' && ['proof_received', 'in_review'].includes(b.payment_status)) return 'Recibimos tu comprobante. Tu cita queda pendiente hasta que se verifique que el dinero llegó.';
    if (s === 'awaiting_deposit') return 'Último paso: paga el depósito para confirmar tu cita.';
    if (s === 'confirmed') return '¡Tu cita está confirmada! Te enviaremos un recordatorio 24 horas antes.';
    if (s === 'completed') return '¡Gracias por tu visita! Revisa los cuidados de tu tatuaje en el sitio.';
    return null;
  }

  // Imagen del diseño: se descarga con el token en la cabecera (nunca en la URL)
  async function designMedia(d) {
    const holder = h('div', { class: 'pcard__media' }, h('div', { class: 'spinner' }));
    try {
      const r = await fetch(`/api/public/bookings/${encodeURIComponent(code)}/designs/${d.id}/file`, { headers: { 'X-Booking-Token': token } });
      if (!r.ok) throw new Error();
      const url = URL.createObjectURL(await r.blob());
      if (d.mime === 'application/pdf') holder.replaceChildren(h('a', { class: 'btn btn--ghost', href: url, target: '_blank', rel: 'noopener' }, 'Abrir diseño (PDF)'));
      else if (d.mime === 'image/heic') holder.replaceChildren(h('a', { class: 'btn btn--ghost', href: url, download: 'diseno.heic' }, 'Descargar diseño (HEIC)'));
      else holder.replaceChildren(h('a', { href: url, target: '_blank', rel: 'noopener' }, h('img', { src: url, alt: 'Diseño propuesto' })));
    } catch { holder.replaceChildren(h('p', { class: 'muted small' }, 'No se pudo cargar la imagen.')); }
    return holder;
  }

  function designBlock(b) {
    const d = b.designs[0];
    if (!d) return null;
    const media = h('div'); designMedia(d).then((m) => media.replaceWith(m));
    const label = { sent: 'Pendiente de tu aprobación', approved: 'Aprobado', changes_requested: 'Pediste cambios' }[d.status] || d.status;
    const actions = d.status === 'sent' && ['design_pending', 'quote_sent', 'in_review', 'awaiting_deposit'].includes(b.status) ? h('div', { class: 'wnav', style: 'margin-top:14px' },
      h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => {
        const ta = h('textarea', { class: 'input', maxlength: 2000, placeholder: '¿Qué te gustaría cambiar? Sé lo más específico/a posible.' });
        const send = h('button', { class: 'btn btn--rose', type: 'button', onclick: () => act(`/designs/${d.id}/respond`, { action: 'changes', comment: ta.value }, 'Enviamos tus comentarios.', send) }, 'Enviar cambios');
        openModal(h('h3', null, 'Pedir cambios al diseño'), ta, h('div', { class: 'wnav' }, h('button', { class: 'btn btn--ghost', type: 'button', 'data-close': '' }, 'Volver'), send));
      } }, 'Pedir cambios'),
      h('button', { class: 'btn btn--rose', type: 'button', onclick: (e) => act(`/designs/${d.id}/respond`, { action: 'approve' }, '¡Diseño aprobado!', e.currentTarget) }, 'Aprobar diseño')) : null;
    return h('section', { class: 'pcard' }, h('div', { class: 'pcard__head' }, h('h3', null, 'Diseño propuesto'), h('span', { class: 'status-pill st-' + (d.status === 'approved' ? 'confirmed' : 'awaiting_deposit') }, label)),
      media, d.note && h('p', { class: 'pcard__note' }, d.note), d.client_comment && h('p', { class: 'muted small' }, 'Tus comentarios: ' + d.client_comment), actions);
  }

  function quoteBlock(b) {
    if (!b.quote_sent_at) return null;
    const dep = b.deposit_mode === 'percent' ? `${money(b.deposit_amount)} (${b.deposit_value}% del total)` : money(b.deposit_amount);
    return h('section', { class: 'pcard' }, h('div', { class: 'pcard__head' }, h('h3', null, 'Presupuesto'),
      h('span', { class: 'status-pill st-' + (b.quote_accepted_at ? 'confirmed' : 'awaiting_deposit') }, b.quote_accepted_at ? 'Aceptado' : 'Por aceptar')),
    h('dl', { class: 'summary' },
      h('div', null, h('dt', null, 'Precio final'), h('dd', { class: 'hl' }, money(b.price_final))),
      h('div', null, h('dt', null, 'Depósito'), h('dd', null, b.deposit_amount > 0 ? dep : 'No requiere')),
      b.session_minutes && h('div', null, h('dt', null, 'Duración estimada'), h('dd', null, `${Math.floor(b.session_minutes / 60) ? Math.floor(b.session_minutes / 60) + ' h ' : ''}${b.session_minutes % 60 ? (b.session_minutes % 60) + ' min' : ''}`)),
      b.paid_total > 0 && h('div', null, h('dt', null, 'Pagado'), h('dd', null, money(b.paid_total))),
      b.balance != null && h('div', null, h('dt', null, 'Saldo pendiente'), h('dd', null, money(b.balance)))),
    b.quote_note && h('p', { class: 'pcard__note' }, b.quote_note),
    b.can_accept_quote && h('div', { class: 'wnav', style: 'margin-top:4px' }, h('span'),
      h('button', { class: 'btn btn--rose', type: 'button', onclick: (e) => act('/accept-quote', {}, 'Presupuesto aceptado.', e.currentTarget) }, 'Aceptar presupuesto')));
  }

  function dateBlock(b) {
    if (!b.date) return null;
    const pending = b.can_confirm_date;
    return h('section', { class: 'pcard' }, h('div', { class: 'pcard__head' }, h('h3', null, pending ? 'Fecha propuesta' : 'Fecha de tu cita'),
      pending ? h('span', { class: 'status-pill st-awaiting_deposit' }, 'Por confirmar') : null),
    h('p', { class: 'pcard__date' }, fmtDate(b.date), h('br'), h('span', { class: 'muted' }, `${fmtTime(b.start_time)} – ${fmtTime(b.end_time)}`)),
    pending && h('p', { class: 'muted small' }, 'Este horario está apartado para ti. Si no te funciona, escríbenos en los mensajes de abajo.'),
    pending && h('div', { class: 'wnav', style: 'margin-top:4px' }, h('span'),
      h('button', { class: 'btn btn--rose', type: 'button', onclick: (e) => act('/confirm-date', {}, 'Fecha confirmada.', e.currentTarget) }, 'Confirmar fecha')));
  }

  function payBlock(b) {
    if (!(b.deposit_amount > 0) || !(b.can_pay_online || b.can_upload_proof)) return [];
    const out = [];
    const beneficiary = SITE.booking.beneficiaryName;
    out.push(h('div', { class: 'paywarn paywarn--compact', style: 'margin-top:18px' },
      h('p', { class: 'paywarn__label' }, 'Importante'),
      h('p', { class: 'paywarn__title' }, 'TODOS LOS PAGOS DEBEN SER VERIFICADOS'),
      h('p', { class: 'paywarn__text' }, 'Depósito requerido: ', h('strong', null, money(b.deposit_amount)), '. ',
        b.can_pay_online ? 'Puedes pagar con tarjeta en la página segura de Stripe (tu cita se confirma automáticamente cuando Stripe confirma el pago)' : '',
        b.can_pay_online && b.can_upload_proof ? ' o enviar ' : (b.can_upload_proof ? 'Envía ' : ''),
        b.can_upload_proof ? ['el depósito a nombre exacto de ', h('strong', { class: 'paywarn__name' }, beneficiary), ' y subir tu comprobante (subir la captura no confirma la cita: se verifica manualmente)'] : '', '.'),
      SITE.booking.depositInstructions && h('p', { class: 'paywarn__text', style: 'margin-top:10px' }, SITE.booking.depositInstructions)));
    if (b.can_pay_online) {
      out.push(h('div', { style: 'margin-top:16px' }, h('button', { class: 'btn btn--rose btn--block', type: 'button', onclick: async (e) => {
        const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Abriendo pago seguro…';
        try { const r = await api(`/bookings/${encodeURIComponent(code)}/checkout`, { method: 'POST', json: {} }); location.href = r.url; }
        catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = `Pagar depósito con tarjeta · ${money(b.deposit_amount)}`; }
      } }, `Pagar depósito con tarjeta · ${money(b.deposit_amount)}`), h('p', { class: 'hint', style: 'text-align:center;margin-top:8px' }, 'Pago procesado por Stripe. No guardamos los datos de tu tarjeta.')));
    }
    if (b.can_upload_proof && SITE.paymentMethods.length) {
      out.push(h('div', { class: 'paymethods', style: 'margin-top:16px' }, ...SITE.paymentMethods.map((m) => h('div', { class: 'paymethod' }, h('strong', null, m.name), h('p', null, m.details || 'Datos disponibles al confirmar tu solicitud.')))));
      out.push(proofForm());
    }
    return out;
  }

  const msgNodes = (messages) => (messages.length ? messages.map((m) => h('div', { class: 'msg msg--' + m.sender },
    m.kind === 'changes_request' && h('span', { class: 'msg__tag' }, m.sender === 'admin' ? 'Solicitud de cambios' : 'Cambios pedidos'),
    h('p', null, m.body), h('time', null, `${m.sender === 'admin' ? artist() : 'Tú'} · ${fmtTs(m.created_at)}`))) : [h('p', { class: 'muted small' }, 'Aún no hay mensajes.')]);
  function chatBlock(b) {
    const list = h('div', { class: 'chat', id: 'chatList' }, ...msgNodes(b.messages));
    requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; });
    if (!b.can_message) return h('section', { class: 'pcard' }, h('h3', null, 'Mensajes'), list);
    const ta = h('textarea', { class: 'input', maxlength: 3000, rows: 3, placeholder: 'Escribe tu mensaje…' });
    const send = h('button', { class: 'btn btn--rose', type: 'submit' }, 'Enviar');
    const refs = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/heic', multiple: true, 'aria-label': 'Subir más referencias' });
    refs.addEventListener('change', async () => {
      if (!refs.files.length) return;
      const fd = new FormData(); [...refs.files].slice(0, 5).forEach((f) => fd.append('references', f, f.name));
      try { render(await api(`/bookings/${encodeURIComponent(code)}/references`, { method: 'POST', body: fd })); toast('Referencias enviadas.'); } catch (e) { toast(e.message, true); }
      refs.value = '';
    });
    return h('section', { class: 'pcard' }, h('h3', null, 'Mensajes con ' + artist()), h('p', { class: 'hint', style: 'margin:-4px 0 10px' }, `También puedes verlos y responder desde el chat 💬 de la página principal: solo escribe el correo (${b.email}) o el teléfono de tu reserva.`), list,
      h('form', { class: 'chat__form', onsubmit: (e) => { e.preventDefault(); if (!ta.value.trim()) return; act('/messages', { body: ta.value }, 'Mensaje enviado.', send); } }, ta,
        h('div', { class: 'wnav', style: 'margin-top:10px' },
          ['pending_review', 'in_review', 'design_pending', 'quote_sent', 'awaiting_deposit'].includes(b.status) ? h('label', { class: 'btn btn--ghost btn--sm', style: 'position:relative;overflow:hidden' }, refs, '📎 Subir más referencias') : h('span'),
          send)));
  }

  function render(b) {
    B = b;
    const row = (k, v, cls) => (v ? h('div', null, h('dt', null, k), h('dd', { class: cls || null }, v)) : null);
    const notice = nextStepNotice(b);
    const blocks = [];
    if (payReturn === 'ok' && !['confirmed', 'completed'].includes(b.status) && b.payment_status !== 'verified') blocks.push(h('p', { class: 'notice' }, 'Estamos recibiendo la confirmación de tu pago de Stripe. Esta página se actualizará en unos segundos.'));
    if (payReturn === 'cancelado') blocks.push(h('p', { class: 'notice notice--warn' }, 'El pago no se completó. Puedes intentarlo de nuevo cuando quieras.'));
    if (b.payment_status === 'rejected') blocks.push(h('p', { class: 'notice notice--err' }, 'No se pudo verificar tu pago.' + (b.reject_note ? ' Motivo: ' + b.reject_note : '') + ' Puedes intentarlo de nuevo.'));
    if (notice && !['cancelled', 'rejected'].includes(b.status)) blocks.push(h('p', { class: 'notice' + (b.status === 'confirmed' ? ' notice--ok' : '') }, notice));

    box.replaceChildren(
      h('p', { class: 'eyebrow' }, 'Mi solicitud'),
      h('h1', { style: 'font-size:clamp(1.8rem,5vw,2.6rem)' }, b.client_name.split(' ')[0] + ', este es el estado de tu cita'),
      h('div', { class: 'code' }, b.code), ' ',
      h('span', { class: 'status-pill st-' + b.status }, statusLabel[b.status] || b.status), ' ',
      b.date && b.deposit_amount > 0 && !['cancelled', 'rejected'].includes(b.status) && h('span', { class: 'status-pill', style: 'color:var(--muted)' }, payLabel[b.payment_status]),
      progress(b),
      ...blocks,
      designBlock(b), quoteBlock(b), dateBlock(b), ...payBlock(b),
      h('details', { class: 'pcard', open: !b.quote_sent_at && !b.designs.length ? true : null }, h('summary', null, h('strong', null, 'Detalles de tu solicitud')),
        h('dl', { class: 'summary' },
          row('Servicio', b.service),
          row('Promoción', b.promotion && `${b.promotion.title}${b.promotion.price_promo != null ? ' — ' + money(b.promotion.price_promo) : ''}`),
          row('Diseño flash', b.flash && b.flash.name),
          row('Estilo', b.tattoo_type), row('Tamaño', b.size), row('Zona', b.body_part), row('Presupuesto estimado', b.budget),
          row('Fecha preferida', b.preferred_date && fmtDate(b.preferred_date) + (b.preferred_time ? ' · ' + b.preferred_time : '')),
          row('Referencias enviadas', b.references ? String(b.references) : ''),
          row('Comprobantes enviados', b.proofs.length ? String(b.proofs.length) : ''),
          row('Contacto', `${b.phone} · ${b.email}`),
          row('Idea', b.description),
          row('Solicitada', fmtTs(b.created_at)))),
      chatBlock(b),
      h('div', { class: 'wnav' },
        b.can_cancel ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => confirmCancel() }, 'Cancelar cita') : h('span'),
        waLink(b) && h('a', { class: 'btn btn--rose', href: waLink(b), target: '_blank', rel: 'noopener' }, 'Escribir por WhatsApp')),
      h('p', { class: 'small muted', style: 'margin-top:20px' }, 'Este enlace es privado: no lo compartas. Revisa las ', h('a', { href: '/#politicas' }, 'políticas de reserva'), '.'));
  }

  function waLink(b) {
    const n = String(SITE.contact.whatsapp || '').replace(/\D/g, '');
    return n ? `https://wa.me/${n}?text=${encodeURIComponent(`Hola, te escribo por mi reserva ${b.code}.`)}` : null;
  }

  function proofForm() {
    const input = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/heic,application/pdf' });
    const label = h('span', null, '📎 Toca para adjuntar la captura o comprobante');
    input.addEventListener('change', () => { label.textContent = input.files[0] ? '✓ ' + input.files[0].name : '📎 Toca para adjuntar la captura o comprobante'; });
    const method = h('select', { class: 'input' }, ...SITE.paymentMethods.map((m) => h('option', { value: m.name }, m.name)));
    const note = h('input', { class: 'input', maxlength: 300, placeholder: 'Nota opcional' });
    const btn = h('button', { class: 'btn btn--rose btn--block', type: 'submit' }, 'Enviar comprobante');
    return h('form', { class: 'form', style: 'margin-top:18px', onsubmit: async (e) => {
      e.preventDefault();
      if (!input.files[0]) { toast('Adjunta tu comprobante.', true); return; }
      const fd = new FormData(); fd.append('proof', input.files[0]); fd.append('method', method.value); fd.append('note', note.value);
      btn.disabled = true; btn.textContent = 'Subiendo…';
      try { const b = await api(`/bookings/${encodeURIComponent(code)}/proof`, { method: 'POST', body: fd }); toast('Comprobante recibido.'); render(b); }
      catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = 'Enviar comprobante'; }
    } },
      h('div', { class: 'field field--full' }, h('label', null, 'Subir comprobante de pago'), h('div', { class: 'dropzone' }, input, label)),
      h('div', { class: 'field' }, h('label', null, 'Método'), method),
      h('div', { class: 'field' }, h('label', null, 'Nota'), note),
      h('div', { class: 'field field--full' }, btn));
  }

  function confirmCancel() {
    const reason = h('textarea', { class: 'input', maxlength: 300, placeholder: 'Motivo (opcional)' });
    const btn = h('button', { class: 'btn btn--rose', type: 'button', onclick: () => act('/cancel', { reason: reason.value }, 'Tu cita fue cancelada.', btn) }, 'Sí, cancelar');
    const pol = SITE.policies.find((p) => p.key === 'cancelaciones');
    openModal(h('h3', null, '¿Cancelar tu cita?'),
      h('p', { class: 'muted' }, pol?.body ? 'Política de cancelación: ' + pol.body : 'Revisa la política de cancelación antes de continuar. El depósito se gestiona según las políticas del estudio.'),
      reason, h('div', { class: 'wnav' }, h('button', { class: 'btn btn--ghost', type: 'button', 'data-close': '' }, 'No, volver'), btn));
  }

  // Tras volver de Stripe, el webhook puede tardar unos segundos: se consulta de nuevo unas veces.
  async function pollAfterPayment(n = 0) {
    if (n > 8 || !B || ['confirmed', 'completed'].includes(B.status) || B.payment_status === 'verified') return;
    setTimeout(async () => { await load(); pollAfterPayment(n + 1); }, 2500);
  }

  // Mensajes nuevos de la artista: se consultan cada 8 s mientras la pestaña está visible y se marcan como leídos.
  const lastId = (msgs) => (msgs.length ? msgs[msgs.length - 1].id : 0);
  async function markRead() { try { await api(`/bookings/${encodeURIComponent(code)}/messages/read`, { method: 'POST', json: {} }); } catch {} }
  async function pollMessages() {
    if (!B || document.hidden) return;
    try {
      const m = await api(`/bookings/${encodeURIComponent(code)}/messages`);
      if (lastId(m.messages) !== lastId(B.messages)) {
        const fromArtist = m.messages.filter((x) => x.id > lastId(B.messages) && x.sender === 'admin').length;
        B.messages = m.messages;
        const list = $('#chatList');
        if (list) { list.replaceChildren(...msgNodes(m.messages)); list.scrollTop = list.scrollHeight; }
        if (fromArtist) toast(`Nuevo mensaje de ${artist()}.`);
      }
      if (m.unread) markRead();
    } catch {}
  }
  setInterval(pollMessages, 8000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pollMessages(); });

  if (!token) box.replaceChildren(h('h2', null, 'Enlace incompleto'), h('p', { class: 'muted' }, 'Abre el enlace completo que recibiste al hacer tu solicitud.'), h('a', { class: 'btn btn--rose', href: '/' }, 'Ir al sitio'));
  else load().then((b) => { if (b) markRead(); if (payReturn === 'ok') pollAfterPayment(); });
})();
