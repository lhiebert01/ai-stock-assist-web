import { supabase } from '../supabase';
import { localDate } from '../lib/price';
import { API_URL, ApiError, getAuthHeaders } from './stockApi';
import type { Balance } from '../types/user';
import type { AIRecommendation, FullHistoryEntry, Methodology, StockSnapshot } from '../types/stock';

/**
 * Analyses run on the server. The page starts one, asks how it is going, and picks
 * up the result whenever it is back: a phone drops open requests when its screen
 * locks, so nothing here depends on one staying open.
 */
export interface RunTicker { ticker: string; state: 'waiting' | 'reading' | 'writing' | 'done' | 'failed'; reason?: string }
export interface RunResult {
  snapshots: StockSnapshot[];
  recommendations: Record<string, AIRecommendation>;
  analysis?: string | null;
  plain_summary?: string | null;
  compare?: boolean;
  comparison_missing?: boolean;
  balance: (Balance & { charged: number | null }) | null;
  history_id: number | null;
  saved_at: string | null;
}
export interface RunView { id: string; state: 'working' | 'done'; tickers: RunTicker[]; methodology: Methodology; compare: boolean; result?: RunResult }

/** A run this browser started and has not collected yet. */
export interface PendingRun { id: string; userId: string; tickers: string[]; methodology: Methodology; typed: Record<string, string> }
const KEY = 'asa_run';
export const rememberRun = (r: PendingRun) => { try { localStorage.setItem(KEY, JSON.stringify(r)); } catch { /* private mode: the report is still in History */ } };
export const forgetRun = () => { try { localStorage.removeItem(KEY); } catch { /* same */ } };
export function pendingRun(userId: string): PendingRun | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null') as PendingRun | null;
    return r && r.userId === userId && r.id ? r : null;
  } catch { return null; }
}

/** The connection failed, not the analysis. */
export class Offline extends Error {}

/** Wait, but no longer than it takes the page to come back to the front. */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((done) => {
    const end = () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('online', end);
      signal?.removeEventListener('abort', end);
      done();
    };
    const seen = () => { if (document.visibilityState === 'visible') end(); };
    const t = setTimeout(end, ms);
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('online', end);
    signal?.addEventListener('abort', end);
  });
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: body ? 'POST' : 'GET', headers: await getAuthHeaders(),
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    throw new Offline((e as Error)?.message);
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError(typeof err.detail === 'string' ? err.detail : '', res.status);
  }
  try { return await res.json(); } catch { throw new Offline('reply cut off'); }
}

/** Start a run. The id makes repeats safe: the same request is charged once. */
async function start(path: string, body: { request_id: string }): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await call(path, body);
      return;
    } catch (e) {
      const again = e instanceof Offline || (e instanceof ApiError && [502, 503, 504].includes(e.status));
      if (!again || attempt >= 4) throw e;
      await pause(1500 * (attempt + 1));
    }
  }
}

/** The day of each closing price the user chose. Not sent when there is none. */
const chosen = (closes: Record<string, string>): object => (Object.keys(closes).length ? { price_closes: closes } : {});

export const startRun = (id: string, tickers: string[], methodology: Methodology, compare: boolean,
  prices: Record<string, number>, priceDates: Record<string, string>, closes: Record<string, string> = {}) =>
  start('/api/runs', { request_id: id, tickers, methodology, compare, prices, price_dates: priceDates, price_date: localDate(), ...chosen(closes) } as { request_id: string });

/** The same companies and filings at new prices. Never charged. */
export const startRerun = (id: string, snapshots: StockSnapshot[], methodology: Methodology,
  prices: Record<string, number>, priceDates: Record<string, string>, closes: Record<string, string> = {}) =>
  start('/api/reruns', {
    request_id: id, methodology, price_dates: priceDates, price_date: localDate(), ...chosen(closes),
    items: snapshots.map((s) => ({ ticker: s.ticker, price: prices[s.ticker], ...s.rerun })),
  } as { request_id: string });

/** Ask until it is done. A lost connection only pauses the asking. */
export async function followRun(id: string, onView: (v: RunView) => void, onConnection: (ok: boolean) => void, signal?: AbortSignal): Promise<RunView | null> {
  let refused = 0;
  while (!signal?.aborted) {
    try {
      const v = await call<RunView>(`/api/runs/${id}`);
      refused = 0;
      if (signal?.aborted) return null;
      onConnection(true);
      onView(v);
      if (v.state === 'done') return v;
    } catch (e) {
      if (signal?.aborted) return null;
      if (e instanceof ApiError && e.status === 401 && refused++ < 3) {
        await supabase.auth.refreshSession().catch(() => {});   // the session ran out while the phone slept
      } else if (e instanceof ApiError && e.status < 500) {
        throw e;
      } else {
        onConnection(false);
      }
    }
    await pause(document.visibilityState === 'visible' ? 2000 : 10_000, signal);
  }
  return null;
}

/** The finished run as the History row the server saved. */
export function asHistoryEntry(v: RunView): FullHistoryEntry {
  const r = v.result!;
  return {
    id: String(r.history_id), tickers: r.snapshots.map((s) => s.ticker), methodology: v.methodology, snapshots: r.snapshots,
    recommendation: r.recommendations, comparative_analysis: r.analysis ?? null, plain_summary: r.plain_summary ?? null,
    created_at: r.saved_at ?? new Date().toISOString(),
  };
}

/** What went wrong, in words. The connection is blamed only when it was the connection. */
export function runError(e: unknown): string {
  if (e instanceof Offline) {
    return 'We could not reach our server, so this page does not know whether the run started. Your prices are still here. ' +
      'It is safe to press start again: the same run is never charged twice.';
  }
  if (e instanceof ApiError) {
    if (e.status === 401) return 'Your sign-in has expired. Please sign in again. If the run had started, its report will be in your History.';
    if (e.status === 404) return 'We could not find this run. If it finished, its report is in your History. Your prices are still here.';
    return e.message || `Our server reported a problem (code ${e.status}). Your prices are still here. Please try again in a minute.`;
  }
  return `Something went wrong on this page: ${(e as Error)?.message || 'unknown problem'}. Your prices are still here.`;
}

/** The user's own last price per ticker, from their saved reports. */
export type LastPrices = Record<string, { price: number; date: string }>;
export async function lastPrices(tickers: string[]): Promise<LastPrices> {
  const { data, error } = await supabase.rpc('my_last_prices', { p_tickers: tickers });
  if (error) { console.error('[Prices] last prices not available:', error.message); return {}; }
  return Object.fromEntries(((data ?? []) as { ticker: string; price: number; entered_on: string }[])
    .map((r) => [r.ticker, { price: Number(r.price), date: r.entered_on }]));
}
