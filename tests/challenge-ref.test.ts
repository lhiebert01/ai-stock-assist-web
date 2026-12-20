// Zero-to-One Challenge referral code (WO-PIGENAI-ZERO-TO-ONE-001 §3).
// Run: npm test  (node --test with type stripping and module mocks; no network, no Stripe calls)
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// ── Server: the checkout route, with the stripe module mocked ──────────────
const created: any[] = [];
mock.module('stripe', {
  defaultExport: class FakeStripe {
    checkout = {
      sessions: {
        create: async (params: any) => {
          created.push(params);
          return { id: 'cs_fake', url: 'https://checkout.example/cs_fake' };
        },
      },
    };
  },
});
const route = await import('../api/create-checkout-session.ts');
const { withChallengeRef } = route;
const handler = route.default;

const base = () => ({
  mode: 'payment' as const,
  line_items: [{ price: 'price_x', quantity: 1 }],
  metadata: { userId: 'u1', planId: 'pro' },
});

test('valid cookie: merges challenge_ref, upper-cased, keeps existing metadata', () => {
  const out = withChallengeRef(base(), 'a=1; z1_ref=abc123; b=2');
  assert.deepEqual(out.metadata, { userId: 'u1', planId: 'pro', challenge_ref: 'ABC123' });
  assert.deepEqual(out.payment_intent_data, { metadata: { challenge_ref: 'ABC123' } });
  assert.equal('subscription_data' in out, false);
});

test('payment mode keeps existing payment_intent_data fields and metadata', () => {
  const out = withChallengeRef(
    { ...base(), payment_intent_data: { description: 'd', metadata: { k: 'v' } } },
    'z1_ref=TEST01'
  );
  assert.deepEqual(out.payment_intent_data, { description: 'd', metadata: { k: 'v', challenge_ref: 'TEST01' } });
});

test('subscription mode uses subscription_data, never payment_intent_data', () => {
  const out = withChallengeRef(
    { mode: 'subscription', subscription_data: { metadata: { s: '1' } } },
    'z1_ref=TEST01'
  );
  assert.deepEqual(out.subscription_data, { metadata: { s: '1', challenge_ref: 'TEST01' } });
  assert.equal('payment_intent_data' in out, false);
  assert.deepEqual(out.metadata, { challenge_ref: 'TEST01' });
});

test('invalid or missing cookie: params returned unchanged, no challenge_ref key', () => {
  for (const c of [undefined, '', 'other=1', 'z1_ref=', 'z1_ref=abc', 'z1_ref=ABCDEFGHIJKLM', 'z1_ref=AB-123', 'z1_ref=AB%20C1', 'xz1_ref=ABCD']) {
    const p = base();
    const out = withChallengeRef(p, c);
    assert.equal(out, p, `cookie ${c}`);
    assert.deepEqual(out, base());
  }
});

test('length bounds: 4 and 12 accepted', () => {
  assert.equal(withChallengeRef(base(), 'z1_ref=abcd').metadata?.challenge_ref, 'ABCD');
  assert.equal(withChallengeRef(base(), 'z1_ref=abcdefghijk1').metadata?.challenge_ref, 'ABCDEFGHIJK1');
});

function fakeRes() {
  const r: any = { statusCode: 200, body: undefined };
  r.status = (c: number) => ((r.statusCode = c), r);
  r.json = (b: any) => ((r.body = b), r);
  return r;
}

async function callRoute(cookie?: string) {
  process.env.STRIPE_SECRET_KEY = 'sk_fake_not_real';
  process.env.VITE_STRIPE_PRICE_ID_PRO = 'price_pro';
  process.env.VITE_STRIPE_PRICE_ID_STARTER = 'price_starter';
  created.length = 0;
  const res = fakeRes();
  await handler(
    {
      method: 'POST',
      headers: cookie ? { cookie } : {},
      body: { planId: 'pro', userId: 'u1', email: 'e@example.com', returnUrl: 'https://aistockassist.com' },
    } as any,
    res
  );
  assert.equal(res.statusCode, 200);
  assert.equal(created.length, 1);
  return created[0];
}

