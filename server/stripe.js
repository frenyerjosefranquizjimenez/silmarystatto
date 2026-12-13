'use strict';
// Stripe Checkout para depósitos. Sin dependencias: usa la API REST de Stripe y verifica la firma
// del webhook (HMAC-SHA256 con STRIPE_WEBHOOK_SECRET) igual que la librería oficial.
// Nunca se guardan datos de tarjetas: el cliente paga en la página segura de Stripe.
const crypto = require('crypto');
const cfg = require('./config');
const { q, tx, apptEvent } = require('./db');
const U = require('./util');
const N = require('./notify');

const S = cfg.STRIPE;
const isLiveKey = (k) => /^(sk|rk)_live_/.test(k);

function status() {
  if (!S.secretKey) return { ready: false, mode: null, reason: 'Falta STRIPE_SECRET_KEY' };
  if (isLiveKey(S.secretKey) && !S.allowLive) return { ready: false, mode: 'live', reason: 'Clave LIVE bloqueada: usa una clave de prueba (sk_test_…) o define STRIPE_ALLOW_LIVE=1' };
  if (!S.webhookSecret) return { ready: false, mode: isLiveKey(S.secretKey) ? 'live' : 'test', reason: 'Falta STRIPE_WEBHOOK_SECRET (sin webhook no se puede confirmar el pago)' };
  return { ready: true, mode: isLiveKey(S.secretKey) ? 'live' : 'test', reason: '' };
}

function canPayOnline(a) {
  return status().ready && a.status === 'awaiting_deposit' && a.deposit_amount > 0 && ['pending', 'rejected'].includes(a.payment_status);
}

// Codifica objetos anidados en el formato application/x-www-form-urlencoded que usa Stripe
function form(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v == null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v, key, out); else out.append(key, String(v));
  }
  return out;
}

async function createCheckout(a) {
  if (!canPayOnline(a)) throw U.bad('El pago en línea no está disponible para esta reserva.');
  const cents = Math.round(a.deposit_amount * 100);
  const brand = (require('./db').getSetting('site') || {}).brandName || 'Depósito';
  const base = `${cfg.SITE_URL}/reserva/${a.code}`;
  const body = form({
    mode: 'payment',
    client_reference_id: a.code,
    customer_email: a.email || undefined,
    success_url: `${base}?pago=ok`,
    cancel_url: `${base}?pago=cancelado`,
    line_items: { 0: { quantity: 1, price_data: { currency: S.currency, unit_amount: cents, product_data: { name: `Depósito de cita ${a.code} — ${brand}` } } } },
    metadata: { appointment_id: a.id, code: a.code, kind: 'deposit' },
    payment_intent_data: { metadata: { appointment_id: a.id, code: a.code, kind: 'deposit' } },
  });
  const r = await fetch(`${S.apiBase}/v1/checkout/sessions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${S.secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded',
      // Evita sesiones duplicadas si el cliente pulsa dos veces en pocos segundos
      'Idempotency-Key': `dep-${a.id}-${cents}-${Math.floor(Date.now() / 30000)}`,
    },
    body,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.url) {
    console.error('[stripe] Error al crear Checkout:', r.status, data?.error?.message);
    throw new U.HttpError(502, 'No se pudo iniciar el pago en línea. Intenta de nuevo en unos minutos.');
  }
  q.run('UPDATE appointments SET stripe_session_id = ?, updated_at = ? WHERE id = ?', data.id, Date.now(), a.id);
  apptEvent(a.id, 'stripe_checkout', data.id, 'client');
  return { url: data.url };
}

// Verificación de la firma "Stripe-Signature: t=…,v1=…" (tolerancia de 5 minutos)
function verifySignature(raw, header, secret = S.webhookSecret, toleranceSec = 300) {
  if (!secret || !header || !Buffer.isBuffer(raw)) return false;
  let t = null; const sigs = [];
  for (const p of String(header).split(',')) {
    const [k, v] = p.split('=');
    if (k === 't') t = Number(v);
    if (k === 'v1' && v) sigs.push(v);
  }
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${t}.`).update(raw).digest('hex');
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

function handleEvent(event) {
  if (!event?.id || !event.type) throw U.bad('Evento no válido.');
  const fresh = q.run('INSERT OR IGNORE INTO stripe_events(id, type, created_at) VALUES(?,?,?)', event.id, event.type, Date.now()).changes;
  if (!fresh) return { duplicate: true };
  try { return processEvent(event); } catch (e) {
    // Si falla, se olvida el evento para que el reintento automático de Stripe lo vuelva a procesar
    q.run('DELETE FROM stripe_events WHERE id = ?', event.id);
    throw e;
  }
}

function processEvent(event) {
  const types = ['checkout.session.completed', 'checkout.session.async_payment_succeeded'];
  if (!types.includes(event.type)) return { ignored: true };
  const s = event.data?.object || {};
  if (s.payment_status !== 'paid') return { ignored: true, reason: 'not_paid' };
  const B = require('./bookings');
  const W = require('./workflow');
  const a = B.get(U.int(s.metadata?.appointment_id));
  if (!a || a.code !== s.metadata?.code) { console.warn('[stripe] Pago sin cita asociada:', s.id); return { ignored: true, reason: 'no_appointment' }; }
  q.run('UPDATE stripe_events SET appointment_id = ? WHERE id = ?', a.id, event.id);
  const amount = Math.round(Number(s.amount_total || 0)) / 100;
  const ref = String(s.payment_intent || s.id);
  const now = Date.now();
  if (q.get('SELECT 1 FROM incomes WHERE reference = ?', ref)) return { duplicate: true };
  tx(() => {
    q.run('INSERT INTO incomes(appointment_id,amount,method,concept,reference,kind,created_at) VALUES(?,?,?,?,?,?,?)', a.id, amount, 'Stripe', 'Depósito pagado en línea', ref, 'deposit', now);
    q.run('INSERT INTO payment_events(appointment_id,from_status,to_status,amount,method,note,actor,created_at) VALUES(?,?,?,?,?,?,?,?)',
      a.id, a.payment_status, 'verified', amount, 'Stripe', `Confirmado por webhook de Stripe (${ref})`, 'stripe', now);
    q.run(`UPDATE appointments SET payment_status = 'verified', updated_at = ? WHERE id = ?`, now, a.id);
  });
  apptEvent(a.id, 'payment', `Depósito de ${amount} pagado con Stripe`, 'stripe');
  const live = B.ACTIVE.includes(a.status);
  N.notifyAdmin('deposit_paid', B.get(a.id), { amount, warning: live ? '' : 'ATENCIÓN: la cita ya no estaba activa (cancelada o rechazada). Revisa si corresponde un reembolso desde Stripe.' });
  let updated = B.get(a.id);
  if (live) {
    updated = W.recompute(a.id, 'stripe', { confirmEvent: 'payment_verified' });
    if (updated.status !== 'confirmed') N.notifyClient('payment_received', updated);
  }
  return { ok: true, status: updated.status };
}

module.exports = { status, canPayOnline, createCheckout, verifySignature, handleEvent };
