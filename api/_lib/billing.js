// Shared by the Stripe routes. Plain JavaScript so Vercel and `node --test` load the same file.
import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';
import { APP, PRICES, PLAN_ANALYSES } from '../../shared/plans.js';

const SITE = 'https://www.aistockassist.com';
const SITES = ['https://aistockassist.com', SITE];

export const getStripe = () => (process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null);

export function getDb() {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

/** supabase-js returns errors instead of throwing. Throw, so a failed write is never reported as done. */
export async function must(query) {
  const { data, error } = await query;
  if (error) throw new Error(`database: ${error.message}`);
  return data;
}

/** The signed-in user, proven by their session token. Never trust an id sent in the body. */
export async function requireUser(req, db) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return null;
  const { data, error } = await db.auth.getUser(h.slice(7));
  return error ? null : data.user;
}

/** Where Stripe sends the customer back: our own site only (or localhost with a test key). */
export function returnOrigin(req) {
  const o = req.headers.origin || '';
  if (SITES.includes(o)) return o;
  if (/^http:\/\/localhost:\d+$/.test(o) && /^[sr]k_test_/.test(process.env.STRIPE_SECRET_KEY || '')) return o;
  return SITE;
}

/** Find a price by lookup key and refuse to sell it if Stripe disagrees with the published price. */
export async function resolvePrice(stripe, key) {
  const want = PRICES[key];
  const { data } = await stripe.prices.list({ lookup_keys: [want.lookup], active: true, limit: 1 });
  const p = data[0];
  if (!p || p.unit_amount !== want.cents || p.currency !== 'usd' || (p.recurring?.interval ?? null) !== want.interval) {
    throw new Error(`Stripe price ${want.lookup} is missing or does not match the published price`);
  }
  return p.id;
}

/** One Stripe customer per account, created on first purchase. */
export async function ensureCustomer(stripe, db, user) {
  const profile = await must(db.from('user_profiles').select('stripe_customer_id').eq('id', user.id).single());
  if (profile.stripe_customer_id) return profile.stripe_customer_id;
  const c = await stripe.customers.create(
    { email: user.email, metadata: { app: APP, userId: user.id } },
    { idempotencyKey: `asa-customer-${user.id}` }
  );
  await must(db.from('user_profiles').update({ stripe_customer_id: c.id }).eq('id', user.id));
  return c.id;
}

const priceKeyOf = (price) =>
  Object.keys(PRICES).find((k) => price?.metadata?.item === k || price?.lookup_key === PRICES[k].lookup);

/** The Stripe account is shared: every app's events arrive here. Ours carry our stamp or our price. */
export const isOurs = (sub) => sub.metadata?.app === APP || Boolean(priceKeyOf(sub.items?.data?.[0]?.price));

export async function openSubscriptions(stripe, customer) {
  const { data } = await stripe.subscriptions.list({ customer, status: 'all', limit: 100 });
  return data.filter((s) => isOurs(s) && ['active', 'trialing', 'past_due', 'unpaid', 'paused'].includes(s.status));
}

const iso = (s) => new Date(s * 1000).toISOString();

/**
 * Bring the account in line with what Stripe says NOW, whatever event told us to look. Reads again
 * after writing, so two events handled at the same moment still end on the latest state.
 */
export async function syncSubscription(stripe, db, id) {
  let last = '';
  for (let i = 0; i < 4; i++) {
    const sub = await stripe.subscriptions.retrieve(id, { expand: ['latest_invoice'] });
    if (!isOurs(sub)) return 'foreign';
    const item = sub.items.data[0];
    const start = sub.current_period_start ?? item.current_period_start;
    const end = sub.current_period_end ?? item.current_period_end;
    const inv = sub.latest_invoice;
    const seen = JSON.stringify([sub.status, item.price.id, start, end, sub.cancel_at_period_end, sub.cancel_at, inv?.id, inv?.status]);
    if (seen === last) return sub.status;
    last = seen;

    if (sub.status === 'incomplete' || sub.status === 'incomplete_expired') return sub.status; // never paid
    const customer = typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
    let userId = sub.metadata?.userId;
    if (!userId) userId = (await must(db.from('user_profiles').select('id').eq('stripe_customer_id', customer).maybeSingle()))?.id;
    if (!userId) throw new Error(`no account for subscription ${sub.id}`);

    if (sub.status === 'canceled') {
      await must(db.rpc('end_subscription', { p_user: userId, p_sub: sub.id }));
      continue;
    }
    const key = priceKeyOf(item.price);
    if (!key || !PRICES[key].plan) throw new Error(`subscription ${sub.id} has an unknown price ${item.price.id}`);
    const { plan, interval } = PRICES[key];
    const paid = inv?.status === 'paid' && (sub.status === 'active' || sub.status === 'trialing');
    await must(db.rpc('apply_subscription', {
      p_user: userId, p_sub: sub.id, p_customer: customer, p_plan: plan, p_interval: interval,
      p_status: sub.status, p_start: iso(start), p_end: iso(end),
      p_cancel: Boolean(sub.cancel_at_period_end || sub.cancel_at), p_total: PLAN_ANALYSES[plan], p_paid: paid,
      p_invoice: paid ? inv.id : null, p_cents: paid ? inv.amount_paid : 0,
    }));
  }
  return 'unsettled';
}
