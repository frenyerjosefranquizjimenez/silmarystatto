'use strict';
const express = require('express');
const U = require('../util');
const A = require('../availability');
const B = require('../bookings');
const { publicSite } = require('../content');
const { clientUpload } = require('../uploads');
const { rateLimit } = require('../auth');
const { q } = require('../db');

const r = express.Router();
const noStore = (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); };

r.get('/site', noStore, (req, res) => res.json(publicSite()));

r.get('/availability/month', noStore, (req, res) => {
  const m = req.query.month || U.todayLocal().slice(0, 7);
  if (!U.isMonth(m)) throw U.bad('Mes no válido.');
  res.json({ month: m, today: U.todayLocal(), days: A.month(m), next: A.nextAvailable(6) });
});

r.get('/availability/day', noStore, (req, res) => {
  const date = req.query.date;
  if (!U.isDate(date)) throw U.bad('Fecha no válida.');
  const day = A.daySlots(date);
  let starts = null;
  if (req.query.service) {
    const svc = q.get('SELECT duration_minutes FROM services WHERE id = ? AND active = 1', U.int(req.query.service));
    if (svc) starts = A.validStarts(date, svc.duration_minutes, { excludeHoldToken: req.query.hold || null });
  }
  res.json({ ...day, starts });
});

const holdLimit = rateLimit({ windowMs: 10 * 60e3, max: 30 });
r.post('/holds', holdLimit, express.json(), (req, res) => {
  if (req.body.previous) B.releaseHold(req.body.previous);
  res.status(201).json(B.createHold({ date: req.body.date, start: req.body.start_time, serviceId: U.int(req.body.service_id), ip: req.ip }));
});
r.delete('/holds/:token', (req, res) => { B.releaseHold(req.params.token); res.json({ ok: true }); });
// navigator.sendBeacon (al cerrar la pestaña) solo puede enviar POST
r.post('/holds/:token/release', (req, res) => { B.releaseHold(req.params.token); res.status(204).end(); });

const bookingLimit = rateLimit({ windowMs: 60 * 60e3, max: 8, message: 'Has enviado demasiadas solicitudes. Intenta más tarde o escríbenos por WhatsApp.' });
r.post('/bookings', bookingLimit, clientUpload.any(), (req, res) => {
  const a = B.createPublicBooking(req.body, req.files, req.ip);
  res.status(201).json({ code: a.code, token: a.access_token, booking: B.clientView(a) });
});

const tokenOf = (req) => req.get('x-booking-token') || '';
r.get('/bookings/:code', noStore, (req, res) => res.json(B.clientView(B.findForClient(req.params.code, tokenOf(req)))));

const proofLimit = rateLimit({ windowMs: 60 * 60e3, max: 15 });
r.post('/bookings/:code/proof', proofLimit, clientUpload.any(), (req, res) => {
  const a = B.findForClient(req.params.code, tokenOf(req));
  res.json(B.clientView(B.uploadProof(a, req.files, req.body)));
});

r.post('/bookings/:code/cancel', express.json(), (req, res) => {
  const a = B.findForClient(req.params.code, tokenOf(req));
  const reason = U.str(req.body?.reason, { max: 300, label: 'Motivo' });
  res.json(B.clientView(B.cancel(a, { by: 'client', reason })));
});

module.exports = r;