const expectedToday = {
  payment_method_types: ['card'],
  line_items: [{ price: 'price_pro', quantity: 1 }],
  mode: 'payment',
  success_url: 'https://aistockassist.com/?session_id={CHECKOUT_SESSION_ID}',
  cancel_url: 'https://aistockassist.com',
  customer_email: 'e@example.com',
  metadata: { userId: 'u1', planId: 'pro' },
};

test('route /api/create-checkout-session without cookie: params exactly as before', async () => {
  const p = await callRoute();
  assert.equal(JSON.stringify(p), JSON.stringify(expectedToday));
});

test('route /api/create-checkout-session with z1_ref cookie: challenge_ref on session and payment intent', async () => {
  const p = await callRoute('z1_ref=test01');
  assert.deepEqual(p, {
    ...expectedToday,
    metadata: { userId: 'u1', planId: 'pro', challenge_ref: 'TEST01' },
    payment_intent_data: { metadata: { challenge_ref: 'TEST01' } },
  });
});

// ── Client: public/z1-ref.js in a fake browser ─────────────────────────────
const clientSrc = readFileSync(new URL('../public/z1-ref.js', import.meta.url), 'utf8');

function runClient(search: string, cookie = '', opts: { beacon?: boolean; protocol?: string } = {}) {
  const beacons: any[] = [];
  const fetches: any[] = [];
  const written: string[] = [];
  let jar = cookie;
  const document = {
    get cookie() { return jar; },
    set cookie(v: string) { written.push(v); jar = v.split(';')[0]; },
  };
  const navigator: any = opts.beacon === false ? {} : { sendBeacon: (u: string, b: any) => (beacons.push([u, b]), true) };
  const ctx = {
    window: { location: { search, protocol: opts.protocol || 'https:' } },
    document,
    navigator,
    URLSearchParams,
    Blob,
    JSON,
    fetch: (u: string, o: any) => (fetches.push([u, o]), Promise.resolve()),
  };
  vm.runInNewContext(clientSrc, ctx);
  return { beacons, fetches, written };
}

test('client: valid ref sets cookie upper-cased with attributes and sends one beacon', async () => {
  const r = runClient('?ref=test01&partner=x');
  assert.deepEqual(r.written, ['z1_ref=TEST01; Max-Age=2592000; Path=/; SameSite=Lax; Secure']);
  assert.equal(r.beacons.length, 1);
  assert.equal(r.beacons[0][0], 'https://pigenai.com/api/challenge/visit');
  assert.equal(r.beacons[0][1].type, 'text/plain');
  assert.deepEqual(JSON.parse(await r.beacons[0][1].text()), { code: 'TEST01', app: 'aistockassist' });
});

test('client: same code already in cookie refreshes cookie, no beacon', () => {
  const r = runClient('?ref=TEST01', 'z1_ref=TEST01');
  assert.equal(r.written.length, 1);
  assert.equal(r.beacons.length, 0);
});

test('client: newer code replaces older one and is reported', () => {
  const r = runClient('?ref=NEW1', 'z1_ref=OLD1');
  assert.equal(r.written[0].split(';')[0], 'z1_ref=NEW1');
  assert.equal(r.beacons.length, 1);
});

test('client: invalid or missing ref does nothing', () => {
  for (const s of ['', '?x=1', '?ref=', '?ref=abc', '?ref=ABCDEFGHIJKLM', '?ref=AB-12', '?ref=%3Cscript%3E']) {
    const r = runClient(s);
    assert.equal(r.written.length + r.beacons.length + r.fetches.length, 0, s);
  }
});

test('client: http omits Secure; no sendBeacon falls back to no-cors keepalive fetch', () => {
  const r = runClient('?ref=abcd', '', { beacon: false, protocol: 'http:' });
  assert.equal(r.written[0], 'z1_ref=ABCD; Max-Age=2592000; Path=/; SameSite=Lax');
  assert.equal(r.fetches.length, 1);
  assert.equal(r.fetches[0][1].mode, 'no-cors');
  assert.equal(r.fetches[0][1].keepalive, true);
});
