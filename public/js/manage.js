/* Página privada del cliente: estado de la reserva, comprobante de pago y cancelación */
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
  const money = (n) => (n == null ? null : '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: Number(n) % 1 ? 2 : 0 }));
  const fmtDate = (d) => new Date(d + 'T12:00:00').toLocaleDateString('es-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const fmtTime = (t) => { if (!t) return ''; const [hh, mm] = t.split(':').map(Number); return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'a. m.' : 'p. m.'}`; };
  const statusLabel = { pending_review: 'En revisión', awaiting_deposit: 'Pendiente de depósito', confirmed: 'Confirmada', completed: 'Realizada', cancelled: 'Cancelada', no_show: 'No asistió' };
  const payLabel = { pending: 'Pago pendiente', proof_received: 'Comprobante recibido', in_review: 'Pago en revisión', verified: 'Pago verificado', rejected: 'Pago rechazado', not_required: 'Sin depósito' };
  let toastT;
  const toast = (m, err) => { const t = $('#toast'); t.textContent = m; t.hidden = false; t.classList.toggle('is-err', !!err); clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 4200); };
  const openModal = (...c) => { $('#modalBody').replaceChildren(...c); $('#modal').hidden = false; };
  const closeModal = () => { $('#modal').hidden = true; };
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); });

  // El token viaja en la URL solo la primera vez; luego se guarda en este dispositivo y se limpia de la barra de direcciones.
  const code = decodeURIComponent(location.pathname.split('/').pop() || '').toUpperCase();
  const params = new URLSearchParams(location.search);
  const KEY = 'sf_tok_' + code;
  let token = params.get('t') || sessionStorage.getItem(KEY) || '';
  if (!token) { try { token = (JSON.parse(localStorage.getItem('sf_bookings') || '[]').find((b) => b.code === code) || {}).token || ''; } catch {} }
  if (params.get('t')) { sessionStorage.setItem(KEY, token); history.replaceState(null, '', location.pathname); }

  let SITE = null;
  async function api(path, opts = {}) {
    const r = await fetch('/api/public' + path, { ...opts, headers: { ...(opts.headers || {}), 'X-Booking-Token': token } });
    let b = null; try { b = await r.json(); } catch {}
    if (!r.ok) throw new Error(b?.error || 'Error de conexión.');
    return b;
  }

  const box = $('#manage');
  async function load() {
    try {
      const [b, site] = await Promise.all([api('/bookings/' + encodeURIComponent(code)), SITE ? Promise.resolve(SITE) : api('/site')]);
      SITE = site;
      try { const l = JSON.parse(localStorage.getItem('sf_bookings') || '[]').filter((x) => x.code !== code); l.unshift({ code, token, date: b.date }); localStorage.setItem('sf_bookings', JSON.stringify(l.slice(0, 10))); } catch {}
      render(b);
    } catch (e) {
      box.replaceChildren(h('h2', null, 'No encontramos tu reserva'), h('p', { class: 'muted' }, e.message), h('a', { class: 'btn btn--rose', href: '/#reservar' }, 'Ir a reservar'));
    }
  }

  function timeline(b) {
    const steps = [
      ['Solicitud recibida', true],
      [b.date ? 'Fecha asignada' : 'Revisión de Silmarys', !!b.date],
      ['Depósito verificado', ['verified', 'not_required'].includes(b.payment_status)],
      ['Cita confirmada', ['confirmed', 'completed'].includes(b.status)],
    ];
    if (b.status === 'cancelled') return h('p', { class: 'notice notice--err' }, 'Esta cita fue cancelada.' + (b.cancel_reason ? ' Motivo: ' + b.cancel_reason : ''));
    return h('ol', { class: 'steps', style: 'margin-top:26px' }, ...steps.map(([label, done], i) => {
      const cur = !done && (i === 0 || steps[i - 1][1]);
      return h('li', { class: done ? 'is-done' : cur ? 'is-current' : '', style: 'font-size:.6rem' }, label);
    }));
  }

  function render(b) {
    const row = (k, v, cls) => (v ? h('div', null, h('dt', null, k), h('dd', { class: cls || null }, v)) : null);
    const beneficiary = SITE.booking.beneficiaryName;
    const methods = SITE.paymentMethods.length
      ? SITE.paymentMethods.map((m) => h('div', { class: 'paymethod' }, h('strong', null, m.name), h('p', null, m.details || 'Datos disponibles al confirmar tu solicitud.')))
      : [h('div', { class: 'paymethod' }, h('strong', null, 'Métodos de pago'), h('p', null, 'Silmarys te indicará los datos de pago.'))];
    const blocks = [];

    if (b.status === 'pending_review' && !b.date) blocks.push(h('p', { class: 'notice' }, 'Silmarys está revisando tu idea. Te propondrá fecha, hora y depósito; te avisaremos por correo.'));
    else if (b.status === 'pending_review' && b.deposit_amount == null) blocks.push(h('p', { class: 'notice' }, 'Tu horario está apartado. Silmarys revisará tu solicitud y te indicará el depósito para confirmarla.'));
    if (b.payment_status === 'rejected') blocks.push(h('p', { class: 'notice notice--err' }, 'Silmarys no pudo verificar tu pago.' + (b.reject_note ? ' Motivo: ' + b.reject_note : '') + ' Puedes subir un nuevo comprobante.'));
    if (['proof_received', 'in_review'].includes(b.payment_status)) blocks.push(h('p', { class: 'notice' }, 'Comprobante recibido. Tu cita queda pendiente hasta que Silmarys verifique que el dinero llegó a su cuenta.'));
    if (b.status === 'confirmed') blocks.push(h('p', { class: 'notice', style: 'border-color:rgba(159,211,176,.5)' }, '¡Tu cita está confirmada! Te enviaremos recordatorios antes de la fecha.'));

    if (b.can_upload_proof && b.deposit_amount > 0) {
      blocks.push(h('div', { class: 'paywarn paywarn--compact', style: 'margin-top:18px' },
        h('p', { class: 'paywarn__label' }, 'Importante'),
        h('p', { class: 'paywarn__title' }, 'TODOS LOS PAGOS DEBEN SER VERIFICADOS'),
        h('p', { class: 'paywarn__text' }, `Depósito requerido: `, h('strong', null, money(b.deposit_amount)), '. Beneficiario exacto: ', h('strong', { class: 'paywarn__name' }, beneficiary),
          '. No se acepta un pago enviado a otro nombre. Subir la captura no confirma la cita.'),
        SITE.booking.depositInstructions && h('p', { class: 'paywarn__text', style: 'margin-top:10px' }, SITE.booking.depositInstructions),
        h('div', { class: 'paymethods' }, ...methods)));
      blocks.push(proofForm());
    }

    box.replaceChildren(
      h('p', { class: 'eyebrow' }, 'Mi reserva'),
      h('h1', { style: 'font-size:clamp(1.8rem,5vw,2.6rem)' }, b.client_name.split(' ')[0] + ', este es el estado de tu cita'),
      h('div', { class: 'code' }, b.code), ' ',
      h('span', { class: 'status-pill st-' + b.status }, statusLabel[b.status]), ' ',
      b.date && b.status !== 'cancelled' && h('span', { class: 'status-pill', style: 'color:var(--muted)' }, payLabel[b.payment_status]),
      timeline(b),
      h('dl', { class: 'summary' },
        row('Servicio', b.service),
        row('Promoción', b.promotion && `${b.promotion.title}${b.promotion.price_promo != null ? ' — ' + money(b.promotion.price_promo) : ''}`),
        row('Diseño flash', b.flash && b.flash.name),
        row('Fecha', b.date ? fmtDate(b.date) : 'Por definir'),
        row('Hora', b.start_time && fmtTime(b.start_time)),
        row('Depósito', b.deposit_amount == null ? 'Por confirmar' : b.deposit_amount > 0 ? money(b.deposit_amount) : 'No requiere', 'hl'),
        row('Comprobantes enviados', b.proofs.length ? String(b.proofs.length) : ''),
        row('Contacto', `${b.phone} · ${b.email}`),
        row('Idea', b.description)),
      ...blocks,
      h('div', { class: 'wnav' },
        b.can_cancel ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => confirmCancel() }, 'Cancelar cita') : h('span'),
        waLink(b) && h('a', { class: 'btn btn--rose', href: waLink(b), target: '_blank', rel: 'noopener' }, 'Escribir a Silmarys')),
      h('p', { class: 'small muted', style: 'margin-top:20px' }, 'Para reprogramar, escríbele a Silmarys con tu código. Revisa las ', h('a', { href: '/#politicas' }, 'políticas de reserva'), '.'));
  }

  function waLink(b) {
    const n = String(SITE.contact.whatsapp || '').replace(/\D/g, '');
    return n ? `https://wa.me/${n}?text=${encodeURIComponent(`Hola Silmarys, te escribo por mi reserva ${b.code}.`)}` : null;
  }

  function proofForm() {
    const input = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/heic,application/pdf' });
    const label = h('span', null, '📎 Toca para adjuntar la captura o comprobante');
    input.addEventListener('change', () => { label.textContent = input.files[0] ? '✓ ' + input.files[0].name : '📎 Toca para adjuntar la captura o comprobante'; });
    const method = h('select', { class: 'input' }, ...(SITE.paymentMethods.length ? SITE.paymentMethods.map((m) => h('option', { value: m.name }, m.name)) : [h('option', { value: '' }, 'Método de pago')]));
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
    const btn = h('button', { class: 'btn btn--rose', type: 'button', onclick: async () => {
      btn.disabled = true;
      try { const b = await api(`/bookings/${encodeURIComponent(code)}/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: reason.value }) }); closeModal(); toast('Tu cita fue cancelada.'); render(b); }
      catch (e) { toast(e.message, true); btn.disabled = false; }
    } }, 'Sí, cancelar');
    const pol = SITE.policies.find((p) => p.key === 'cancelaciones');
    openModal(h('h3', null, '¿Cancelar tu cita?'),
      h('p', { class: 'muted' }, pol?.body ? 'Política de cancelación: ' + pol.body : 'Revisa la política de cancelación antes de continuar. El depósito se gestiona según las políticas de Silmarys.'),
      reason, h('div', { class: 'wnav' }, h('button', { class: 'btn btn--ghost', type: 'button', 'data-close': '' }, 'No, volver'), btn));
  }

  if (!token) box.replaceChildren(h('h2', null, 'Enlace incompleto'), h('p', { class: 'muted' }, 'Abre el enlace completo que recibiste al reservar.'), h('a', { class: 'btn btn--rose', href: '/' }, 'Ir al sitio'));
  else load();
})();
