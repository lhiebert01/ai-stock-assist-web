import { supabase } from '../supabase';
import type { StockSnapshot, AIRecommendation, Methodology, SymbolFinding } from '../types/stock';

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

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

export async function getAuthHeaders(): Promise<HeadersInit> {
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
    throw new ApiError(typeof err.detail === 'string' ? err.detail : `API error ${res.status}`, res.status);
  }
  return res.json();
}

/** One-pass pre-flight classification of ALL symbols (VALID / ALIAS /
 * UNKNOWN), and whether the company's SEC filings can be analyzed (NOT_COVERED /
 * UNREACHABLE). Nothing is charged. */
export async function validateSymbols(symbols: string[]): Promise<{ findings: SymbolFinding[] }> {
  return apiPost('/api/validate-symbols', { symbols });
}

/** The last close of each company, and in words why one is missing. */
export interface Closes { closes: Record<string, { date: string; close: number }>; notes: Record<string, string> }
export async function getCloses(symbols: string[]): Promise<Closes> {
  return apiPost('/api/closes', { symbols }, 1);
}

/** The daily closes behind a report's chart, up to the report's own date. */
export async function getPriceHistory(ticker: string, through: string): Promise<[string, number][]> {
  const res = await fetchWithRetry(`${API_URL}/api/price-history?${new URLSearchParams({ ticker, through })}`, { headers: await getAuthHeaders() });
  if (!res.ok) throw new ApiError('', res.status);
  return (await res.json()).points;
}

export interface ExportInput {
  snapshots: StockSnapshot[];
  recommendations: Record<string, AIRecommendation>;
  analysis: string | null;
  plainSummary: string | null;
  methodology: Methodology;
  compare: boolean;
}

/** The report as a file. Word and PDF are printed by the server from one source. */
export async function exportReport(kind: 'word' | 'pdf', r: ExportInput): Promise<Blob> {
  const res = await fetchWithRetry(`${API_URL}/api/export/${kind}`, {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify({
      snapshots: r.snapshots, recommendations: r.recommendations, cached_analysis: r.analysis, plain_summary: r.plainSummary,
      methodology: r.methodology, compare: r.compare, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
  });
  if (!res.ok) {
    // 422 = the report checks refused it: show the reasons.
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new ApiError(typeof err.detail === 'string' ? err.detail : 'Export failed', res.status);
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

/** What went wrong with a check made before anything is run or charged. */
export function friendlyErrorMessage(err: unknown, fallback: string): string {
  const msg = (err as Error)?.message ?? '';
  if (err instanceof TypeError || /load failed|failed to fetch|networkerror/i.test(msg)) {
    return 'We could not reach our server. Please check your connection and try again. Nothing was run or charged.';
  }
  if (err instanceof ApiError && err.status >= 500) {
    return `Our server reported a problem (code ${err.status}). Nothing was run or charged. Please try again in a minute.`;
  }
  return msg || fallback;
}
