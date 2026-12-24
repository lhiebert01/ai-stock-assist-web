import { useState } from 'react';
import { FileDown, FileText, Printer, Loader2 } from 'lucide-react';
import type { AIRecommendation, Methodology, StockSnapshot } from '../types/stock';
import { localDate } from '../lib/price';
import { ApiError, exportReport, friendlyErrorMessage } from '../services/stockApi';

interface ReportActionsProps {
  snapshots: StockSnapshot[];
  recommendations: Record<string, AIRecommendation>;
  methodology: Methodology;
  comparativeAnalysis: string | null;
  plainSummary?: string | null;
  compare: boolean;
  /** When set, a report the checks refuse (422) offers a one-click fresh run. */
  onReanalyze?: (tickers: string) => void;
}

/** The PDF and the Word file are printed by the server from one source, so both
 * say what the page says, with real tables and text that can be selected. */
export default function ReportActions({ snapshots, recommendations, methodology, comparativeAnalysis, plainSummary, compare, onReanalyze }: ReportActionsProps) {
  const [working, setWorking] = useState<'pdf' | 'word' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportBlocked, setExportBlocked] = useState(false);

  const tickers = snapshots.map((s) => s.ticker);

  const download = async (kind: 'pdf' | 'word') => {
    if (working) return;
    setWorking(kind);
    setExportError(null);
    setExportBlocked(false);
    try {
      const blob = await exportReport(kind, { snapshots, recommendations, analysis: comparativeAnalysis, plainSummary: plainSummary ?? null, methodology, compare });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Stock-Analysis-${tickers.join('-')}-${localDate()}.${kind === 'pdf' ? 'pdf' : 'docx'}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 60_000); // iPhones read the file after the click returns
    } catch (err) {
      console.error('Export failed:', err);
      if (err instanceof ApiError && err.status === 422) {
        setExportBlocked(true);
        setExportError(
          'This report can\'t be exported as a document. Its saved data no longer passes our ' +
          'data checks (this typically affects analyses saved before the checks existed). ' +
          'Run a new analysis of these tickers for a clean report. Print still works for this page as it is.'
        );
      } else {
        setExportError(friendlyErrorMessage(err, 'The file could not be made. Please try again.'));
      }
    } finally {
      setWorking(null);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="no-print flex items-center justify-center gap-2 mb-6 flex-wrap">
      <button
        onClick={() => download('pdf')}
        disabled={working != null}
        className="flex items-center gap-2 px-4 py-2 bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-lg text-sm font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-accent)] hover:border-[var(--color-accent)]/30 transition-all disabled:opacity-50"
      >
        {working === 'pdf' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
        Download PDF
      </button>
      <button
        onClick={() => download('word')}
        disabled={working != null}
        className="flex items-center gap-2 px-4 py-2 bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-lg text-sm font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-accent)] hover:border-[var(--color-accent)]/30 transition-all disabled:opacity-50"
      >
        {working === 'word' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
        Download Word
      </button>
      <button
        onClick={handlePrint}
        className="flex items-center gap-2 px-4 py-2 bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-lg text-sm font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-accent)] hover:border-[var(--color-accent)]/30 transition-all"
      >
        <Printer className="w-4 h-4" />
        Print
      </button>
      {exportError && (
        <div className="w-full text-center mt-1">
          <p className={`text-xs ${exportBlocked ? 'text-amber-300' : 'text-red-400'} max-w-2xl mx-auto`}>{exportError}</p>
          {exportBlocked && onReanalyze && (
            <button
              onClick={() => onReanalyze(tickers.join(' '))}
              className="mt-2 px-4 py-2 rounded-lg bg-[var(--color-accent)]/15 text-[var(--color-accent)] text-xs font-bold hover:bg-[var(--color-accent)]/25 transition-all"
            >
              New analysis of {tickers.join(', ')} ({tickers.length} credit{tickers.length > 1 ? 's' : ''})
            </button>
          )}
        </div>
      )}
    </div>
  );
}
