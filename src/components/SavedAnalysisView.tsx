import { useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, ArrowLeft, Info, Loader2, RefreshCw } from 'lucide-react';
import type { FullHistoryEntry, Methodology } from '../types/stock';
import { frameworkLabel } from '../lib/formatters';
import { friendlyErrorMessage, revalue } from '../services/stockApi';
import { saveReport, writeUp } from '../services/reports';
import PriceEntry from './PriceEntry';
import ExecutiveSummary from './ExecutiveSummary';
import StockCard from './StockCard';
import ComparisonTable from './ComparisonTable';
import ReportActions from './ReportActions';
import BottomLine from './BottomLine';

interface SavedAnalysisViewProps {
  entry: FullHistoryEntry;
  onBack: () => void;
  /** Start a new analysis of these tickers (spends credits). */
  onReanalyze?: (tickers: string) => void;
  userId: string;
  /** A free re-run was saved as its own report. */
  onRerun: (entry: FullHistoryEntry) => void;
}

export default function SavedAnalysisView({ entry, onBack, onReanalyze, userId, onRerun }: SavedAnalysisViewProps) {
  const resultsRef = useRef<HTMLDivElement>(null);
  const methodology = entry.methodology as Methodology;
  const snapshots = entry.snapshots || [];
  const recommendations = entry.recommendation || {};
  const comparativeAnalysis = entry.comparative_analysis || null;
  const tickers = Array.isArray(entry.tickers) ? entry.tickers : [entry.tickers];

  // Reports saved before plans existed all included the comparison.
  const compare = snapshots.length < 2 || comparativeAnalysis !== null || new Date(entry.created_at) < new Date('2026-12-25');

  // Paid for on these filings: a new price is free. Reports from before the
  // user entered the price carry no such proof and need a new analysis.
  const free = snapshots.length > 0 && snapshots.every((s) => s.rerun);
  const [asking, setAsking] = useState(false);
  const [step, setStep] = useState<string | null>(null);
  const [problems, setProblems] = useState<{ text: string; tickers?: string }[]>([]);

  const rerun = async (prices: Record<string, number>) => {
    setAsking(false);
    setProblems([]);
    setStep('Recalculating at your new price...');
    try {
      const r = await revalue(snapshots, methodology, prices);
      const newer = r.errors.filter((e) => e.code === 'NEW_FILING').map((e) => e.ticker).join(' ');
      setProblems(r.errors.map((e) => ({ text: e.error, tickers: e.code === 'NEW_FILING' ? newer : undefined })));
      if (r.snapshots.length === 0) return;
      const written = await writeUp(r.snapshots, methodology, r.compare, setStep);
      const saved = await saveReport(userId, methodology, r.snapshots, written);
      if (!saved) {
        setProblems((p) => [...p, { text: 'The new valuation could not be saved to History, so it is not shown. No credit was used. Please try again.' }]);
      } else if (r.errors.length === 0) {
        onRerun(saved);
      } else {
        setProblems((p) => [...p, { text: `The new valuation of ${r.snapshots.map((s) => s.ticker).join(', ')} is saved in your History.` }]);
      }
    } catch (err) {
      setProblems([{ text: friendlyErrorMessage(err, 'The new valuation could not be completed. No credit was used.', tickers) }]);
    } finally {
      setStep(null);
    }
  };

  const dateStr = new Date(entry.created_at).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      {/* Back button */}
      <button
        onClick={onBack}
        className="no-print flex items-center gap-2 mb-6 text-sm font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-accent)] transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to History
      </button>

      {/* Date banner */}
      <motion.div
        initial={{ opacity: 0, y: -5 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex items-center gap-2 px-4 py-3 mb-6 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300 text-sm"
      >
        <Info className="w-4 h-4 shrink-0" />
        <span>
          Saved analysis from <strong>{dateStr}</strong> — the share {tickers.length > 1 ? 'prices' : 'price'} and figures are from that day.
        </span>
        {(free || onReanalyze) && !step && !asking && (
          <button
            onClick={() => (free ? setAsking(true) : onReanalyze?.(tickers.join(' ')))}
            className="no-print ml-auto shrink-0 min-h-11 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--color-accent)]/15 text-[var(--color-accent)] text-xs font-bold hover:bg-[var(--color-accent)]/25 transition-all"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {free ? 'Re-run with a new price (free)' : `New analysis (${tickers.length} credit${tickers.length > 1 ? 's' : ''})`}
          </button>
        )}
      </motion.div>

      {asking && (
        <PriceEntry
          companies={snapshots.map((s) => ({ ticker: s.ticker, name: s.name, units: s.shares_outstanding, adr: s.adr_ratio != null && s.adr_ratio !== 1 }))}
          cost="Free while the company's latest filing is the same."
          startLabel="Yes, re-run the valuation"
          onStart={rerun}
          onCancel={() => setAsking(false)}
        />
      )}
      {step && (
        <p role="status" className="no-print flex items-center justify-center gap-2 mb-6 text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-[var(--color-accent)]" /> {step}
        </p>
      )}
      {problems.map((p, i) => (
        <div key={i} role="alert" className="no-print flex flex-wrap items-center gap-2 px-4 py-3 mb-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" /> <span className="flex-1 min-w-[200px]">{p.text}</span>
          {p.tickers && onReanalyze && (
            <button onClick={() => onReanalyze(p.tickers!)} className="min-h-11 px-3 py-1.5 rounded-lg border border-amber-500/40 text-xs font-bold hover:bg-amber-500/10">New analysis</button>
          )}
        </div>
      ))}

      {/* Report actions */}
      <ReportActions
        snapshots={snapshots}
        methodology={methodology}
        comparativeAnalysis={comparativeAnalysis}
        plainSummary={entry.plain_summary}
        resultsRef={resultsRef}
        onReanalyze={onReanalyze}
      />

      {/* Results content — captured for PDF export */}
      <div ref={resultsRef}>
        {/* Framework banner — carried by screen, PDF capture, and Print */}
        <p className="text-center text-sm text-[var(--color-text-secondary)] mb-4">
          Analyzed with: <span className="font-bold text-[var(--color-accent)]">{frameworkLabel(methodology)}</span>
        </p>

        {/* Bottom Line (saved with the report from Jul 2026 on; self-hides when absent) */}
        <BottomLine summary={entry.plain_summary ?? null} />

        {/* Executive Summary */}
        <ExecutiveSummary
          snapshots={snapshots}
          recommendations={recommendations}
          methodology={methodology}
          comparativeAnalysis={comparativeAnalysis}
          compare={compare}
        />

        {/* Comparison Table */}
        {snapshots.length >= 2 && compare && (
          <ComparisonTable
            snapshots={snapshots}
            comparativeAnalysis={comparativeAnalysis}
            recommendations={recommendations}
            methodology={methodology}
          />
        )}

        <div className="space-y-8">
          {snapshots.map((snap, i) => (
            <motion.div
              key={snap.ticker}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.1 }}
            >
              <StockCard
                snapshot={snap}
                recommendation={recommendations[snap.ticker]}
                methodology={methodology}
              />
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}
