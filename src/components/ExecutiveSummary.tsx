import { motion } from 'motion/react';
import { Award, DollarSign, Banknote, Calendar, Sparkles, BookOpen, TrendingUp } from 'lucide-react';
import type { StockSnapshot, AIRecommendation, Methodology } from '../types/stock';
import { formatPrice, ratingColor, ratingWords, oldStatements, frameworkLabel, formatDate } from '../lib/formatters';

import { bestPerformer, hasClosingPrices, percent, usePriceFeed } from '../lib/priceFeed';

interface ExecutiveSummaryProps {
  snapshots: StockSnapshot[];
  recommendations: Record<string, AIRecommendation>;
  methodology: Methodology;
  comparativeAnalysis: string | null;
  /** Show the "best of" picks across companies (part of Multi-Stock Compare). */
  compare?: boolean;
}

function ratingBorderColor(rating: string): string {
  const r = rating;
  if (r === 'BUY') return 'border-emerald-500/40';
  if (r === 'SELL') return 'border-red-500/40';
  if (r === 'NOT_RATED' || r === 'ERROR') return 'border-zinc-500/30';
  return 'border-yellow-500/40';
}

export default function ExecutiveSummary({ snapshots, recommendations, methodology, compare = true }: ExecutiveSummaryProps) {
  const feed = usePriceFeed();
  if (snapshots.length === 0) return null;
  // A fact about the price, not a rating, so companies without a rating count too.
  const performer = compare ? bestPerformer(snapshots) : null;

  // NOT_RATED stocks are excluded from every "best of" highlight — their data
  // failed validation or is incomplete, so ranking them is meaningless
  // (WO-ASA-001.3).
  const rated = !compare ? [] : snapshots.filter((s) => recommendations[s.ticker]?.rating !== 'NOT_RATED');

  // Best value (lowest positive P/E)
  const bestValue = [...rated]
    .filter((s) => s.trailing_pe != null && s.trailing_pe > 0)
    .sort((a, b) => (a.trailing_pe ?? Infinity) - (b.trailing_pe ?? Infinity))[0];

  // Strongest cash flow (highest FCF yield)
  const bestCashFlow = [...rated]
    .filter((s) => s.cash_flow.fcf_yield != null)
    .sort((a, b) => (b.cash_flow.fcf_yield ?? -Infinity) - (a.cash_flow.fcf_yield ?? -Infinity))[0];

  // WO-ASA-QA-001 §3: the report date is the DATA's own date (the feed timestamp
  // shared across the snapshots), one format — never today's date.
  const dataAsOf = snapshots.find((s) => s?.as_of)?.as_of;
  const dateStr = formatDate(dataAsOf ?? new Date());

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className="mb-8 bg-gradient-to-br from-[var(--color-surface-2)] to-[var(--color-surface-1)] border border-[var(--color-accent)]/20 rounded-2xl overflow-hidden"
    >
      {/* Gradient accent bar */}
      <div className="h-1 bg-gradient-to-r from-[var(--color-accent)] via-emerald-500 to-[var(--color-accent-dim)]" />

      <div className="px-6 py-5 space-y-5">
        {/* Header row */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--color-accent)]/10 flex items-center justify-center">
              <Award className="w-5 h-5 text-[var(--color-accent)]" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Executive Summary</h2>
              <div className="flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
                <Calendar className="w-3 h-3" />
                {dateStr}
                <span className="mx-1">·</span>
                {methodology === 'Growth & Quality' ? (
                  <Sparkles className="w-3 h-3" />
                ) : (
                  <BookOpen className="w-3 h-3" />
                )}
                {frameworkLabel(methodology)}
                <span className="mx-1">·</span>
                {snapshots.length} stock{snapshots.length !== 1 ? 's' : ''}
              </div>
            </div>
          </div>
        </div>

        {/* Rating pills */}
        <div className="flex flex-wrap gap-2">
          {snapshots.map((s) => {
            const rec = recommendations[s.ticker];
            const rating = rec?.rating ?? 'ERROR';
            const colorClass = rec ? ratingColor(rating) : 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30';
            const borderClass = rec ? ratingBorderColor(rating) : 'border-zinc-500/30';
            return (
              <div
                key={s.ticker}
                className={`flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-lg border ${borderClass} bg-[var(--color-surface-1)]`}
              >
                <span className="font-bold font-mono text-sm">{s.ticker}</span>
                <span className={`px-2 py-0.5 rounded text-xs font-bold border ${colorClass}`}>
                  {ratingWords(rec, s)}
                </span>
                {!s.price_hidden && <span className="text-xs text-[var(--color-text-muted)] font-mono">{formatPrice(s.price)}</span>}
              </div>
            );
          })}
        </div>

        {/* Key Highlights. At N=2, "Best" over a two-horse race is technically
            true and rhetorically misleading — label as a two-way comparison
            (WO-ASA-002.19 #6). Never shown at N=1. */}
        {snapshots.length >= 2 && (bestValue || bestCashFlow || performer) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {bestValue && (
              <div className="flex items-center gap-3 px-4 py-3 bg-[var(--color-surface-1)] rounded-xl border border-[var(--color-border)]/50">
                <DollarSign className="w-5 h-5 text-yellow-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs text-[var(--color-text-muted)]">{snapshots.length === 2 ? 'Lower P/E (of the two)' : 'Lowest P/E'}</div>
                  <div className="font-bold text-sm truncate">
                    {bestValue.ticker}{' '}
                    <span className="text-yellow-400 font-mono">{bestValue.trailing_pe?.toFixed(1)}x</span>
                  </div>
                  {oldStatements(bestValue) && <div className="text-xs text-[var(--color-text-secondary)]">{oldStatements(bestValue)}</div>}
                </div>
              </div>
            )}
            {bestCashFlow && (
              <div className="flex items-center gap-3 px-4 py-3 bg-[var(--color-surface-1)] rounded-xl border border-[var(--color-border)]/50">
                <Banknote className="w-5 h-5 text-cyan-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs text-[var(--color-text-muted)]">{snapshots.length === 2 ? 'Higher FCF Yield (of the two)' : 'Highest FCF Yield'}</div>
                  <div className="font-bold text-sm truncate">
                    {bestCashFlow.ticker}{' '}
                    <span className="text-cyan-400 font-mono">{bestCashFlow.cash_flow.fcf_yield?.toFixed(2)}% FCF</span>
                  </div>
                  {oldStatements(bestCashFlow) && <div className="text-xs text-[var(--color-text-secondary)]">{oldStatements(bestCashFlow)}</div>}
                </div>
              </div>
            )}
            {performer && (
              <div className="flex items-center gap-3 px-4 py-3 bg-[var(--color-surface-1)] rounded-xl border border-[var(--color-border)]/50">
                <TrendingUp className="w-5 h-5 text-[var(--color-accent)] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs text-[var(--color-text-secondary)]">{performer.label}</div>
                  <div className="font-bold text-sm">{performer.ticker} <span className="font-mono">{percent(performer.pct)}</span></div>
                  {performer.note && <div className="text-xs text-[var(--color-text-secondary)]">{performer.note}</div>}
                </div>
              </div>
            )}
          </div>
        )}
        {feed && hasClosingPrices(snapshots) && <p className="text-xs text-[var(--color-text-secondary)]">{feed.credit}</p>}
      </div>
    </motion.div>
  );
}
