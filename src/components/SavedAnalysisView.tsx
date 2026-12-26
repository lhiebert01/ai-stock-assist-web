import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, ArrowLeft, Info, RefreshCw } from 'lucide-react';
import type { FullHistoryEntry, Methodology } from '../types/stock';
import { frameworkLabel } from '../lib/formatters';
import { asHistoryEntry, followRun, runError, startRerun, type RunTicker, type RunView } from '../services/runs';
import { shownReport, usePriceFeed } from '../lib/priceFeed';
import RunProgress from './RunProgress';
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
  /** A free re-run was saved as its own report. */
  onRerun: (entry: FullHistoryEntry) => void;
}

export default function SavedAnalysisView({ entry, onBack, onReanalyze, onRerun }: SavedAnalysisViewProps) {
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
  const [progress, setProgress] = useState<RunTicker[] | null>(null);
  const [connected, setConnected] = useState(true);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [problems, setProblems] = useState<{ text: string; tickers?: string }[]>([]);
  const following = useRef<AbortController | null>(null);
  const request = useRef<{ key: string; id: string } | null>(null);
  useEffect(() => () => following.current?.abort(), []);

  const view = shownReport(usePriceFeed(), { snapshots, recommendations, analysis: comparativeAnalysis, summary: entry.plain_summary ?? null });

  const rerun = async (prices: Record<string, number>, dates: Record<string, string>, closes: Record<string, string> = {}) => {
    const key = JSON.stringify([prices, closes]);
    if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
    following.current = new AbortController();
    setAsking(false);
    setProblems([]);
    setConnected(true);
    setProgress(snapshots.map((s) => ({ ticker: s.ticker, state: 'waiting' })));
    let run: RunView | null;
    try {
      await startRerun(request.current.id, snapshots, methodology, prices, dates, closes);
      run = await followRun(request.current.id, (v) => setProgress(v.tickers), setConnected, following.current.signal);
    } catch (err) {
      setProblems([{ text: runError(err) }]);
      setAsking(true);            // the prices are still in their boxes
      return;
    } finally {
      setProgress(null);
    }
    if (!run) return;            // the page was left: the result is in History
    request.current = null;
    const failed = run.tickers.filter((t) => t.state === 'failed');
    const newer = failed.filter((t) => /newer filing/.test(t.reason ?? '')).map((t) => t.ticker).join(' ');
    if (failed.length === 0) { onRerun(asHistoryEntry(run)); return; }
    setProblems([
      ...failed.map((t) => ({ text: `${t.ticker}: ${t.reason}`, tickers: /newer filing/.test(t.reason ?? '') ? newer : undefined })),
      ...(run.result!.snapshots.length > 0 ? [{ text: `The new valuation of ${run.result!.snapshots.map((s) => s.ticker).join(', ')} is saved in your History.` }] : []),
    ]);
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
        {(free || onReanalyze) && !progress && !asking && (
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
          typed={typed}
          onTyped={setTyped}
        />
      )}
      {progress && <RunProgress tickers={progress} connected={connected} />}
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
        recommendations={recommendations}
        comparativeAnalysis={comparativeAnalysis}
        plainSummary={entry.plain_summary}
        compare={compare}
        onReanalyze={onReanalyze}
      />

      <div>
        {/* Framework banner — carried by the screen and Print */}
        <p className="text-center text-sm text-[var(--color-text-secondary)] mb-4">
          Analyzed with: <span className="font-bold text-[var(--color-accent)]">{frameworkLabel(methodology)}</span>
        </p>

        {view.note && <p role="status" className="text-center text-sm text-[var(--color-text-secondary)] mb-4">{view.note}</p>}

        {/* Bottom Line (saved with the report from Jul 2026 on; self-hides when absent) */}
        <BottomLine summary={view.summary} />

        {/* Executive Summary */}
        <ExecutiveSummary
          snapshots={view.snapshots}
          recommendations={view.recommendations}
          methodology={methodology}
          comparativeAnalysis={view.analysis}
          compare={compare}
        />

        {/* Comparison Table */}
        {snapshots.length >= 2 && compare && (
          <ComparisonTable
            snapshots={view.snapshots}
            comparativeAnalysis={view.analysis}
            recommendations={view.recommendations}
            methodology={methodology}
          />
        )}

        <div className="space-y-8">
          {view.snapshots.map((snap, i) => (
            <motion.div
              key={snap.ticker}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.1 }}
            >
              <StockCard
                snapshot={snap}
                recommendation={view.recommendations[snap.ticker]}
                methodology={methodology}
              />
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}
