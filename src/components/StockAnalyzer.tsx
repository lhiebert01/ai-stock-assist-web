import { useState, useRef, useEffect } from 'react';
import { motion } from 'motion/react';
import { Search, Loader2, BarChart3, BookOpen, Sparkles, X, AlertCircle, HelpCircle } from 'lucide-react';
import { frameworkLabel, FRAMEWORK_EXPLAINERS, ratingWords } from '../lib/formatters';
import { CHOOSING_A_LENS } from '../lib/metricsDictionary';
import type { StockSnapshot, AIRecommendation, Methodology } from '../types/stock';
import { analysesLeft, canCompare, type Balance, type UserProfile } from '../types/user';
import { startCheckout } from '../services/billing';
import { PACK_ANALYSES, PRICES, dollars } from '../../shared/plans.js';
import { validateSymbols, friendlyErrorMessage } from '../services/stockApi';
import { followRun, forgetRun, pendingRun, rememberRun, runError, startRun, type PendingRun, type RunResult, type RunTicker, type RunView } from '../services/runs';
import type { SymbolFinding } from '../types/stock';
import { listWatchlist, addToWatchlist, removeFromWatchlist } from '../services/watchlistApi';
import { shownReport, usePriceFeed } from '../lib/priceFeed';
import PriceEntry from './PriceEntry';
import RunProgress from './RunProgress';
import StockCard from './StockCard';
import ComparisonTable from './ComparisonTable';
import BottomLine from './BottomLine';
import MetricsGlossary from './MetricsGlossary';
import ExecutiveSummary from './ExecutiveSummary';
import ReportActions from './ReportActions';

interface StockAnalyzerProps {
  userId: string;
  userProfile: UserProfile | null;
  /** The balance the server reported after charging. */
  onCreditsUsed: (count: number, balance?: Balance | null) => void;
  onSeePlans: () => void;
  initialTickers?: string;
}

