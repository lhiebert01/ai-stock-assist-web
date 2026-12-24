// The share price a user types, and the dates shown beside it (WO-ASA-EDGAR-001).
import test from 'node:test';
import assert from 'node:assert/strict';
import { localDate, lookupUrl, parsePaste, parsePrice, priceAgainstEstimate, pricePrompt } from '../src/lib/price.ts';
import { formatDate, formatPrice, humanMoney, oldStatements, ratingColor, ratingWords, sharePct, watchLines } from '../src/lib/formatters.ts';

test('accepts one plain positive number', () => {
  for (const [typed, n] of [['201.25', 201.25], [' $1,234.56 ', 1234.56], ['750,000', 750000], ['.85', 0.85], ['0.01', 0.01]] as const) {
    assert.equal(parsePrice(typed), n, typed);
  }
});

test('refuses zero, negatives, words and anything ambiguous', () => {
  for (const typed of ['', ' ', '0', '0.00', '-5', '$', '.', 'abc', '12,50', '1,23,456', '1.2.3', '1e5', '12 13', 'NaN', 'Infinity', '100000000', '€20']) {
    assert.equal(parsePrice(typed), null, JSON.stringify(typed));
  }
});

test('a calendar date is shown as that day in every time zone', () => {
  const keep = process.env.TZ;
  for (const tz of ['America/Los_Angeles', 'UTC', 'Asia/Tokyo']) {
    process.env.TZ = tz;
    assert.equal(formatDate('2026-12-24'), 'Dec 24, 2026', tz);
    assert.equal(localDate(new Date(2026, 0, 5, 23, 30)), '2026-01-05', tz);
  }
  process.env.TZ = keep ?? '';
});

const T4 = ['VZ', 'SHEL', 'T', 'BRK-B'];
test('reads prices out of pasted text', () => {
  const cases: [string, Record<string, string>][] = [
    ['VZ 51.34, T 24.44', { VZ: '51.34', T: '24.44' }],
    ['VZ\t51.34\nT\t24.44\r\nBRK.B\t$1,234.56', { VZ: '51.34', T: '24.44', 'BRK-B': '1234.56' }],
    ['Ticker\tPrice\nVZ\t51.34', { VZ: '51.34' }],
    ['VZ Verizon Communications Inc. $51.29 +0.85%', { VZ: '51.29' }],
    ['| Ticker | Company | Share Price (USD) |\n|---|---|---|\n| VZ | Verizon Communications Inc. | $51.29 |\n| T | AT&T Inc. | $24.44 |\n| **SHEL** | Shell plc | 97.47 |', { VZ: '51.29', T: '24.44', SHEL: '97.47' }],
    ['T AT&T Inc. +0.12 (+0.49%) $24.44 Vol 31.2M Mkt cap $171.9B', { T: '24.44' }],
    ['Verizon (VZ): $51.29', { VZ: '51.29' }],
    ['vz 51.34\nt 24.44', { VZ: '51.34', T: '24.44' }],
    ['$51.29 VZ', { VZ: '51.29' }],
    ['VZ 51.34 T 24.44 SHEL 97.47', { VZ: '51.34', T: '24.44', SHEL: '97.47' }],
    ['VZ Verizon 5G 2026-12-24 15:20 51.29', { VZ: '51.29' }],
    ['VZ 51.34\nVZ 99.99', { VZ: '51.34' }],
  ];
  for (const [text, want] of cases) assert.deepEqual(parsePaste(text, T4), want, text);
});

test('does not guess: unclear amounts and other tickers are left out', () => {
  for (const text of ['', 'VZ', 'VZ 51,34', 'VZ -5', 'VZ 0', 'VZ 4.2%', 'VZ 4.2 %', 'VZ €45.10', 'VZ $216B', 'VZ $216.5 billion', 'AAPL 201.10', 'AT&T Inc. 24.44', 'it is at t 24.44']) {
    assert.deepEqual(parsePaste(text, T4), {}, JSON.stringify(text));
  }
});

test('the prompt and the link name the ticker', () => {
  assert.equal(pricePrompt(['VZ', 'SHEL', 'T']), 'Give me a table of the latest closing share price in U.S. dollars for these tickers: VZ, SHEL, T. Columns: Ticker, Company, Share Price (USD).');
  assert.equal(lookupUrl('BRK-B'), 'https://www.nasdaq.com/market-activity/stocks/brk.b');
});

test('the price is described against the estimate', () => {
  assert.equal(priceAgainstEstimate(24.44, 25.73), 'Your price of $24.44 is 5% below this estimate.');
  assert.equal(priceAgainstEstimate(51.29, 47.49), 'Your price of $51.29 is 8% above this estimate.');
  assert.match(priceAgainstEstimate(20, 20), /about the same/);
});

test('amounts, small shares, and old statements', () => {
  assert.equal(humanMoney(837371), '$0.84M');
  assert.equal(humanMoney(22.42e9), '$22.42B');
  assert.equal(humanMoney(-130.52e6), '-$130.52M');
  assert.equal(formatPrice(-0.12), '-$0.12');
  assert.equal(sharePct(0.004), '0.4%');
  assert.equal(sharePct(0.0004), 'less than 0.1%');
  const s = (m: number) => ({ data_vintage: { age_months: m } }) as never;
  assert.equal(oldStatements(s(9)), null);
  assert.equal(ratingWords({ rating: 'BUY' } as never, s(11.8)), 'BUY, on statements 12 months old');
  assert.equal(ratingWords({ rating: 'BUY' } as never, s(3)), 'BUY');
  assert.equal(ratingWords({ rating: 'NOT_RATED', not_rated_reason: 'INSUFFICIENT_DATA' } as never, s(12)), 'Not enough data to rate');
  assert.equal(ratingColor('BUY, on statements 12 months old'), ratingColor('BUY'));
});

test('round amounts drop their zeros; old bullets are not doubled', () => {
  assert.deepEqual([891e6, 891.5e6, 2e9, -3e9, 0].map((n) => humanMoney(n)), ['$891M', '$891.50M', '$2B', '-$3B', '$0.00']);
  const lines = { intro: 'The gap closes if:', items: ['ROE reaches 15%'] };
  assert.deepEqual(watchLines(['The gap closes if:', '• ROE reaches 15%']), lines);
  assert.deepEqual(watchLines(['The gap closes if:', 'ROE reaches 15%']), lines);
  assert.deepEqual(watchLines([]), { intro: '', items: [] });
});
