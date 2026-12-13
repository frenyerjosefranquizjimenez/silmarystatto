'use strict';
const { q, getSetting } = require('./db');
const D = require('./defaults');
const U = require('./util');
const A = require('./availability');

function matchesRecurrence(p, date) {
  const days = U.jsonParse(p.recurrence_days, []).map(Number);
  if (p.recurrence === 'weekly') return days.includes(U.weekday(date));
  if (p.recurrence === 'monthly') return days.includes(Number(date.slice(8, 10)));
  return true;
}
function inWindow(p, date) {
  return (!p.starts_on || p.starts_on <= date) && (!p.ends_on || p.ends_on >= date);
}
function isPromoActive(p, date = U.todayLocal()) {
  return !!p.active && inWindow(p, date) && matchesRecurrence(p, date);
}
function nextPromoDate(p, from = U.todayLocal()) {
  if (!p.active) return null;
  let d = p.starts_on && p.starts_on > from ? p.starts_on : U.addDays(from, 1);
  for (let i = 0; i < 400; i++, d = U.addDays(d, 1)) {
    if (p.ends_on && d > p.ends_on) return null;
    if (matchesRecurrence(p, d)) return d;
  }
  return null;
}

function publicPromo(p, extra = {}) {
  return {
    id: p.id, title: p.title, badge: p.badge, description: p.description, designs: p.designs, conditions: p.conditions,
    image: p.image, price_before: p.price_before, price_promo: p.price_promo, starts_on: p.starts_on, ends_on: p.ends_on,
    recurrence: p.recurrence, recurrence_days: U.jsonParse(p.recurrence_days, []), bookable: !!p.bookable, ...extra,
  };
}

function promotions() {
  const today = U.todayLocal();
  const all = q.all('SELECT * FROM promotions WHERE active = 1 ORDER BY sort, id');
  const active = []; const upcoming = [];
  for (const p of all) {
    if (isPromoActive(p, today)) active.push(publicPromo(p));
    else { const next = nextPromoDate(p, today); if (next) upcoming.push(publicPromo(p, { next_date: next })); }
  }
  upcoming.sort((a, b) => a.next_date.localeCompare(b.next_date));
  return { active, upcoming };
}

function publicSite() {
  const schedule = A.schedule();
  const booking = A.config();
  const cats = q.all(`SELECT c.id, c.name, c.slug, COUNT(i.id) AS count FROM portfolio_categories c
    LEFT JOIN portfolio_items i ON i.category_id = c.id GROUP BY c.id ORDER BY c.sort, c.id`);
  return {
    site: { ...D.site, ...(getSetting('site') || {}) },
    nav: (getSetting('nav') || D.nav).filter((n) => n.visible !== false),
    contact: { ...D.contact, ...(getSetting('contact') || {}) },
    seo: { ...D.seo, ...(getSetting('seo') || {}) },
    booking: {
      slotInterval: booking.slotInterval, holdMinutes: booking.holdMinutes, minNoticeHours: booking.minNoticeHours,
      maxDaysAhead: booking.maxDaysAhead, beneficiaryName: booking.beneficiaryName, depositInstructions: booking.depositInstructions,
      currency: booking.currency, scheduleConfigured: Object.values(schedule).some((d) => d.enabled), timezone: require('./config').TIMEZONE,
    },
    services: q.all('SELECT id, slug, name, description, duration_minutes, deposit_amount, requires_review FROM services WHERE active = 1 ORDER BY sort, id'),
    promotions: promotions(),
    categories: cats,
    portfolio: q.all('SELECT id, category_id, title, image, thumb, width, height, featured FROM portfolio_items ORDER BY sort, id'),
    flash: q.all('SELECT id, name, image, thumb, price, promo_price, size, exclusive, status FROM flash_designs WHERE active = 1 ORDER BY sort, id'),
    paymentMethods: q.all('SELECT id, name, details FROM payment_methods WHERE active = 1 ORDER BY sort, id'),
    policies: getSetting('policies') || D.policies,
    faq: getSetting('faq') || D.faq,
    aftercare: getSetting('aftercare') || D.aftercare,
    today: U.todayLocal(),
  };
}

module.exports = { publicSite, promotions, isPromoActive, nextPromoDate };
