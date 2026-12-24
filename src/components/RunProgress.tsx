import { AlertCircle, Check, Loader2, WifiOff } from 'lucide-react';
import type { RunTicker } from '../services/runs';

const WORDS: Record<RunTicker['state'], string> = {
  waiting: 'Waiting', reading: 'Reading the filings', writing: 'Writing the analysis', done: 'Done', failed: 'Could not be completed',
};

/** Where each company is while a run is going. */
export default function RunProgress({ tickers, connected }: { tickers: RunTicker[]; connected: boolean }) {
  const over = tickers.filter((t) => t.state === 'done' || t.state === 'failed').length;
  return (
    <section className="max-w-xl mx-auto py-8" aria-labelledby="run-h">
      <h2 id="run-h" role="status" className="text-lg font-bold mb-1">
        {over === tickers.length ? 'Finishing the report' : tickers.length === 1 ? `Analyzing ${tickers[0].ticker}` : `Analyzing ${tickers.length} companies: ${over} finished`}
      </h2>
      <p className="text-sm text-[var(--color-text-secondary)] mb-4">
        You can lock your phone or leave this page. The work continues, and the report will be here and in your History.
      </p>
      {!connected && (
        <p role="status" className="flex items-center gap-2 px-4 py-3 mb-4 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300 text-sm">
          <WifiOff className="w-4 h-4 shrink-0" /> This page has lost its connection to our server. The run continues there, and this page will catch up.
        </p>
      )}
      <ul className="bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl divide-y divide-[var(--color-border)]/50">
        {tickers.map((t) => (
          <li key={t.ticker} className="px-4 py-3 text-sm">
            <div className="flex items-center gap-3">
              <span className="font-bold font-mono w-16 shrink-0">{t.ticker}</span>
              <span className="flex-1 text-[var(--color-text-secondary)]">{WORDS[t.state]}</span>
              {t.state === 'done' ? <Check className="w-4 h-4 text-emerald-400" />
                : t.state === 'failed' ? <AlertCircle className="w-4 h-4 text-red-400" />
                : t.state === 'waiting' ? null : <Loader2 className="w-4 h-4 animate-spin text-[var(--color-accent)]" />}
            </div>
            {t.reason && <p className="mt-1 text-xs text-red-300">{t.reason}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
