// Picking a run up again after the connection goes (WO-ASA-QA-FIXES-001 Part B).
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

class ApiError extends Error { status: number; constructor(m: string, status: number) { super(m); this.status = status; } }
let refreshed = 0;
mock.module('../src/services/stockApi.ts', { namedExports: { API_URL: 'http://x', ApiError, getAuthHeaders: async () => ({}) } });
mock.module('../src/supabase.ts', { namedExports: { supabase: { auth: { refreshSession: async () => { refreshed++; } }, rpc: async () => ({ data: [{ ticker: 'VZ', price: '51.34', entered_on: '2026-12-20' }], error: null }) } } });

// Waits end at once, so no test sleeps.
const g = globalThis as unknown as Record<string, unknown>;
const real = setTimeout;
g.setTimeout = ((f: () => void) => real(f, 0)) as never;
g.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
g.window = { addEventListener() {}, removeEventListener() {} };
const store = new Map<string, string>();
g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };

const { followRun, startRun, runError, Offline, rememberRun, pendingRun, forgetRun, lastPrices } = await import('../src/services/runs.ts');
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const bad = (status: number, detail = '') => ({ ok: false, status, json: async () => ({ detail }) });
const script = (steps: unknown[]) => { const seen: string[] = []; g.fetch = async (u: string, o: { body?: string }) => { seen.push(o.body ?? u); const s = steps.shift(); if (s instanceof Error) throw s; return s; }; return seen; };

test('a lost connection only pauses: the finished run is still collected', async () => {
  const links: boolean[] = [];
  script([ok({ state: 'working', tickers: [] }), new TypeError('Load failed'), new TypeError('Load failed'), bad(502), ok({ state: 'done', tickers: [], result: { a: 1 } })]);
  const v = await followRun('id', () => {}, (c) => links.push(c));
  assert.equal(v?.state, 'done');
  assert.deepEqual(links, [true, false, false, false, true]);
});

test('an expired sign-in is renewed, then reported if it cannot be', async () => {
  script([bad(401), ok({ state: 'done', tickers: [] })]);
  assert.equal((await followRun('id', () => {}, () => {}))?.state, 'done');
  assert.equal(refreshed, 1);
  script([bad(401), bad(401), bad(401), bad(401)]);
  await assert.rejects(followRun('id', () => {}, () => {}), (e: Error) => /sign-in has expired/.test(runError(e)));
});

test('leaving the page stops the asking', async () => {
  const c = new AbortController(); c.abort();
  assert.equal(await followRun('id', () => {}, () => {}, c.signal), null);
});

test('a lost reply repeats the same request id', async () => {
  const sent = script([new TypeError('Load failed'), bad(503), ok({ id: 'r1' })]);
  await startRun('r1', ['VZ'], 'Growth & Quality', false, { VZ: 1 }, {});
  assert.equal(sent.length, 3);
  assert.deepEqual(new Set(sent.map((b) => JSON.parse(b).request_id)), new Set(['r1']));
});

test('a refusal is not repeated, and the network is blamed only when it was the network', async () => {
  const sent = script([bad(409, 'You already have three analyses running.')]);
  await assert.rejects(startRun('r', ['VZ'], 'Growth & Quality', false, { VZ: 1 }, {}), (e: Error) => runError(e) === 'You already have three analyses running.');
  assert.equal(sent.length, 1);
  assert.match(runError(new Offline()), /could not reach our server/);
  for (const e of [new ApiError('', 500), new ApiError('', 404), new Error('x is undefined')]) assert.doesNotMatch(runError(e), /reach|network|connection/i);
});

test('a run is remembered for its own user, with the typed prices', () => {
  rememberRun({ id: 'r', userId: 'u', tickers: ['VZ'], methodology: 'Growth & Quality', typed: { VZ: '51.34' } });
  assert.equal(pendingRun('u')?.typed.VZ, '51.34');
  assert.equal(pendingRun('other'), null);
  forgetRun();
  assert.equal(pendingRun('u'), null);
  store.set('asa_run', '{broken');
  assert.equal(pendingRun('u'), null);
});

test('last prices are numbers with their date', async () => {
  assert.deepEqual(await lastPrices(['VZ']), { VZ: { price: 51.34, date: '2026-12-20' } });
});
