import type { AIRecommendation, StockSnapshot } from '../types/stock';

/**
 * True only when v is a usable finite number. Guards against backend values that
 * arrive as the strings "Infinity"/"NaN" (e.g. P/E for near-zero-earnings tickers),
 * which would otherwise crash `.toFixed()` and blank the whole report.
 */
export function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Format number as human-readable money: $1.5B, $230M, etc. */
export function humanMoney(x: number | null | undefined, digits = 2): string {
  if (x == null || !isFinite(x)) return '—';
  const abs = Math.abs(x), sign = x < 0 ? '-$' : '$'; // -$130.52M, not $-130.52M
  const short = (n: number) => n.toFixed(digits).replace(/\.0+$/, ''); // $891M, not $891.00M
  if (abs >= 1e12) return `${sign}${short(abs / 1e12)}T`;
  if (abs >= 1e9) return `${sign}${short(abs / 1e9)}B`;
  if (abs >= 1e3) return `${sign}${short(abs / 1e6)}M`; // $0.84M, not $837,371.00
  return `${sign}${abs.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** What P/FCF shows when free cash flow is negative: a failed check, not a gap. */
export const FAILED_FCF = 'Failed: free cash flow is negative';

/** "What would change this verdict": the first line introduces the rest.
 * Reports saved before Dec 24 2026 carry a bullet of their own in each line. */
export function watchLines(conditions: string[]): { intro: string; items: string[] } {
  const [intro = '', ...items] = conditions.map((c) => c.replace(/^\s*[•*-]\s+/, ''));
  return { intro, items };
}

/** Format percentage: +5.23% */
export function pctFmt(x: number | null | undefined): string {
  if (x == null || !isFinite(x)) return '—';
  return `${x >= 0 ? '+' : ''}${x.toFixed(2)}%`;
}

/** Trend arrow: ↑ ↗ → ↘ ↓ */
export function trendArrow(x: number | null | undefined): string {
  if (x == null || !isFinite(x)) return '→';
  if (x > 5) return '↑';
  if (x > 1) return '↗';
  if (x > -1) return '→';
  if (x > -5) return '↘';
  return '↓';
}

/** Color class for positive/negative values */
export function changeColor(x: number | null | undefined): string {
  if (x == null || !isFinite(x)) return 'text-[var(--color-text-muted)]';
  if (x > 0) return 'text-[var(--color-buy)]';
  if (x < 0) return 'text-[var(--color-sell)]';
  return 'text-[var(--color-text-muted)]';
}

/** Rating badge color */
export function ratingColor(rating: string): string {
  const r = rating.toUpperCase().split(',')[0]; // "BUY, on statements 12 months old"
  if (r === 'BUY' || r === 'STRONG_BUY' || r === 'STRONG BUY') return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
  if (r === 'SELL' || r === 'STRONG_SELL' || r === 'STRONG SELL') return 'bg-red-500/15 text-red-400 border-red-500/30';
  // Data-quality states are neutral gray, never verdict-colored
  if (r === 'NOT_RATED' || r === 'NOT RATED' || r === 'ERROR' || r === 'N/A' || r === 'NOT ENOUGH DATA TO RATE' || r === 'NOT AVAILABLE') return 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30';
  return 'bg-yellow-500/15 text-yellow-400 border-yellow-500/30';
}

/** Past nine months the age is said beside the verdict everywhere it appears
 * (server: verdict.OLD_AFTER_MONTHS). */
export function oldStatements(s: StockSnapshot | undefined): string | null {
  const m = s?.data_vintage?.age_months;
  return m != null && m > 9 ? `on statements ${Math.round(m)} months old` : null;
}

/** The verdict as a reader sees it: "BUY, on statements 12 months old". */
export function ratingWords(rec: AIRecommendation | undefined, s: StockSnapshot | undefined): string {
  if (!rec || rec.rating === 'ERROR') return 'Not available';
  if (rec.rating === 'NOT_RATED') return rec.not_rated_reason === 'INSUFFICIENT_DATA' ? 'Not enough data to rate' : 'Not rated';
  const old = oldStatements(s);
  return old ? `${rec.rating}, ${old}` : rec.rating;
}

/** A share of something, with enough decimals that a small one is not "0%". */
export function sharePct(fraction: number): string {
  const p = fraction * 100;
  return Math.abs(p) >= 10 ? `${p.toFixed(0)}%` : Math.abs(p) >= 0.1 || p === 0 ? `${p.toFixed(1)}%` : 'less than 0.1%';
}

/** Format large numbers with commas */
export function formatNumber(x: number | null | undefined): string {
  if (x == null || !isFinite(x)) return '—';
  return x.toLocaleString();
}

/** Display label for a methodology (WO-ASA-005.2 canon rename). The WIRE
 * value stays 'Graham Value Investing' — it's the API contract and lives in
 * every saved history row; only the label modernizes. */
export function frameworkLabel(methodology: string): string {
  return methodology === 'Graham Value Investing' ? 'Graham Classic' : methodology;
}

/** Plain-English framework explainers (WO-ASA-005.2, claims-register compliant). */
export const FRAMEWORK_EXPLAINERS: Record<string, string> = {
  'Growth & Quality':
    'Six checks on cash generation, earnings quality, profitability, and balance-sheet strength, scored 0–6. ' +
    'BUY ≥ 4.5, HOLD ≥ 3.0. The card does the arithmetic; you make the decision.',
  'Graham Value Investing':
    "Benjamin Graham's 1949 value criteria, unmodified — a historical lens. Its thresholds are strict by modern " +
    'standards and can rate most large modern companies HOLD or SELL; useful for comparison, not the only word.',
};

/** Debt/Equity — ONE convention everywhere (WO-ASA-METRICS-QUALITY): the ratio
 * with an "x" (e.g. 1.32x). The server sends a PERCENT
 * (132.33 = 132.33% = 1.32x), so divide by 100. Cards, tables, guide, and reports
 * all format through here so the convention can never diverge again. */
export function formatDebtEquity(x: number | null | undefined): string {
  if (x == null || !isFinite(x)) return '—';
  return `${(x / 100).toFixed(2)}x`;
}

/** WO-ASA-QA-001 §7.1: cap four-digit growth (small-base artifact) so 2972.7%
 *  doesn't read as a data error. `pct` is the already-×100 percentage. */
export function formatGrowthPct(pct: number | null | undefined): string {
  if (pct == null || !isFinite(pct)) return '—';
  if (pct > 999) return '>999%';
  if (pct < -999) return '<-999%';
  return `${pct.toFixed(1)}%`;
}
export const SMALL_BASE_GROWTH_NOTE =
  'Growth from a small base year — the percentage is arithmetically correct but not meaningful for comparison.';

/** WO-ASA-QA-001 §3: the ONE date format across every surface — "Jul 10, 2026".
 *  Pass the feed's own timestamp (never `new Date()`), so a stale price is shown
 *  with its true date rather than relabeled as today. */
export function formatDate(iso: string | number | Date | null | undefined): string {
  if (iso == null) return '—';
  // A bare date is a calendar day, not midnight in London: without this, every
  // reader west of Greenwich sees the day before.
  const d = new Date(typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00` : iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Format price: $123.45 */
export function formatPrice(x: number | null | undefined): string {
  if (x == null || !isFinite(x)) return '—';
  return `${x < 0 ? '-' : ''}$${Math.abs(x).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
