import { useState } from 'react';
import { motion } from 'motion/react';
import { Table2, Brain, ChevronDown, ChevronUp } from 'lucide-react';
import type { StockSnapshot, AIRecommendation, Methodology } from '../types/stock';
import { formatPrice, humanMoney, ratingColor, ratingWords, isFiniteNum } from '../lib/formatters';
import { ESTIMATE_LABEL } from '../lib/price';
import { hasClosingPrices, percent, priceChange, usePriceFeed } from '../lib/priceFeed';
import AnalysisCards from './AnalysisCards';

interface ComparisonTableProps {
  snapshots: StockSnapshot[];
  comparativeAnalysis: string | null;
  recommendations?: Record<string, AIRecommendation>;
  methodology?: Methodology;
}

const TH = 'px-4 py-3 font-medium text-[var(--color-text-secondary)] text-xs uppercase tracking-wider whitespace-nowrap';
const TD = 'text-right px-4 py-3 font-mono';
const NA = <span className="font-sans text-xs text-[var(--color-text-secondary)]">Not available</span>;

function bestInColumn(snapshots: StockSnapshot[], getter: (s: StockSnapshot) => number | null, mode: 'max' | 'min' = 'max'): string | null {
  let best: { ticker: string; val: number } | null = null;
  for (const s of snapshots) {
    const v = getter(s);
    if (v == null) continue;
    if (!best || (mode === 'max' ? v > best.val : v < best.val)) best = { ticker: s.ticker, val: v };
  }
  return best?.ticker ?? null;
}

export default function ComparisonTable({
  snapshots,
  comparativeAnalysis,
  recommendations,
  methodology,
}: ComparisonTableProps) {
  const [showAnalysis, setShowAnalysis] = useState(true);
  const feed = usePriceFeed();
  const changes = snapshots.some((s) => s.price_feed?.available);

  // Compute column bests
  const bestPe = bestInColumn(snapshots, (s) => (isFiniteNum(s.trailing_pe) && s.trailing_pe > 0 ? s.trailing_pe : null), 'min');
  const bestFcf = bestInColumn(snapshots, (s) => s.cash_flow.fcf_yield, 'max');
  const bestRoe = bestInColumn(snapshots, (s) => s.screening_metrics.return_on_equity, 'max');

  const highlightClass = (ticker: string, best: string | null) =>
    ticker === best ? 'bg-emerald-500/8' : '';

  return (
    <div className="mb-8 space-y-4">
      {/* Comparison Grid */}
      <div className="bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-2xl overflow-hidden">
        <div className="flex items-center gap-2 px-6 py-4 border-b border-[var(--color-border)]">
          <Table2 className="w-5 h-5 text-[var(--color-accent)]" />
          <h3 className="font-bold">Stock Comparison</h3>
          <span className="text-sm text-[var(--color-text-muted)]">({snapshots.length} stocks)</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--color-border)]">
                <th className={`${TH} text-left sticky left-0 bg-[var(--color-surface-2)] z-10`}>Ticker</th>
                <th className={`${TH} text-right`}>Price</th>
                <th className={`${TH} text-center`}>Verdict</th>
                {changes && <><th className={`${TH} text-right`}>Year to date</th><th className={`${TH} text-right`}>1 year</th></>}
                <th className={`${TH} text-right`}>P/E</th>
                <th className={`${TH} text-right`}>FCF Yield</th>
                <th className={`${TH} text-right hidden md:table-cell`}>ROE</th>
                <th className={`${TH} text-right hidden lg:table-cell`}>Div Yield</th>
                <th className={`${TH} text-right whitespace-normal min-w-[150px]`}>{ESTIMATE_LABEL}</th>
                <th className={`${TH} text-right hidden md:table-cell`}>Mkt Cap</th>
              </tr>
            </thead>
            <tbody>
              {snapshots.map((s) => {
                const rec = recommendations?.[s.ticker];
                const sm = s.screening_metrics;
                return (
                  <tr key={s.ticker} className="border-b border-[var(--color-border)]/50 hover:bg-white/[0.02] transition-colors">
                    <td className="px-4 py-3 sticky left-0 bg-[var(--color-surface-2)] z-10">
                      <div className="font-bold">{s.ticker}</div>
                      <div className="text-xs text-[var(--color-text-secondary)] truncate max-w-[120px]">{s.name}</div>
                    </td>
                    <td className={TD}>{s.price_hidden ? NA : formatPrice(s.price)}</td>
                    <td className="text-center px-4 py-3">
                      {rec && rec.rating !== 'ERROR'
                        ? <span className={`inline-block px-2 py-0.5 rounded text-xs font-bold border ${ratingColor(rec.rating)}`}>{ratingWords(rec, s)}</span>
                        : NA}
                    </td>
                    {changes && ['ytd', 'year'].map((k) => <td key={k} className={TD}>{priceChange(s, k) != null ? percent(priceChange(s, k)!) : NA}</td>)}
                    <td className={`${TD} ${highlightClass(s.ticker, bestPe)}`}>
                      {isFiniteNum(s.trailing_pe) && s.trailing_pe > 0 ? `${s.trailing_pe.toFixed(1)}x` : NA}
                    </td>
                    <td className={`${TD} ${highlightClass(s.ticker, bestFcf)}`}>
                      {s.cash_flow.fcf_yield != null ? `${s.cash_flow.fcf_yield.toFixed(2)}%` : NA}
                    </td>
                    <td className={`${TD} hidden md:table-cell ${highlightClass(s.ticker, bestRoe)}`}>
                      {sm.return_on_equity != null ? `${(sm.return_on_equity * 100).toFixed(1)}%` : NA}
                    </td>
                    <td className={`${TD} hidden lg:table-cell`}>
                      {sm.dividend_yield != null ? `${(sm.dividend_yield * 100).toFixed(2)}%` : NA}
                    </td>
                    <td className={TD}>{s.graham_number != null ? formatPrice(s.graham_number) : NA}</td>
                    <td className={`${TD} hidden md:table-cell`}>{s.market_cap != null ? humanMoney(s.market_cap) : NA}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {feed && hasClosingPrices(snapshots) && <p className="px-6 py-3 text-xs text-[var(--color-text-secondary)]">{feed.credit}</p>}
      </div>

      {/* AI Comparative Analysis */}
      {comparativeAnalysis && (
        <div className="bg-[var(--color-surface-2)] border border-[var(--color-accent)]/20 rounded-2xl overflow-hidden">
          <button
            onClick={() => setShowAnalysis(!showAnalysis)}
            className="w-full flex items-center justify-between px-6 py-4 hover:bg-white/[0.02] transition-colors"
          >
            <div className="flex items-center gap-2">
              <Brain className="w-5 h-5 text-[var(--color-accent)]" />
              <h3 className="font-bold">AI Comparative Analysis</h3>
            </div>
            {showAnalysis ? <ChevronUp className="w-5 h-5 text-[var(--color-text-muted)]" /> : <ChevronDown className="w-5 h-5 text-[var(--color-text-muted)]" />}
          </button>

          {showAnalysis && (
            <div className="px-6 pb-6">
              <AnalysisCards
                analysis={comparativeAnalysis}
                snapshots={snapshots}
                recommendations={recommendations}
                methodology={methodology ?? 'Growth & Quality'}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
