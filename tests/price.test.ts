// The share price a user types, and the dates shown beside it (WO-ASA-EDGAR-001).
import test from 'node:test';
import assert from 'node:assert/strict';
import { localDate, parsePrice } from '../src/lib/price.ts';
import { formatDate } from '../src/lib/formatters.ts';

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
