// The Stripe webhook, with real signatures and a fake Stripe and database. Counts what was written.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import RealStripe from 'stripe';

const SECRET = 'whsec_test_fixture';
const real = new RealStripe('sk_fake_not_real');
let sub: any;
let subReads: any[] = [];
let calls: [string, any][] = [];
let dbError: string | null = null;

mock.module('stripe', {
  defaultExport: class {
    webhooks = real.webhooks;
    subscriptions = { retrieve: async () => subReads.shift() ?? sub };
  },
});
const q: any = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { id: 'u9' }, error: null }) };
mock.module('@supabase/supabase-js', {
  namedExports: {
    createClient: () => ({
      from: () => q,
      rpc: async (name: string, args: any) => (calls.push([name, args]), dbError ? { data: null, error: { message: dbError } } : { data: true, error: null }),
    }),
  },
});
process.env.STRIPE_SECRET_KEY = 'sk_fake_not_real';
process.env.STRIPE_WEBHOOK_SECRET = SECRET;
process.env.VITE_SUPABASE_URL = 'https://db.example';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'fake';
const { default: handler } = await import('../api/webhook.ts');

async function send(type: string, object: any, secret = SECRET) {
  calls = [];
  const payload = JSON.stringify({ id: 'evt_1', object: 'event', type, data: { object } });
  const req: any = {
    method: 'POST',
    headers: { 'stripe-signature': real.webhooks.generateTestHeaderString({ payload, secret }) },
    async *[Symbol.asyncIterator]() { yield Buffer.from(payload); },
  };
  const res: any = { statusCode: 200 };
  res.status = (c: number) => ((res.statusCode = c), res);
  res.send = res.json = (b: any) => ((res.body = b), res);
  await handler(req, res);
  return res;
}

const session = (o: any = {}) => ({
  id: 'cs_1', mode: 'payment', payment_status: 'paid', amount_total: 999, customer: 'cus_1',
  success_url: 'https://www.aistockassist.com/', cancel_url: '', metadata: { app: 'aistockassist', userId: 'u1', item: 'pack' }, ...o,
});
const makeSub = (o: any = {}) => ({
  id: 'sub_1', status: 'active', customer: 'cus_1', metadata: { app: 'aistockassist', userId: 'u1' },
  current_period_start: 1800000000, current_period_end: 1802678400, cancel_at_period_end: false, cancel_at: null,
  items: { data: [{ price: { id: 'price_1', lookup_key: 'asa_investor_month', metadata: { item: 'investor_month' } } }] },
  latest_invoice: { id: 'in_1', status: 'paid', amount_paid: 1900 }, ...o,
});

test('pack: 5 credits, tied to the Stripe session', async () => {
  await send('checkout.session.completed', session());
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], ['grant_pack', { p_user: 'u1', p_session: 'cs_1', p_credits: 5, p_cents: 999, p_customer: 'cus_1', p_legacy: false }]);
});

test('a checkout opened before the change still gets what it was sold', async () => {
  await send('checkout.session.completed', session({ metadata: { userId: 'u1', planId: 'pro' }, customer: null }));
  assert.equal(calls[0][1].p_credits, 50);
  assert.equal(calls[0][1].p_legacy, true);
});

test('nothing is granted: unpaid, other apps, unknown item, bad signature', async () => {
  for (const s of [
    session({ payment_status: 'unpaid' }),
    session({ metadata: { app: 'bookmobile', userId: 'u1', item: 'pack' } }),
    session({ metadata: { userId: 'u1', planId: 'pro' }, success_url: 'https://aeoanalyzers.example/' }),
    session({ metadata: { userId: 'u1', planId: 'pro' }, success_url: 'https://evil.example/?x=aistockassist.com' }),
    session({ metadata: { app: 'aistockassist', userId: 'u1', item: 'mystery' } }),
  ]) {
    const r = await send('checkout.session.completed', s);
    assert.deepEqual([r.statusCode, calls.length], [200, 0]);
  }
  const r = await send('checkout.session.completed', session(), 'whsec_wrong');
  assert.deepEqual([r.statusCode, calls.length], [400, 0]);
});

test('a database failure answers 500, so Stripe sends it again', async () => {
  dbError = 'down';
  assert.equal((await send('checkout.session.completed', session())).statusCode, 500);
  sub = makeSub();
  assert.equal((await send('invoice.paid', { subscription: 'sub_1' })).statusCode, 500);
  dbError = null;
});

test('paid invoice: plan applied with the right allowance (both event formats)', async () => {
  sub = makeSub();
  for (const inv of [{ subscription: 'sub_1' }, { parent: { subscription_details: { subscription: 'sub_1' } } }]) {
    await send('invoice.paid', inv);
    const [name, a] = calls[0];
    assert.deepEqual([calls.length, name, a.p_plan, a.p_total, a.p_paid, a.p_invoice, a.p_user], [1, 'apply_subscription', 'investor', 15, true, 'in_1', 'u1']);
  }
});

test('renewal not paid yet, or failed: reported as unpaid, nothing granted', async () => {
  sub = makeSub({ latest_invoice: { id: 'in_2', status: 'draft', amount_paid: 0 } });
  await send('customer.subscription.updated', { id: 'sub_1' });
  assert.equal(calls[0][1].p_paid, false);
  sub = makeSub({ status: 'past_due', latest_invoice: { id: 'in_2', status: 'open', amount_paid: 0 } });
  await send('invoice.payment_failed', { subscription: 'sub_1' });
  assert.deepEqual([calls[0][1].p_paid, calls[0][1].p_status, calls[0][1].p_invoice], [false, 'past_due', null]);
});

test('ended plan is ended; another app\'s subscription is left alone; first payment never made does nothing', async () => {
  sub = makeSub({ status: 'canceled' });
  await send('customer.subscription.deleted', { id: 'sub_1' });
  assert.deepEqual(calls, [['end_subscription', { p_user: 'u1', p_sub: 'sub_1' }]]);
  sub = makeSub({ metadata: { app: 'signalatlas' }, items: { data: [{ price: { id: 'price_x', lookup_key: null, metadata: {} } }] } });
  await send('customer.subscription.deleted', { id: 'sub_1' });
  assert.equal(calls.length, 0);
  sub = makeSub({ status: 'incomplete' });
  await send('invoice.payment_failed', { subscription: 'sub_1' });
  assert.equal(calls.length, 0);
});

test('state that changes while being applied is applied again', async () => {
  sub = makeSub();
  subReads = [makeSub({ status: 'past_due', latest_invoice: { id: 'in_1', status: 'open', amount_paid: 0 } })];
  await send('invoice.payment_failed', { subscription: 'sub_1' });
  assert.deepEqual(calls.map((c) => c[1].p_paid), [false, true]);
});
