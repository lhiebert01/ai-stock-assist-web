import type { PriceFeed } from '../lib/priceFeed';

export interface GrowthBasis { now: number; before: number; months: number; period_end: string; before_end: string }

export interface StockSnapshot {
  ticker: string;
  name: string;
  what_it_does: string;
  website: string | null;
  exchange: string | null;
  /** Reports saved before Dec 24, 2026 only. */
  sector?: string | null;
  industry: string | null;
  latest_revenue: number | null;
  market_cap: number | null;
  trailing_pe: number | null;
  price: number | null;
  /** The day the user typed the price (YYYY-MM-DD). Absent on reports saved
   *  before Dec 24, 2026, whose price came from a data provider. */
  price_entered_on?: string;
  /** The price is the close of this day, chosen by the user. */
  price_close_on?: string;
  /** Set on this page when a stored close may not be shown. */
  price_hidden?: boolean;
  /** Price changes and timing signals. Absent while the price feed is off. */
  price_feed?: PriceFeed;
  /** √(22.5 × EPS × book value per share), at one U.S.-listed share. */
  graham_number?: number | null;
  /** U.S.-listed shares, from the latest filing. */
  shares_outstanding?: number | null;
  shares_as_of?: string | null;
  adr_ratio?: number | null;
  /** Proof that this user paid for this company and filing: a new price is free. */
  rerun?: { filing: string; compare: boolean; methodology: string; token: string };
  growth: {
    earnings_growth: number | null;
    revenue_growth: number | null;
    /** Diluted EPS growth, year over year (the name is historical). */
    earnings_growth_5yr: number | null;
    /** The two filed amounts each percentage compares. Absent on older reports. */
    basis?: { revenue: GrowthBasis | null; earnings: GrowthBasis | null; eps: GrowthBasis | null };
  };
  bank?: boolean;
  cash_flow: {
    free_cash_flow: number | null;
    operating_cash_flow: number | null;
    net_income: number | null;
    capex?: number | null;
    fcf_yield: number | null;
    p_fcf: number | null;
    ocf_to_ni_ratio: number | null;
  };
  screening_metrics: {
    debt_to_equity: number | null;
    return_on_equity: number | null;
    current_ratio: number | null;
    profit_margin: number | null;
    price_to_book: number | null;
    quick_ratio: number | null;
    dividend_yield: number | null;
    payout_ratio: number | null;
    balance_sheet_health: number | null;
  };
  /** Currency provenance (WO-ASA-001.1) — all absolutes are USD-normalized;
   * these fields carry the FX rate/date for the card footnote. Optional:
   * history snapshots predate the field. */
  currency?: {
    financial_currency: string | null;
    trading_currency: string | null;
    fx_financial_to_usd: number | null;
    fx_financial_date: string | null;
    fx_trading_to_usd: number | null;
    fx_trading_date: string | null;
    normalized: boolean;
  };
  /** Single statement vintage per card (WO-ASA-001.4). */
  data_vintage?: {
    period: string | null;
    statement_date: string | null;
    prices_as_of: string | null;
    /** Months between the statement date and the run. Backend-computed so the
     *  staleness bound lives in exactly one place (verdict.STALE_AFTER_MONTHS). */
    age_months?: number | null;
    stale?: boolean;
    source?: string | null;
    /** The latest filing used. */
    filing_date?: string | null;
    filing_form?: string | null;
    filing_url?: string | null;
    filing_id?: string | null;
    /** The company files statements once a year, not every quarter. */
    annual_only?: boolean;
  };
  /** Cross-consistency validator result (WO-ASA-001.1) — FAIL means the
   * card's numbers contradict each other and the verdict is NOT_RATED. */
  integrity?: {
    status: 'OK' | 'FAIL';
    failures: string[];
    warnings: string[];
  };
  as_of: string;
}

export interface AIRecommendation {
  rating: 'BUY' | 'HOLD' | 'SELL' | 'NOT_RATED' | 'ERROR';
  text: string;
  has_recommendation: boolean;
  not_rated_reason?: string;
  /** Deterministic "what would change this verdict" triggers (HOLD/SELL only). */
  watch_conditions?: string[];
  /** Near-miss decomposition (WO-ASA-004.5): checks within 10% of a tier boundary. */
  near_misses?: string[];
  /** RATED / RATED_WITH_CAVEATS / NOT_RATED (WO-ASA-004.2). */
  state?: string;
  /** The verdict of the framework not chosen: arithmetic on the same figures. */
  other_verdict?: { methodology: Methodology; rating: 'BUY' | 'HOLD' | 'SELL' | 'NOT_RATED'; held: string | null };
  /** Engine-emitted scoring version (provenance rule — never inferred). */
  scoring_version?: string;
}

export interface WatchlistEntry {
  id: string;
  ticker: string;
  note: string | null;
  last_price: number | null;
  last_rating: string | null;
  added_at: string;
}

/** Pre-flight symbol classification (one pass, all findings). */
export interface SymbolFinding {
  symbol: string;
  status: 'VALID' | 'ALIAS' | 'UNKNOWN' | 'UNVERIFIABLE' | 'NOT_COVERED' | 'UNREACHABLE';
  /** VALID only: company name, U.S.-listed shares, and whether it is a depositary share. */
  name?: string;
  units?: number;
  adr?: boolean;
  suggested?: string;
  note?: string;
  /** Client-side chosen resolution. */
  action?: 'replace' | 'remove';
}

export interface FullHistoryEntry {
  id: string;
  tickers: string[];
  methodology: Methodology;
  snapshots: StockSnapshot[];
  recommendation: Record<string, AIRecommendation>;
  comparative_analysis: string | null;
  /** Bottom Line plain-English summary — optional: rows saved before Jul 2026
   * (or before the column migration runs) don't have it. */
  plain_summary?: string | null;
  created_at: string;
}

export type Methodology = 'Growth & Quality' | 'Graham Value Investing';
