#!/usr/bin/env node
// Creates the AI Stock Assist products, prices, billing page settings and webhook events in Stripe
// (WO-ASA-PRICING-001). Safe to run again: it finds what exists by lookup key and changes nothing twice.
//   node --env-file=.env.local scripts/stripe-setup.mjs                    test key
//   node --env-file=.env.local scripts/stripe-setup.mjs --live             live key
//   node --env-file=.env.local scripts/stripe-setup.mjs --live --archive-old   after the site is deployed
// STRIPE_TEST_SECRET_KEY, when set, is used unless --live is given.
import Stripe from 'stripe';
import { APP, PRICES } from '../shared/plans.js';

const live = process.argv.includes('--live');
const key = live ? process.env.STRIPE_SECRET_KEY : process.env.STRIPE_TEST_SECRET_KEY;
if (!key) { console.error(`No ${live ? 'STRIPE_SECRET_KEY' : 'STRIPE_TEST_SECRET_KEY'} in the environment`); process.exit(1); }
if (/_live_/.test(key) !== live) { console.error('The key does not match the mode asked for. Stopping.'); process.exit(1); }
const stripe = new Stripe(key);

const PRODUCTS = {
  pack: { name: 'AI Stock Assist Pack', description: '5 stock analyses. One-time purchase. Credits do not expire.' },
  investor: { name: 'AI Stock Assist Investor', description: '15 stock analyses each month, with Word export.' },
  pro: { name: 'AI Stock Assist Pro', description: '40 stock analyses each month, with Multi-Stock Compare and Word export.' },
};
// Every one-time pack this app has ever sold. The old monthly "Premium-50" prices are not packs.
const OLD = ['price_1TG1j6G2UTIPy8Q7DhdWbVi2', 'price_1TG1e1G2UTIPy8Q7Qrbjx7sw', 'price_1ScBTOG2UTIPy8Q7e8PmTlC4', 'price_1ScBTIG2UTIPy8Q7DgOEFW6s'];
const EVENTS = ['checkout.session.completed', 'invoice.paid', 'invoice.payment_failed', 'customer.subscription.updated', 'customer.subscription.deleted'];

const ids = {};
for (const [item, want] of Object.entries(PRICES)) {
  const { data } = await stripe.prices.list({ lookup_keys: [want.lookup], limit: 1, expand: ['data.product'] });
  let price = data[0];
  if (price && (price.unit_amount !== want.cents || (price.recurring?.interval ?? null) !== want.interval)) throw new Error(`${want.lookup} exists with other terms`);
  const kind = want.plan ?? 'pack';
  if (!price) {
    ids[kind] ??= (await stripe.products.create({ ...PRODUCTS[kind], metadata: { app: APP, plan: kind } }, { idempotencyKey: `asa-product-${kind}-2026-12-23` })).id;
    price = await stripe.prices.create({
      product: ids[kind], currency: 'usd', unit_amount: want.cents, lookup_key: want.lookup,
      nickname: `${PRODUCTS[kind].name}${want.interval ? (want.interval === 'year' ? ', annual' : ', monthly') : ', 5 analyses'}`,
      metadata: { app: APP, item }, ...(want.interval ? { recurring: { interval: want.interval } } : {}),
    }, { idempotencyKey: `asa-price-${item}-2026-12-23` });
    console.log('created ', price.nickname, price.id);
  } else console.log('exists  ', price.nickname, price.id);
  ids[kind] ??= typeof price.product === 'string' ? price.product : price.product.id;
  ids[item] = price.id;
}

// The billing page: switch plan, cancel at period end, update card, see invoices.
const portal = {
  business_profile: { headline: 'AI Stock Assist: your plan and billing' },
  default_return_url: 'https://www.aistockassist.com/#pricing',
  metadata: { app: APP },
  features: {
    customer_update: { enabled: true, allowed_updates: ['email', 'address', 'tax_id'] },
    invoice_history: { enabled: true },
    payment_method_update: { enabled: true },
    subscription_cancel: { enabled: true, mode: 'at_period_end' },
    subscription_update: {
      enabled: true, default_allowed_updates: ['price'], proration_behavior: 'always_invoice',
      // Upgrades start now. Smaller plans and annual-to-monthly start at the next renewal.
      schedule_at_period_end: { conditions: [{ type: 'decreasing_item_amount' }, { type: 'shortening_interval' }] },
      products: ['investor', 'pro'].map((p) => ({ product: ids[p], prices: [ids[`${p}_month`], ids[`${p}_year`]] })),
    },
  },
};
const mine = (await stripe.billingPortal.configurations.list({ limit: 100, active: true })).data.find((c) => c.metadata?.app === APP);
const conf = mine ? await stripe.billingPortal.configurations.update(mine.id, portal) : await stripe.billingPortal.configurations.create(portal);
console.log(mine ? 'updated ' : 'created ', 'billing page settings', conf.id);

if (live) {
  const hook = (await stripe.webhookEndpoints.list({ limit: 100 })).data.find((w) => w.url === 'https://www.aistockassist.com/api/webhook');
  if (!hook) throw new Error('webhook endpoint not found');
  const enabled_events = [...new Set([...hook.enabled_events, ...EVENTS])];
  if (enabled_events.length > hook.enabled_events.length) await stripe.webhookEndpoints.update(hook.id, { enabled_events });
  console.log('webhook ', hook.id, enabled_events.join(', '));
}

if (process.argv.includes('--archive-old')) {
  for (const id of OLD) {
    const p = await stripe.prices.retrieve(id, { expand: ['product'] });
    if (p.product.default_price === id) await stripe.products.update(p.product.id, { default_price: '' });
    if (p.active) await stripe.prices.update(id, { active: false });
    if (p.product.active) await stripe.products.update(p.product.id, { active: false });
    const now = await stripe.prices.retrieve(id, { expand: ['product'] });
    console.log('archived', now.product.name, `$${now.unit_amount / 100}`, id, 'price active:', now.active, 'product active:', now.product.active);
  }
}
