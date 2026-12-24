import { supabase } from '../supabase';
import type { StockSnapshot, AIRecommendation, AnalyzeError, ChartData, CreditsInfo, DiscoveredStock, Methodology, SymbolFinding } from '../types/stock';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

/** Fetch with Render cold-start retry (exponential backoff). */
async function fetchWithRetry(
  url: string,
  options: RequestInit,
  maxRetries = 3,
  baseDelay = 1500
): Promise<Response> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const response = await fetch(url, options);
      return response;
    } catch (error) {
      lastError = error as Error;
      if (attempt < maxRetries - 1) {
        const delay = baseDelay * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }
  throw lastError || new Error('Failed to fetch after retries');
}

async function getAuthHeaders(): Promise<HeadersInit> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function apiPost<T>(path: string, body: unknown, maxRetries?: number): Promise<T> {
  const headers = await getAuthHeaders();
  const res = await fetchWithRetry(`${API_URL}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  }, maxRetries);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    const e = new Error(err.detail || `API error ${res.status}`) as Error & { status?: number };
    e.status = res.status; // callers branch on 402 (insufficient credits)
    throw e;
  }
  return res.json();
}

/** One-pass pre-flight classification of ALL symbols (VALID / ALIAS /
 * UNKNOWN / UNVERIFIABLE) against the backend's cached exchange directory —
 * never the rate-limited analysis vendor. */
export async function validateSymbols(symbols: string[]): Promise<{ findings: SymbolFinding[] }> {
  return apiPost('/api/validate-symbols', { symbols });
}

/** Analyze 1-10 tickers. Returns snapshots + any per-ticker errors. */
export async function analyzeStocks(
  tickers: string[],
  methodology: Methodology,
  compare: boolean
): Promise<{ snapshots: StockSnapshot[]; errors: AnalyzeError[]; credits?: CreditsInfo }> {
  // Sent once: this request is charged, so a lost reply must not send it again.
  // (validateSymbols runs just before and does the cold-start retrying.)
  return apiPost('/api/analyze', { tickers, methodology, compare }, 1);
}

/** Get AI investment recommendation for a single stock. */
export async function getRecommendation(
  snapshot: StockSnapshot,
  methodology: Methodology,
  comparativeContext?: string,
  timingAnchor?: { date: string; price?: number } | null
): Promise<AIRecommendation> {
  return apiPost('/api/recommendation', {
    snapshot,
    methodology,
    comparative_context: comparativeContext,
    timing_anchor: timingAnchor ?? undefined,
  });
}

/** Recompute only the timing panel (arithmetic, no AI call, no charge). */
export async function getTiming(
  snapshot: StockSnapshot,
  methodology: Methodology,
  anchor: { date: string } | null
): Promise<Pick<AIRecommendation, 'timing'>> {
  return apiPost('/api/recommendation', { snapshot, methodology, timing_anchor: anchor ?? undefined, timing_only: true });
}

/** Get AI comparative analysis + Bottom Line. Methodology must match the
 * cards (WO-ASA-004.4) so Graham reports narrate Graham verdicts. */
export async function getComparativeAnalysis(
  snapshots: StockSnapshot[],
  methodology: Methodology = 'Growth & Quality'
): Promise<{ analysis: string | null; plain_summary?: string | null }> {
  return apiPost('/api/comparative', { snapshots, methodology });
}

/** Get OHLCV chart data for a ticker. */
export async function getChartData(
  ticker: string,
  period: string
): Promise<ChartData> {
  return apiPost('/api/chart-data', { ticker, period });
}

/** Discover stocks by category (screener). */
export async function discoverStocks(
  category: string
): Promise<{ stocks: DiscoveredStock[] }> {
  return apiPost('/api/discover', { category });
}

/** Export analysis as Word document (returns blob). */
export async function exportWord(
  snapshots: StockSnapshot[],
  windowLabel: string,
  cachedAnalysis?: string,
  plainSummary?: string,
  methodology: Methodology = 'Growth & Quality'
): Promise<Blob> {
  const headers = await getAuthHeaders();
  const res = await fetchWithRetry(`${API_URL}/api/export/word`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      snapshots,
      window_label: windowLabel,
      cached_analysis: cachedAnalysis,
      plain_summary: plainSummary,
      methodology,
    }),
  });
  if (!res.ok) {
    // 422 = report QA gate (WO-ASA-001 §5) — surface the reasons, don't swallow them
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    const e = new Error(typeof err.detail === 'string' ? err.detail : 'Export failed') as Error & { status?: number };
    e.status = res.status;
    throw e;
  }
  return res.blob();
}

/** Health check — useful for warming up Render. */
export async function healthCheck(): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/health`, { signal: AbortSignal.timeout(5000) });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Turn a thrown error into a user-friendly message.
 *
 * Two kinds of "looks like a network error" cases get reassuring messages:
 *   1. Fetch-level TypeError ("Load failed" on Safari, "Failed to fetch" on
 *      Chrome, "NetworkError" on Firefox) — the request never reached us.
 *   2. Generic 5xx with no useful detail — backend may have hung on a
 *      ticker yfinance couldn't resolve.
 * In both cases no credits are charged (credits only deduct after a
 * successful snapshot returns).
 *
 * Pass `attemptedTickers` so users see which symbols to double-check.
 */
export function friendlyErrorMessage(
  err: unknown,
  fallback = 'Something went wrong',
  attemptedTickers?: string[],
): string {
  const msg = (err as { message?: string })?.message ?? '';
  const isFetchLevelError =
    err instanceof TypeError ||
    /load failed|failed to fetch|networkerror|network error/i.test(msg);
  const isVagueServerError = /^api error 5\d\d$/i.test(msg.trim());

  if (isFetchLevelError || isVagueServerError) {
    const tickerHint =
      attemptedTickers && attemptedTickers.length > 0
        ? ` for ${attemptedTickers.join(', ')}`
        : '';
    return (
      `Couldn't complete the analysis${tickerHint} — no credits were used. ` +
      `This is usually a brief network blip; please refresh and try again. ` +
      `If it keeps failing, double-check that every ticker is a valid US-listed symbol ` +
      `(rare, OTC, or delisted tickers sometimes can't be analyzed), or sign out and sign back in.`
    );
  }
  return msg || fallback;
}