export default function StockAnalyzer({ userId, userProfile, onCreditsUsed, onSeePlans, initialTickers = '' }: StockAnalyzerProps) {
  const [input, setInput] = useState(initialTickers);
  const [methodology, setMethodology] = useState<Methodology>('Growth & Quality');
  const [loading, setLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState('');
  const [snapshots, setSnapshots] = useState<StockSnapshot[]>([]);
  const [recommendations, setRecommendations] = useState<Record<string, AIRecommendation>>({});
  const [comparativeAnalysis, setComparativeAnalysis] = useState<string | null>(null);
  const [plainSummary, setPlainSummary] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  // Amber, non-blocking notices (history-save trouble, low-credit nudge)
  const [notices, setNotices] = useState<string[]>([]);
  // Pre-flight findings (batch validation directive): ONE panel listing every
  // non-valid symbol with its per-item action — never fail-fast one at a time.
  const [findings, setFindings] = useState<SymbolFinding[]>([]);
  // Checked companies waiting for the user's share prices.
  const [toPrice, setToPrice] = useState<SymbolFinding[]>([]);
  // What the user typed, per ticker. It outlives a failed run.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [progress, setProgress] = useState<RunTicker[] | null>(null);
  const [connected, setConnected] = useState(true);
  const [failedTickers, setFailedTickers] = useState<string[]>([]);
  const following = useRef<AbortController | null>(null);
  const lastRequest = useRef<{ key: string; id: string } | null>(null);
  // Set when a request needs more analyses than the account has: nothing runs.
  const [shortBy, setShortBy] = useState<{ needed: number; have: number } | null>(null);
  const [useEarlier, setUseEarlier] = useState(false);
  const [compareOn, setCompareOn] = useState(false); // did THIS run include Multi-Stock Compare
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [frameworkInfoOpen, setFrameworkInfoOpen] = useState(false);
  // Watchlist state — undefined until loaded; null when the table isn't live yet
  const [watched, setWatched] = useState<Set<string> | null>(null);

  useEffect(() => {
    (async () => {
      const result = await listWatchlist();
      setWatched(result.unavailable ? null : new Set(result.entries.map((e) => e.ticker)));
    })();
  }, []);

  const toggleWatch = async (ticker: string) => {
    if (watched == null) return;
    if (watched.has(ticker)) {
      const { ok } = await removeFromWatchlist(ticker);
      if (ok) setWatched((prev) => { const n = new Set(prev); n.delete(ticker); return n; });
    } else {
      const snap = snapshots.find((s) => s.ticker === ticker);
      // A closing price is not copied anywhere outside the report.
      const { ok } = await addToWatchlist(userId, ticker, snap?.price_close_on ? null : snap?.price ?? null, recommendations[ticker] ? ratingWords(recommendations[ticker], snap) : null);
      if (ok) setWatched((prev) => new Set(prev).add(ticker));
    }
  };

  const credits = analysesLeft(userProfile);
  // Read after the symbol check, by which time a balance still loading when the
  // button was pressed has arrived. Unknown is not zero: the server decides.
  const available = useRef(Infinity);
  available.current = userProfile ? credits : Infinity;
  // On the Investor plan the monthly allowance is always used first, so spending earlier credits on
  // Multi-Stock Compare is the user's own choice.
  const mustChoose = userProfile?.active_plan === 'investor' && canCompare(userProfile);

  const handleAnalyze = async (tickersOverride?: string[]) => {
    const tickers = (tickersOverride ?? input
      .toUpperCase()
      .split(/[\s,]+/)
      .map((t) => t.trim())
      .filter(Boolean))
      .slice(0, 10);

    if (tickers.length === 0) return;
    const distinct = [...new Set(tickers)];
    setShortBy(null);
    setFindings([]);
    setToPrice([]);
    setErrors([]);
    setFailedTickers([]);

    // ── Batch pre-flight (one pass, ALL findings) ─────────────────────
    // Every symbol is checked, and every company's filings confirmed usable,
    // before a price is asked for and before any credit is spent. One panel,
    // one press — never N resolve→re-press cycles.
    let classified: SymbolFinding[];
    try {
      setLoadingStep('Checking the companies and their latest filings...');
      setLoading(true);
      classified = (await validateSymbols(distinct)).findings;
    } catch (err) {
      setErrors([friendlyErrorMessage(err, 'We could not check these tickers. Please try again.')]);
      return;
    } finally {
      setLoading(false);
      setLoadingStep('');
    }
    const issues = classified.filter((f) => f.status !== 'VALID');
    if (issues.length > 0) {
      setFindings(issues.map((f) => ({ ...f, action: f.status === 'ALIAS' ? 'replace' : 'remove' })));
      return;
    }
    if (available.current < distinct.length) {
      setShortBy({ needed: distinct.length, have: available.current });
      return;
    }
    setToPrice(classified);
  };

  /** Runs once the user has typed and confirmed every price. */
  const runAnalysis = async (prices: Record<string, number>, dates: Record<string, string>, closes: Record<string, string> = {}) => {
    const companies = toPrice;
    const tickers = companies.map((c) => c.symbol);
    const compare = canCompare(userProfile, tickers.length) && (!mustChoose || useEarlier);
    // Pressing start again after a lost connection repeats the same request, which is charged once.
    const key = JSON.stringify([tickers, methodology, compare, prices, closes]);
    if (lastRequest.current?.key !== key) lastRequest.current = { key, id: crypto.randomUUID() };
    const id = lastRequest.current.id;

    setToPrice([]);
    setErrors([]);
    setNotices([]);
    setFailedTickers([]);
    setSnapshots([]);
    setRecommendations({});
    setComparativeAnalysis(null);
    setPlainSummary(null);
    setConnected(true);
    setProgress(tickers.map((ticker) => ({ ticker, state: 'waiting' })));
    const run: PendingRun = { id, userId, tickers, methodology, typed };
    // Remembered before it is sent: if the reply is lost, the page still finds the run.
    rememberRun(run);
    try {
      await startRun(id, tickers, methodology, compare, prices, dates, closes);
    } catch (err) {
      forgetRun();
      setProgress(null);
      const e = err as { status?: number; message: string };
      if (e.status === 402) setShortBy({ needed: tickers.length, have: Number(/you have (\d+)/.exec(e.message)?.[1] ?? 0) });
      else setErrors([runError(err)]);
      setToPrice(companies);      // every price is still in its box
      return;
    }
    await follow(run);
  };

  /** Watch a run until it is done, then show it. Also used after a reload. */
  const follow = async (run: PendingRun) => {
    following.current?.abort();
    const mine = new AbortController();
    following.current = mine;
    let view: RunView | null = null;
    try {
      view = await followRun(run.id, (v) => setProgress(v.tickers), setConnected, mine.signal);
      if (!view) return;          // the page was left; the run is remembered
    } catch (err) {
      if ((err as { status?: number }).status !== 401) forgetRun();
      setProgress(null);
      setErrors([runError(err)]);
      return;
    }
    forgetRun();
    lastRequest.current = null;
    setProgress(null);
    show(view, view.result!);
  };

  const show = (view: RunView, r: RunResult) => {
    setMethodology(view.methodology);
    setSnapshots(r.snapshots);
    setRecommendations(r.recommendations);
    setComparativeAnalysis(r.analysis ?? null);
    setPlainSummary(r.plain_summary ?? null);
    setCompareOn(r.snapshots.length < 2 || r.compare === true);
    if (r.snapshots.length > 0) onCreditsUsed(r.snapshots.length, r.balance);

    const failed = view.tickers.filter((t) => t.state === 'failed');
    const n = r.snapshots.length;
    setFailedTickers(failed.map((t) => t.ticker));
    setErrors([
      ...failed.map((t) => `${t.ticker}: ${t.reason ?? 'could not be completed.'}`),
      ...(failed.length > 0 ? [n > 0 ? `The other ${n === 1 ? 'company is' : `${n} companies are`} below. This run used ${n} ${n === 1 ? 'analysis' : 'analyses'}.` : 'Nothing was charged.'] : []),
    ]);
    // Finished companies no longer need their typed price; failed ones keep it.
    const done = new Set(r.snapshots.map((s) => s.ticker));
    setTyped((prev) => Object.fromEntries(Object.entries(prev).filter(([t]) => !done.has(t.split('@')[0]))));

    const left = r.balance?.remaining;
    setNotices([
      ...(r.comparison_missing ? ['The written comparison could not be produced this time. The side-by-side table and every company\'s own analysis are complete.'] : []),
      ...(n > 0 && left != null && left <= 2 ? [left === 0
        ? 'That was your last available analysis. Choose a plan or add a pack to continue.'
        : `You have ${left} ${left === 1 ? 'analysis' : 'analyses'} available.`] : []),
    ]);
  };

  // Back on the page (after a reload, a locked phone, or another screen): pick the run up.
  useEffect(() => {
    const run = pendingRun(userId);
    if (run) {
      setInput(run.tickers.join(' '));
      setMethodology(run.methodology);
      setTyped(run.typed ?? {});
      setProgress(run.tickers.map((ticker) => ({ ticker, state: 'waiting' })));
      void follow(run);
    }
    return () => following.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const busy = loading || progress != null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !busy) handleAnalyze();
  };

  // Row buttons act IMMEDIATELY (owner tweak): the input text and the row
  // update on click — no second press needed for that symbol.
  const applyFinding = (symbol: string, action: 'replace' | 'remove') => {
    const f = findings.find((x) => x.symbol === symbol);
    const replacement = action === 'replace' && f?.suggested ? f.suggested : null;
    setInput((prev) =>
      prev
        .split(/([\s,]+)/) // keep separators so the rest of the input is untouched
        .map((tok) => (tok.toUpperCase() === symbol ? (replacement ?? '') : tok))
        .join('')
        .replace(/[\s,]{2,}/g, ' ')
        .replace(/^[\s,]+|[\s,]+$/g, '')
    );
    setFindings((prev) => prev.filter((x) => x.symbol !== symbol));
  };

  // Apply every finding's chosen action, then run — ONE press total.
  const applyResolutionsAndAnalyze = () => {
    const original = input.toUpperCase().split(/[\s,]+/).map((t) => t.trim()).filter(Boolean).slice(0, 10);
    const bySymbol = new Map(findings.map((f) => [f.symbol, f]));
    const resolved: string[] = [];
    for (const t of original) {
      const f = bySymbol.get(t);
      if (!f) { resolved.push(t); continue; }
      if (f.action === 'replace' && f.suggested) resolved.push(f.suggested);
      // 'remove' → skip
    }
    const deduped = [...new Set(resolved)];
    setInput(deduped.join(' '));
    setFindings([]);
    if (deduped.length > 0) handleAnalyze(deduped);
  };

  const view = shownReport(usePriceFeed(), { snapshots, recommendations, analysis: comparativeAnalysis, summary: plainSummary });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      {/* Input Section */}
      <div className="max-w-3xl mx-auto mb-10">
        <div className="text-center mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold mb-2">Stock Analysis</h1>
          <p className="text-[var(--color-text-secondary)] text-sm">
            Enter up to 10 tickers separated by spaces or commas. Each one uses 1 analysis.
          </p>
        </div>

        {/* Ticker Input */}
        <div className="relative mb-4">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-text-muted)]" />
          <input
            type="text"
            value={input}
            onChange={(e) => { setInput(e.target.value); setToPrice([]); }}
            onKeyDown={handleKeyDown}
            placeholder="AAPL MSFT GOOGL AMZN NVDA"
            className="w-full pl-12 pr-36 py-4 bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl text-lg font-mono text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:ring-2 focus:ring-[var(--color-accent)]/30 focus:border-[var(--color-accent)] transition-all outline-none"
            disabled={busy}
          />
          <button
            onClick={() => handleAnalyze()}
            disabled={busy || !input.trim()}
            className="absolute right-2 top-1/2 -translate-y-1/2 px-6 py-2.5 bg-[var(--color-accent)] text-[var(--color-surface-0)] font-bold rounded-lg hover:brightness-110 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <BarChart3 className="w-4 h-4" />}
            Analyze
          </button>
        </div>

        {mustChoose && (
          <label className="flex items-center justify-center gap-2 mb-4 text-sm text-[var(--color-text-primary)] cursor-pointer">
            <input type="checkbox" checked={useEarlier} onChange={(e) => setUseEarlier(e.target.checked)} className="w-4 h-4 accent-[var(--color-accent)]" />
            Include Multi-Stock Compare, using your {userProfile?.legacy_credits} earlier credits
          </label>
        )}

        {/* Methodology Toggle + Metrics Guide */}
        <div className="flex items-center justify-center gap-3 flex-wrap">
          <span className="text-xs text-[var(--color-text-muted)] uppercase tracking-wider font-bold">Analysis Framework:</span>
          <div className="flex bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-lg p-1">
            <button
              onClick={() => setMethodology('Growth & Quality')}
              className={`flex flex-col items-center px-4 py-1.5 rounded-md transition-all ${
                methodology === 'Growth & Quality'
                  ? 'bg-[var(--color-accent)]/15 text-[var(--color-accent)]'
                  : 'text-[var(--color-text-secondary)] hover:text-white'
              }`}
            >
              <span className="flex items-center gap-1.5 text-sm font-medium">
                <Sparkles className="w-3.5 h-3.5" />
                Growth &amp; Quality
              </span>
              <span className="text-[10px] font-normal opacity-80 leading-tight">
                {CHOOSING_A_LENS.sublabels['Growth & Quality']}
              </span>
            </button>
            <button
              onClick={() => setMethodology('Graham Value Investing')}
              className={`flex flex-col items-center px-4 py-1.5 rounded-md transition-all ${
                methodology === 'Graham Value Investing'
                  ? 'bg-[var(--color-accent)]/15 text-[var(--color-accent)]'
                  : 'text-[var(--color-text-secondary)] hover:text-white'
              }`}
            >
              <span className="flex items-center gap-1.5 text-sm font-medium">
                <BookOpen className="w-3.5 h-3.5" />
                Graham Classic
              </span>
              <span className="text-[10px] font-normal opacity-80 leading-tight">
                {CHOOSING_A_LENS.sublabels['Graham Value Investing']}
              </span>
            </button>
          </div>
          {/* Framework explainer (WO-ASA-005.2): hover via title, tap via ⓘ */}
          <button
            onClick={() => setFrameworkInfoOpen((v) => !v)}
            title={FRAMEWORK_EXPLAINERS[methodology]}
            className="p-1.5 rounded-lg text-[var(--color-text-muted)] hover:text-[var(--color-accent)] hover:bg-[var(--color-accent)]/10 transition-all"
            aria-label="About this framework"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          <button
            onClick={() => setGlossaryOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-accent)] hover:bg-[var(--color-accent)]/10 transition-all"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Metrics Guide
          </button>
        </div>

        {frameworkInfoOpen && (
          <div className="mt-3 max-w-xl mx-auto px-4 py-4 bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-xl text-xs text-[var(--color-text-secondary)] leading-relaxed space-y-2">
            <div className="text-sm font-bold text-[var(--color-text-primary)]">{CHOOSING_A_LENS.title}</div>
            <p className="font-semibold text-[var(--color-text-primary)]">{CHOOSING_A_LENS.recommendation}</p>
            {CHOOSING_A_LENS.lenses.map((l) => (
              <p key={l.name}>
                <span className="font-bold text-[var(--color-text-primary)]">{l.name}</span> asks: &ldquo;{l.question}&rdquo; — {l.detail}
              </p>
            ))}
            <p>{CHOOSING_A_LENS.bothProduce}</p>
            <p className="opacity-90">{CHOOSING_A_LENS.honestNote}</p>
            <a href={CHOOSING_A_LENS.footerLinkHref} className="text-[var(--color-accent)] font-medium hover:underline">
              {CHOOSING_A_LENS.footerLinkText}
            </a>
          </div>
        )}
      </div>

      {progress && <RunProgress tickers={progress} connected={connected} />}

      {!busy && toPrice.length > 0 && (
        <PriceEntry
          companies={toPrice.map((c) => ({ ticker: c.symbol, name: c.name, units: c.units, adr: c.adr }))}
          cost={`Uses ${toPrice.length} ${toPrice.length === 1 ? 'analysis' : 'analyses'}.`}
          startLabel={toPrice.length === 1 ? 'Yes, start the analysis' : 'Yes, start the analyses'}
          onStart={runAnalysis}
          onCancel={() => setToPrice([])}
          typed={typed}
          onTyped={setTyped}
        />
      )}

      <MetricsGlossary open={glossaryOpen} onClose={() => setGlossaryOpen(false)} />

      {/* Loading State */}
      {loading && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="max-w-lg mx-auto text-center py-20"
        >
          <div className="relative w-16 h-16 mx-auto mb-6">
            <div className="absolute inset-0 rounded-full border-2 border-[var(--color-accent)]/20" />
            <div className="absolute inset-0 rounded-full border-2 border-[var(--color-accent)] border-t-transparent animate-spin" />
            <BarChart3 className="absolute inset-0 m-auto w-6 h-6 text-[var(--color-accent)]" />
          </div>
          <p className="text-lg font-medium mb-1">{loadingStep}</p>
        </motion.div>
      )}

      {/* Pre-flight resolution panel — ALL findings at once, one press to
          resolve & run (batch validation directive) */}
      {findings.length > 0 && (
        <div className="max-w-3xl mx-auto mb-6 bg-[var(--color-surface-2)] border border-amber-500/20 rounded-xl p-4">
          <p className="text-sm font-bold mb-3 flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-amber-400" />
            {findings.length} symbol{findings.length > 1 ? 's need' : ' needs'} your attention — no credits were used
          </p>
          <div className="space-y-2 mb-4">
            {findings.map((f) => (
              <div key={f.symbol} className="flex flex-wrap items-center gap-2 px-3 py-2.5 bg-[var(--color-surface-1)] rounded-lg text-xs">
                <span className="font-mono font-bold text-sm">{f.symbol}</span>
                <span className="text-[var(--color-text-secondary)] flex-1 min-w-[180px]">
                  {f.status === 'ALIAS' && <>{f.note} (<span className="font-mono font-bold">{f.suggested}</span>)</>}
                  {f.status !== 'ALIAS' && f.note}
                </span>
                <div className="flex gap-1.5">
                  {f.status === 'ALIAS' && (
                    <button
                      onClick={() => applyFinding(f.symbol, 'replace')}
                      className="px-2.5 py-1 rounded-md font-bold bg-[var(--color-accent)]/15 text-[var(--color-accent)] hover:bg-[var(--color-accent)]/25 transition-all"
                    >
                      Use {f.suggested}
                    </button>
                  )}
                  {f.status === 'UNREACHABLE' && (
                    <button
                      onClick={() => handleAnalyze()}
                      className="px-2.5 py-1 rounded-md font-bold bg-[var(--color-accent)]/15 text-[var(--color-accent)] hover:bg-[var(--color-accent)]/25 transition-all"
                    >
                      Check again
                    </button>
                  )}
                  <button
                    onClick={() => applyFinding(f.symbol, 'remove')}
                    className="px-2.5 py-1 rounded-md font-bold bg-red-500/15 text-red-400 hover:bg-red-500/25 transition-all"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <button
              onClick={() => setFindings([])}
              className="text-xs text-[var(--color-text-muted)] hover:text-white transition-colors"
            >
              Cancel — edit the input instead
            </button>
            <button
              onClick={applyResolutionsAndAnalyze}
              className="px-5 py-2.5 bg-[var(--color-accent)] text-[var(--color-surface-0)] rounded-lg text-sm font-bold hover:brightness-110 transition-all"
            >
              Apply and continue
            </button>
          </div>
        </div>
      )}

      {/* Out of analyses: nothing ran, and here is how to continue */}
      {shortBy && (
        <div role="alert" className="max-w-3xl mx-auto mb-6 bg-[var(--color-surface-2)] border border-[var(--color-accent)]/40 rounded-xl p-5">
          <p className="font-bold mb-1">
            This request needs {shortBy.needed} {shortBy.needed === 1 ? 'analysis' : 'analyses'}, and you have {shortBy.have} available.
          </p>
          <p className="text-sm text-[var(--color-text-secondary)] mb-4">
            Nothing was run or charged.{' '}
            {userProfile?.active_plan && userProfile.allowance_resets_at && !userProfile.plan_cancel_at_period_end &&
              `Your monthly allowance resets on ${new Date(userProfile.allowance_resets_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}.`}
          </p>
          <div className="flex flex-wrap gap-3">
            {userProfile?.active_plan !== 'pro' && (
              <button onClick={onSeePlans} className="min-h-11 px-5 py-2.5 bg-[var(--color-accent)] text-[var(--color-surface-0)] rounded-lg text-sm font-bold hover:brightness-110">
                {userProfile?.active_plan ? 'Upgrade to Pro' : 'See the plans'}
              </button>
            )}
            <button
              onClick={() => {
                sessionStorage.setItem('credits_before', String(userProfile?.credits_remaining ?? 0));
                startCheckout('pack').catch((e) => setErrors([(e as Error).message]));
              }}
              className="min-h-11 px-5 py-2.5 border border-[var(--color-border-light)] rounded-lg text-sm font-bold hover:bg-white/5"
            >
              Buy a pack: {PACK_ANALYSES} for {dollars(PRICES.pack.cents)}
            </button>
          </div>
        </div>
      )}

      {/* Errors */}
      {errors.length > 0 && (
        <div className="max-w-3xl mx-auto mb-6">
          {errors.map((err, i) => (
            <div
              key={i}
              className="flex items-center gap-2 px-4 py-3 mb-2 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              {err}
              <button onClick={() => setErrors((e) => e.filter((_, j) => j !== i))} className="ml-auto">
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {failedTickers.length > 0 && !busy && toPrice.length === 0 && (
        <div className="max-w-3xl mx-auto mb-6">
          <button onClick={() => { setInput(failedTickers.join(' ')); handleAnalyze(failedTickers); }}
            className="min-h-11 px-4 py-2 border border-[var(--color-border-light)] rounded-lg text-sm font-bold hover:bg-white/5">
            Try {failedTickers.join(', ')} again
          </button>
        </div>
      )}

      {/* Notices (non-blocking) */}
      {notices.length > 0 && !loading && (
        <div className="max-w-3xl mx-auto mb-6">
          {notices.map((n, i) => (
            <div
              key={i}
              className="flex items-center gap-2 px-4 py-3 mb-2 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300 text-sm"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              {n}
              <button onClick={() => setNotices((p) => p.filter((_, j) => j !== i))} className="ml-auto">
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Report Actions */}
      {!loading && snapshots.length > 0 && (
        <ReportActions
          snapshots={snapshots}
          methodology={methodology}
          recommendations={recommendations}
          comparativeAnalysis={comparativeAnalysis}
          plainSummary={plainSummary}
          compare={compareOn}
        />
      )}

      <div>
        {/* Framework banner — the lens used is stated ON the report itself,
            so the screen and Print both carry it */}
        {!loading && snapshots.length > 0 && (
          <p className="text-center text-sm text-[var(--color-text-secondary)] mb-4">
            Analyzed with: <span className="font-bold text-[var(--color-accent)]">{frameworkLabel(methodology)}</span>
            <span className="text-xs text-[var(--color-text-muted)]"> — {FRAMEWORK_EXPLAINERS[methodology]}</span>
          </p>
        )}
        {view.note && <p role="status" className="text-center text-sm text-[var(--color-text-secondary)] mb-4">{view.note}</p>}
        {/* The Bottom Line — in Plain English (leads the results; self-hides when empty) */}
        {!loading && <BottomLine summary={view.summary} />}

        {/* Executive Summary */}
        {!loading && snapshots.length > 0 && (
          <ExecutiveSummary
            snapshots={view.snapshots}
            recommendations={view.recommendations}
            methodology={methodology}
            comparativeAnalysis={view.analysis}
            compare={compareOn}
          />
        )}

        {/* Comparison Table (Pro, or credits bought before Dec 23, 2026) */}
        {snapshots.length >= 2 && !loading && !compareOn && (
          <div className="mb-8 px-5 py-4 bg-[var(--color-surface-2)] border border-[var(--color-border-light)] rounded-xl flex flex-wrap items-center justify-between gap-3 no-print">
            <p className="text-sm">See these companies side by side, with an AI comparison, on the Pro plan.</p>
            <button onClick={onSeePlans} className="min-h-11 px-4 py-2 border border-[var(--color-border-light)] rounded-lg text-sm font-bold hover:bg-white/5">See Pro</button>
          </div>
        )}
        {snapshots.length >= 2 && !loading && compareOn && (
          <ComparisonTable
            snapshots={view.snapshots}
            comparativeAnalysis={view.analysis}
            recommendations={view.recommendations}
            methodology={methodology}
          />
        )}

        {/* Stock Cards */}
        {!loading && snapshots.length > 0 && (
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
                  watched={watched?.has(snap.ticker)}
                  onWatchToggle={watched != null ? () => toggleWatch(snap.ticker) : undefined}
                />
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
