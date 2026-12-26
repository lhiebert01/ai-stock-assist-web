import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  TrendingUp, Globe, Building2, Factory,
  DollarSign, BarChart3, Activity, ChevronDown, ChevronUp,
  ExternalLink, AlertTriangle, Bookmark,
} from 'lucide-react';
import type { StockSnapshot, AIRecommendation, GrowthBasis, Methodology } from '../types/stock';
import { FAILED_FCF, formatPrice, humanMoney, isFiniteNum, formatDebtEquity, formatDate, formatGrowthPct, oldStatements, sharePct, SMALL_BASE_GROWTH_NOTE } from '../lib/formatters';
import { CREDIT_LINE, ESTIMATE_LABEL, ESTIMATE_NOTE, priceAgainstEstimate } from '../lib/price';
import { longDate } from '../lib/priceFeed';
import PriceHistory from './PriceHistory';
import RecommendationCard from './RecommendationCard';

interface StockCardProps {
  snapshot: StockSnapshot;
  recommendation?: AIRecommendation;
  methodology: Methodology;
  /** Watchlist wiring — omitted (undefined) when watchlists aren't available. */
  watched?: boolean;
  onWatchToggle?: () => void;
}

function ratingAccentBorder(rating: string | undefined): string {
  if (!rating) return 'border-l-[var(--color-border-light)]';
  const r = rating.toUpperCase();
  if (r === 'BUY') return 'border-l-emerald-500';
  if (r === 'SELL') return 'border-l-red-500';
  if (r === 'HOLD') return 'border-l-yellow-500';
  if (r === 'NOT_RATED') return 'border-l-zinc-500'; // neutral gray — not a verdict
  return 'border-l-[var(--color-border-light)]';
}

const MISSING = 'Not available';
/** "Latest quarter $891.00M, a year earlier $9.31B": what a growth figure compares. */
function compared(b: GrowthBasis | null | undefined, perShare = false): string | null {
  if (!b) return null;
  const f = perShare ? formatPrice : (x: number) => humanMoney(x);
  return `Latest ${b.months < 6 ? 'quarter' : 'year'} ${f(b.now)}, a year earlier ${f(b.before)}`;
}

function GrowthRow({ label, value, basis, perShare }: { label: string; value: number | null; basis?: GrowthBasis | null; perShare?: boolean }) {
  const note = compared(basis, perShare);
  return (
    <div className="py-2 border-b border-[var(--color-border)]/50 last:border-0">
      <div className="flex justify-between items-center">
        <span className="text-sm text-[var(--color-text-secondary)]">{label}</span>
        <span className={value == null ? 'text-xs text-[var(--color-text-secondary)]' : 'text-sm font-medium'}>{value == null ? MISSING : formatGrowthPct(value * 100)}</span>
      </div>
      {value != null && note && <p className="text-[11px] leading-snug text-[var(--color-text-secondary)]">{note}</p>}
      {value != null && value * 100 > 999 && <p className="text-[11px] leading-snug text-[var(--color-text-secondary)]">{SMALL_BASE_GROWTH_NOTE}</p>}
    </div>
  );
}

const money = (x: number | null | undefined) => (x == null ? MISSING : humanMoney(x));

function MetricRow({ label, value, sub, tooltip }: { label: string; value: string; sub?: string; tooltip?: string }) {
  return (
    <div className="flex justify-between items-center gap-3 py-2 border-b border-[var(--color-border)]/50 last:border-0" title={tooltip}>
      <span className="text-sm text-[var(--color-text-secondary)]">{label}{tooltip ? ' ⓘ' : ''}</span>
      <div className="text-right">
        <span className={value === MISSING ? 'text-xs text-[var(--color-text-secondary)]' : 'text-sm font-medium'}>{value}</span>
        {sub && <span className="text-xs text-[var(--color-text-muted)] ml-1">{sub}</span>}
      </div>
    </div>
  );
}

