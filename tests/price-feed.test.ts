import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
mock.module('../src/services/stockApi.ts', { namedExports: { API_URL: '' } });
const { bestPerformer, percent, shownReport, longDate } = await import('../src/lib/priceFeed.ts');
const { ticks, inRange, tableRows } = await import('../src/lib/chartScale.ts');
const { PRICE_METRICS, PRICE_SECTION } = await import('../src/lib/metricsDictionary.ts');
import { readFileSync } from 'node:fs';

const card = (ticker: string, ytd: number | null, extra = {}) => ({
  ticker, price: 51.29, price_feed: { available: true, changes: [{ id: 'ytd', label: 'Year to date', pct: ytd }] }, ...extra,
}) as never;
const settings = { enabled: true, hide_stored: false, credit: 'c', hidden_note: 'Plan ended.' };

test('percentages: sign, one decimal, never "-0.0%"', () => {
  assert.deepEqual([4.24, -4.25, 0.04, -0.04, 0, 1234.5].map(percent), ['+4.2%', '-4.2%', '0.0%', '0.0%', '0.0%', '+1,234.5%']);
  assert.equal(longDate('2026-12-23'), 'December 23, 2026');
});

test('Best Performer needs two companies with a price history', () => {
  assert.equal(bestPerformer([card('A', 5), card('B', null)]), null);
  assert.equal(bestPerformer([card('A', -5), card('B', -2)])!.ticker, 'B');
  assert.match(bestPerformer([card('A', 5), card('B', 2)])!.label, /of the two/);
  assert.match(bestPerformer([card('A', 5), card('B', 2), card('C', null)])!.note!, /2 companies/);
});

test('hiding stored prices takes out every one, and leaves typed prices and other reports alone', () => {
  const chosen = card('VZ', 5, { price_close_on: '2026-12-24' }), typed = card('T', 5);
  const r = { snapshots: [chosen, typed], recommendations: { VZ: { rating: 'BUY', text: 'At $51.29 it passes. $51.295 is not it.', has_recommendation: true } } as never,
    analysis: 'VZ at $51.29\n- **Income focus:** T\n- **Momentum focus:** VZ (BUY)\nend', summary: 'VZ costs $51.29.' };
  assert.equal(shownReport(settings, r).snapshots, r.snapshots);
  for (const s of [{ ...settings, hide_stored: true }, null]) {          // told to hide, or no answer yet
    const v = shownReport(s, r);
    assert.deepEqual(v.snapshots.map((x) => [x.price, x.price_feed]), [[null, undefined], [51.29, undefined]]);
    assert.ok(!/\$51\.29(?!\d)/.test(v.recommendations.VZ.text + v.analysis + v.summary));
    assert.ok(v.recommendations.VZ.text.includes('$51.295') && !v.analysis!.includes('Momentum') && v.analysis!.includes('Income'));
    assert.ok(v.note);
  }
  assert.match(r.summary, /51\.29/);                                      // the saved report itself is unchanged
  const old = { snapshots: [{ ticker: 'KO', price: 5 }] as never[], recommendations: {}, analysis: 'x', summary: null };
  assert.equal(shownReport(null, old).snapshots, old.snapshots);
});

test('chart ranges start from the close they are measured from', () => {
  const days: [string, number][] = [['2021-12-23', 1], ['2025-12-24', 2], ['2025-12-31', 3], ['2026-01-02', 4], ['2026-06-24', 5], ['2026-11-24', 6], ['2026-12-01', 7], ['2026-12-24', 8]];
  const first = (id: never) => inRange(days, id)[0][0];
  assert.deepEqual(['1M', '6M', 'YTD', '1Y', '5Y'].map((r) => first(r as never)), ['2026-11-24', '2026-06-24', '2025-12-31', '2025-12-24', '2021-12-23']);
  assert.deepEqual(inRange([['2026-03-31', 1], ['2026-04-30', 2]], '1M').length, 2);
  assert.deepEqual(tableRows(days, '5Y').map((r) => r[0]), ['2026-12-24', '2026-11-24', '2026-06-24', '2026-01-02', '2025-12-31', '2021-12-23']);
  for (const [lo, hi] of [[21.3, 29.7], [0.4, 0.9], [150, 1240], [50, 50]]) {
    const t = ticks(lo, hi, 4);
    assert.ok(t[0] <= lo && t.at(-1)! >= hi && t.length >= 2 && t.length <= 8);
  }
});

test('the wording never calls a price live or current, names no estimate of worth, and gives no advice', () => {
  const landing = readFileSync('src/components/MarketingLanding.tsx', 'utf8');
  const text = JSON.stringify([PRICE_METRICS, PRICE_SECTION]) + landing.slice(landing.indexOf('const PRICE_FEATURES'), landing.indexOf('const stats'));
  for (const bad of [/\blive\b/i, /current/i, /fair (market )?value/i, /patience/i, /entry price/i, /real-?time/i, /\$\d/]) assert.doesNotMatch(text, bad);
});
