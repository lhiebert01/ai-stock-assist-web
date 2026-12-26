import { useEffect, useState } from 'react';
import type { AIRecommendation, StockSnapshot } from '../types/stock';
import { API_URL } from '../services/stockApi';

/** Closing prices from the price source (WO-ASA-MARKETSTACK-001). The server owns
 * the switch and the wording; until it answers, the page behaves as if it is off. */
export interface PriceFeedSettings { enabled: boolean; hide_stored: boolean; credit: string; hidden_note: string }

let asked: Promise<PriceFeedSettings | null> | null = null;
let known: PriceFeedSettings | null = null;

function ask(): Promise<PriceFeedSettings | null> {
  asked ??= fetch(`${API_URL}/api/price-feed`, { signal: AbortSignal.timeout(20_000) })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((s) => { known = s && typeof s.enabled === 'boolean' ? s : null; if (!known) asked = null; return known; });
  return asked;
}

export function usePriceFeed(): PriceFeedSettings | null {
  const [settings, set] = useState(known);
  useEffect(() => {
    if (settings) return;
    let live = true;
    void ask().then((s) => { if (live && s) set(s); });
    return () => { live = false; };
  }, [settings]);
  return settings;
}

export interface PriceChange { id: string; label: string; pct: number | null; from?: string; note?: string; total?: number }
export interface TimingSignal { id: string; name: string; result: string; text: string; computed: boolean }
export interface PriceFeed {
  available: boolean;
  note?: string;
  as_of?: string;
  last_close?: number;
  basis?: string;
  changes?: PriceChange[];
  growth?: PriceChange[];
  range52?: { low: number | null; low_on?: string; high: number | null; high_on?: string; note?: string };
  timing?: { title: string; lead: string; count: number; signals: TimingSignal[]; closing: string };
}

/** "December 23, 2026" */
export function longDate(iso: string): string {
  return new Date(`${iso.slice(0, 10)}T00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

/** -4.2%, with a plus sign for a rise and none for zero. Same rule as the server. */
export function percent(x: number): string {
  const r = Math.round(x * 10) / 10;
  if (r === 0) return '0.0%';
  return `${r > 0 ? '+' : ''}${r.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

export const priceChange = (s: StockSnapshot, id: string): number | null =>
  s.price_feed?.changes?.find((c) => c.id === id)?.pct ?? null;

/** The highest year-to-date change, once two companies have one. */
export function bestPerformer(snapshots: StockSnapshot[]): { label: string; ticker: string; pct: number; note: string | null } | null {
  const have = snapshots.filter((s) => priceChange(s, 'ytd') != null);
  if (have.length < 2) return null;
  const s = have.reduce((a, b) => (priceChange(b, 'ytd')! > priceChange(a, 'ytd')! ? b : a));
  return {
    label: snapshots.length === 2 ? 'Best Performer of the two (year to date)' : 'Best Performer (year to date)',
    ticker: s.ticker, pct: priceChange(s, 'ytd')!,
    note: have.length < snapshots.length ? `Of the ${have.length} companies with a price history` : null,
  };
}

export const hasClosingPrices = (snapshots: StockSnapshot[]) => snapshots.some((s) => s.price_close_on || s.price_feed?.available);

interface Shown {
  snapshots: StockSnapshot[];
  recommendations: Record<string, AIRecommendation>;
  analysis: string | null;
  summary: string | null;
  /** Why something is missing, in one line. */
  note: string | null;
}

/** What may be shown of a report. Everything, unless the server says to hide stored
 * prices, or has not answered yet and so might. Reports without any are untouched. */
export function shownReport(settings: PriceFeedSettings | null, r: Omit<Shown, 'note'>): Shown {
  if (!r.snapshots.some((s) => s.price_feed || s.price_close_on) || (settings && !settings.hide_stored)) return { ...r, note: null };
  const recommendations = { ...r.recommendations };
  let { analysis, summary } = r;
  const snapshots = r.snapshots.map((s) => {
    const { price_feed: _feed, price_close_on: close, ...rest } = s;
    if (!close) return rest;
    if (s.price != null) {
      const shown = `$${s.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      const out = (t: string) => t.split(shown).map((part, i) => (i > 0 && /^\d/.test(part) ? shown + part : i > 0 ? `(price not shown)${part}` : part)).join('');
      if (analysis) analysis = out(analysis);
      if (summary) summary = out(summary);
      const rec = recommendations[s.ticker];
      if (rec?.text) recommendations[s.ticker] = { ...rec, text: out(rec.text) };
    }
    return { ...rest, price: null, price_hidden: true };
  });
  if (analysis) analysis = analysis.replace(/^\s*[-*]\s*\*{0,2}Momentum focus:.*\n?/m, '');
  return { snapshots, recommendations, analysis, summary, note: settings ? settings.hidden_note : 'Closing prices, the price chart and the timing panel are loading.' };
}