export default function StockCard({ snapshot, recommendation, methodology, watched, onWatchToggle }: StockCardProps) {
  const [expanded, setExpanded] = useState(true);
  const s = snapshot;
  // Guard against non-finite P/E that can arrive as the string "Infinity" (crashes .toFixed)
  const peNum = isFiniteNum(s.trailing_pe) && s.trailing_pe > 0 ? s.trailing_pe : null;
  // Reports saved before Dec 24, 2026 carry a price the user did not enter.
  const hasGrowth = [s.growth.revenue_growth, s.growth.earnings_growth, s.growth.earnings_growth_5yr].some((v) => v != null);
  const entered = s.price_entered_on;
  const cf = s.cash_flow;
  const sm = s.screening_metrics;

  const bsHealth = sm.balance_sheet_health;
  const bsGrade =
    bsHealth == null ? '—' : bsHealth >= 80 ? 'A' : bsHealth >= 60 ? 'B' : bsHealth >= 40 ? 'C' : bsHealth >= 20 ? 'D' : 'F';

  return (
    <div className={`bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-2xl overflow-hidden border-l-4 ${ratingAccentBorder(recommendation?.rating)}`}>
      {/* Header */}
      <div
        className="flex items-center justify-between gap-3 px-6 py-5 cursor-pointer hover:bg-white/[0.02] transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-4 min-w-0">
          <div className="shrink-0 w-12 h-12 rounded-xl bg-[var(--color-accent)]/10 flex items-center justify-center px-1">
            {/* Full ticker, not a 3-char slice (which showed CSCO as "CSC",
                GOOGL as "GOO"). Shrink the font for longer symbols so 5-char
                and class-share tickers (BRK-B) fit the badge. */}
            <span
              className={`font-bold text-[var(--color-accent)] leading-none tracking-tight ${
                s.ticker.length <= 4 ? 'text-sm' : 'text-[11px]'
              }`}
            >
              {s.ticker}
            </span>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold truncate">{s.ticker}</h3>
            </div>
            <p className="text-sm text-[var(--color-text-secondary)] truncate">{s.name}</p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          {/* Prominent labeled save button — results are lost on navigation, so
              this is the one action that persists a ticker. Outline bookmark =
              save, filled = saved. Accent blue, never the rating colors. */}
          {onWatchToggle && (
            <button
              onClick={(e) => { e.stopPropagation(); onWatchToggle(); }}
              aria-pressed={!!watched}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap border transition-all shrink-0 text-[var(--color-text-primary)] border-[var(--color-accent)]/50 hover:bg-[var(--color-accent)]/20 ${
                watched ? 'bg-[var(--color-accent)]/15' : 'bg-transparent'
              }`}
              title={watched ? `${s.ticker} is on your watchlist — click to remove` : `Save ${s.ticker} to your watchlist`}
            >
              <Bookmark className={`w-4 h-4 shrink-0 text-[var(--color-accent)] ${watched ? 'fill-current' : ''}`} />
              <span className="hidden md:inline">{watched ? 'On Watchlist' : 'Save to Watchlist'}</span>
              <span className="md:hidden">{watched ? 'Saved' : 'Save'}</span>
            </button>
          )}
          <div className="text-right hidden sm:block">
            {!s.price_hidden && <><div className="text-xl font-bold font-mono">{formatPrice(s.price)}</div>
            <div className="text-xs text-[var(--color-text-secondary)]">{s.price_close_on ? 'closing price' : 'share price'}</div></>}
          </div>
          {expanded ? <ChevronUp className="w-5 h-5 text-[var(--color-text-muted)]" /> : <ChevronDown className="w-5 h-5 text-[var(--color-text-muted)]" />}
        </div>
      </div>

      {/* Body */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-6 pb-6 space-y-6">
              {/* Data-integrity gate notice (WO-ASA-001.1/001.3) */}
              {s.integrity?.status === 'FAIL' && (
                <div className="flex items-start gap-2 rounded-lg border border-zinc-500/40 bg-zinc-500/10 p-3 text-xs leading-relaxed text-[var(--color-text-secondary)]">
                  <AlertTriangle className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
                  <span>
                    <span className="font-semibold text-[var(--color-text-primary)]">Data integrity check failed</span>
                    {' — this stock is Not Rated because its source data contradicts itself'}
                    {s.integrity.failures.length > 0 && <> ({s.integrity.failures[0]})</>}
                    . It is excluded from Top Pick, rankings, and avoid lists. Metrics below are shown for
                    transparency only and should not be relied on.
                  </span>
                </div>
              )}

              {/* The price every ratio below is built on, and where it came from */}
              {!s.price_hidden && <p className="text-sm">
                <span className="text-[var(--color-text-secondary)]">
                  {s.price_close_on
                    ? <>Closing price on {longDate(s.price_close_on)}: </>
                    : entered
                    ? <>Share price entered by you on {formatDate(entered)}: </>
                    : <>Share price when this report was saved, {formatDate(s.data_vintage?.prices_as_of ?? s.as_of)}: </>}
                </span>
                <span className="font-bold font-mono">{formatPrice(s.price)}</span>
              </p>}

              {/* AI Summary */}
              <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed bg-[var(--color-surface-1)] rounded-xl p-4 border border-[var(--color-border)]/50">
                {s.what_it_does}
              </p>

              {/* Company Meta */}
              <div className="flex flex-wrap gap-3 text-xs text-[var(--color-text-muted)]">
                {s.exchange && (
                  <span className="flex items-center gap-1 px-2.5 py-1 bg-[var(--color-surface-3)] rounded-lg">
                    <Building2 className="w-3 h-3" /> {s.exchange}
                  </span>
                )}
                {(s.industry || s.sector) && (
                  <span className="flex items-center gap-1 px-2.5 py-1 bg-[var(--color-surface-3)] rounded-lg">
                    <Factory className="w-3 h-3" /> {s.industry || s.sector}
                  </span>
                )}
                {s.website && (
                  <a href={s.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 px-2.5 py-1 bg-[var(--color-surface-3)] rounded-lg hover:text-[var(--color-accent)] transition-colors">
                    <Globe className="w-3 h-3" /> Website <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                )}
              </div>

              {/* From the filed earnings and net assets: not a forecast */}
              {entered && (
                <div className="px-4 py-3 bg-[var(--color-surface-1)] rounded-xl border border-[var(--color-border)]/50">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="text-sm text-[var(--color-text-secondary)]">{ESTIMATE_LABEL}</span>
                    {s.graham_number != null && (s.price || s.price_hidden) ? (
                      <>
                        <span className="font-bold font-mono">{formatPrice(s.graham_number)}</span>
                        {s.price && <span className="text-sm font-medium">{priceAgainstEstimate(s.price, s.graham_number, !!s.price_close_on)}</span>}
                      </>
                    ) : <span className="text-xs text-[var(--color-text-secondary)]">{MISSING}. It needs positive earnings and net assets that can be read from the filings.</span>}
                  </div>
                  {s.graham_number != null && <p className="mt-1 text-xs text-[var(--color-text-secondary)]">{ESTIMATE_NOTE}</p>}
                </div>
              )}

              <PriceHistory snapshot={s} />

              {/* Metrics Panels */}
              <div className={`grid grid-cols-1 gap-4 ${hasGrowth ? 'md:grid-cols-4' : 'md:grid-cols-3'}`}>
                {/* Fundamentals */}
                <div className="bg-[var(--color-surface-1)] rounded-xl p-4 border border-[var(--color-border)]/50">
                  <div className="flex items-center gap-2 mb-3">
                    <DollarSign className="w-4 h-4 text-[var(--color-accent)]" />
                    <h4 className="text-sm font-bold">Fundamentals</h4>
                  </div>
                  <MetricRow label="Market Cap" value={money(s.market_cap)} />
                  <MetricRow label="Revenue" value={money(s.latest_revenue)} />
                  <MetricRow
                    label="P/E Ratio"
                    value={peNum != null ? `${peNum.toFixed(2)}x` : MISSING}
                    sub={peNum != null ? undefined : (cf.net_income != null && cf.net_income <= 0 ? 'no profit' : undefined)}
                  />
                  <MetricRow label="P/B Ratio" value={sm.price_to_book != null ? `${sm.price_to_book.toFixed(2)}x` : MISSING} />
                  <MetricRow label="ROE" value={sm.return_on_equity != null ? `${(sm.return_on_equity * 100).toFixed(1)}%` : MISSING} />
                  <MetricRow label="Profit Margin" value={sm.profit_margin != null ? `${(sm.profit_margin * 100).toFixed(1)}%` : MISSING} />
                </div>

                {/* Cash Flow */}
                <div className="bg-[var(--color-surface-1)] rounded-xl p-4 border border-[var(--color-border)]/50">
                  <div className="flex items-center gap-2 mb-3">
                    <Activity className="w-4 h-4 text-[var(--color-accent)]" />
                    <h4 className="text-sm font-bold">Cash Flow Quality</h4>
                  </div>
                  <MetricRow
                    label="FCF Yield"
                    value={cf.fcf_yield != null ? `${cf.fcf_yield.toFixed(2)}%` : MISSING}
                    sub={cf.free_cash_flow != null && cf.free_cash_flow < 0 ? 'negative FCF' : undefined}
                  />
                  {/* A price multiple over negative cash flow is not a number, and it
                      fails the check (owner ruling, Dec 24 2026). */}
                  <MetricRow
                    label="P/FCF"
                    value={cf.p_fcf != null ? `${cf.p_fcf.toFixed(2)}x` : (cf.free_cash_flow != null && cf.free_cash_flow < 0 ? FAILED_FCF : MISSING)}
                  />
                  <MetricRow
                    label="OCF/NI Ratio"
                    value={cf.ocf_to_ni_ratio != null ? `${cf.ocf_to_ni_ratio.toFixed(2)}x` : MISSING}
                    sub={cf.ocf_to_ni_ratio != null ? (cf.ocf_to_ni_ratio >= 1.0 ? 'Quality' : cf.ocf_to_ni_ratio >= 0.8 ? 'Caution' : 'Red Flag') : undefined}
                  />
                  <MetricRow label="Free Cash Flow" value={money(cf.free_cash_flow)} />
                  <MetricRow label="Operating CF" value={money(cf.operating_cash_flow)} />
                  {cf.capex != null && <MetricRow label="Capex" value={money(cf.capex)} />}
                  <MetricRow label="Net Income" value={money(cf.net_income)} />
                  {/* How free cash flow follows from the two filed amounts. Arithmetic only:
                      why the company spends is in its filing, not in our data. */}
                  {cf.operating_cash_flow != null && cf.capex != null && cf.free_cash_flow != null && cf.operating_cash_flow > 0 && (
                    <p className="pt-2 text-[11px] leading-snug text-[var(--color-text-muted)]">
                      Bridge: OCF {humanMoney(cf.operating_cash_flow)} − capex {humanMoney(cf.capex)} = FCF {humanMoney(cf.free_cash_flow)}
                      {' '}· capex is {sharePct(cf.capex / cf.operating_cash_flow)} of OCF
                    </p>
                  )}
                </div>

                {/* Balance Sheet */}
                <div className="bg-[var(--color-surface-1)] rounded-xl p-4 border border-[var(--color-border)]/50">
                  <div className="flex items-center gap-2 mb-3">
                    <BarChart3 className="w-4 h-4 text-[var(--color-accent)]" />
                    <h4 className="text-sm font-bold">Balance Sheet</h4>
                  </div>
                  <MetricRow label="Health Grade" value={bsHealth == null ? MISSING : bsGrade} sub={bsHealth != null ? `${bsHealth} of 100` : undefined} />
                  <MetricRow label="Current Ratio" value={sm.current_ratio != null ? `${sm.current_ratio.toFixed(2)}x` : MISSING} />
                  <MetricRow label="Debt/Equity" value={sm.debt_to_equity != null ? formatDebtEquity(sm.debt_to_equity) : MISSING} />
                  {s.bank && sm.debt_to_equity != null && (
                    <p className="py-1 text-[11px] leading-snug text-[var(--color-text-secondary)]">
                      Banks fund themselves with borrowing, so a high debt/equity is normal for them. Deposits are not counted here.
                    </p>
                  )}
                  <MetricRow label="Quick Ratio" value={sm.quick_ratio != null ? `${sm.quick_ratio.toFixed(2)}x` : MISSING} />
                  <MetricRow label="Div Yield" value={sm.dividend_yield != null ? `${(sm.dividend_yield * 100).toFixed(2)}%` : MISSING} />
                  <MetricRow
                    label="Payout Ratio"
                    value={sm.payout_ratio != null ? `${(sm.payout_ratio * 100).toFixed(0)}%` : MISSING}
                    sub={
                      sm.payout_ratio == null
                        ? undefined
                        : sm.payout_ratio < 0.6
                        ? 'Sustainable'
                        : sm.payout_ratio <= 1.0
                        ? 'Watch'
                        : 'Unsustainable'
                    }
                  />
                </div>

                {/* Growth Metrics (4th panel, only when data exists) */}
                {(hasGrowth) && (
                  <div className="bg-[var(--color-surface-1)] rounded-xl p-4 border border-[var(--color-border)]/50">
                    <div className="flex items-center gap-2 mb-3">
                      <TrendingUp className="w-4 h-4 text-[var(--color-accent)]" />
                      <h4 className="text-sm font-bold">Growth</h4>
                    </div>
                    <GrowthRow label="Revenue" value={s.growth.revenue_growth} basis={s.growth.basis?.revenue} />
                    <GrowthRow label="Earnings" value={s.growth.earnings_growth} basis={s.growth.basis?.earnings} />
                    <GrowthRow label="Earnings per share" value={s.growth.earnings_growth_5yr} basis={s.growth.basis?.eps} perShare />
                  </div>
                )}
              </div>

              {/* Stale-data marker: an old date in small grey text reads the same as a
                  current one, so it is said out loud. The verdict engine lowers its
                  confidence for the same fact (verdict.STALE_AFTER_MONTHS). */}
              {s.data_vintage?.stale && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 mx-1"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500 mt-px" aria-hidden="true" />
                  <p className="text-xs leading-relaxed text-amber-200">
                    <span className="font-semibold">
                      Financial statements are about {Math.round(s.data_vintage.age_months ?? 0)} months old.
                    </span>{' '}
                    {entered && (s.data_vintage.annual_only
                      ? `${s.ticker} files full statements with the SEC once a year, and this is the latest set. `
                      : `This is the latest set ${s.ticker} has filed. `)}
                    The figures describe the business as it was then, not today.
                    Confidence is lowered accordingly.
                  </p>
                </div>
              )}

              {/* Which filing, which period, which exchange rate */}
              <div className="text-xs leading-relaxed text-[var(--color-text-secondary)] px-1 space-y-1">
                <p>
                  Figures for the {s.data_vintage?.period === 'TTM' ? 'twelve months' : 'period'} to {formatDate(s.data_vintage?.statement_date)}
                  {s.data_vintage?.filing_date && (
                    <>
                      . Latest filing used:{' '}
                      {s.data_vintage.filing_url
                        ? <a href={s.data_vintage.filing_url} target="_blank" rel="noopener noreferrer" className="underline hover:text-[var(--color-accent)]">{s.data_vintage.filing_form}, filed {formatDate(s.data_vintage.filing_date)}</a>
                        : <>{s.data_vintage.filing_form}, filed {formatDate(s.data_vintage.filing_date)}</>}
                    </>
                  )}
                  .{' '}
                  {s.currency?.financial_currency && s.currency.financial_currency !== 'USD' && s.currency.fx_financial_to_usd != null && (
                    <>
                      Converted from {s.currency.financial_currency} at {s.currency.fx_financial_to_usd.toFixed(4)} U.S. dollars
                      {s.currency.fx_financial_date && <> ({entered ? 'Federal Reserve rate, ' : ''}{formatDate(s.currency.fx_financial_date)})</>}.
                    </>
                  )}
                </p>
                <p>{entered ? CREDIT_LINE : 'This report was saved before December 24, 2026, when the app used a different data source. Run a new analysis for figures taken from the latest SEC filings.'}</p>
              </div>

              {/* P/E advisory — shown when valuation lacks a usable P/E  */}
              {recommendation && peNum == null && (
                <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-relaxed text-[var(--color-text-secondary)]">
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <span>
                    <span className="font-semibold text-[var(--color-text-primary)]">P/E not available</span>
                    {' — '}
                    {cf.net_income != null && cf.net_income <= 0
                      ? `${s.ticker} is not profitable in the period shown (negative earnings)`
                      : 'this figure could not be built from the filings'}
                    . This rating relies on cash-flow metrics (FCF yield, P/FCF, OCF/NI); interpret the valuation accordingly.
                  </span>
                </div>
              )}

              {/* AI Recommendation */}
              {recommendation && (
                <RecommendationCard recommendation={recommendation} methodology={methodology} age={oldStatements(s)} />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
