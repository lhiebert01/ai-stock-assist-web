import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, ClipboardPaste, Copy, Download, ExternalLink } from 'lucide-react';
import { PRICE_HELP, lookupUrl, parsePaste, parsePrice, pricePrompt } from '../lib/price';
import { formatDate, formatPrice, humanMoney } from '../lib/formatters';
import { lastPrices, type LastPrices } from '../services/runs';
import { getCloses, type Closes } from '../services/stockApi';
import { longDate, usePriceFeed } from '../lib/priceFeed';

export interface PricedCompany {
  ticker: string;
  name?: string | null;
  /** U.S.-listed shares outstanding, from the latest filing. */
  units?: number | null;
  /** The U.S.-listed share stands for a different number of ordinary shares. */
  adr?: boolean;
}

interface PriceEntryProps {
  companies: PricedCompany[];
  /** What starting costs, in words. */
  cost: string;
  startLabel: string;
  /** `dates`: for a remembered price used as it was, the day it was first typed. */
  onStart: (prices: Record<string, number>, dates: Record<string, string>, closes: Record<string, string>) => void;
  onCancel: () => void;
  /** What is in the boxes. Kept by the page, so a failed run never empties them.
   *  "VZ@close" holds the day when VZ's box was filled with a closing price. */
  typed: Record<string, string>;
  onTyped: (t: Record<string, string>) => void;
}

/** Step 1: the user types a price for every company. Step 2: they confirm what
 * they typed. Nothing runs, and nothing is charged, before the second step. */
export default function PriceEntry({ companies, cost, startLabel, onStart, onCancel, typed: text, onTyped }: PriceEntryProps) {
  const [last, setLast] = useState<LastPrices>({});
  const [paste, setPaste] = useState('');
  const [pasteResult, setPasteResult] = useState<string | null>(null);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const [checked, setChecked] = useState(false); // show what is missing only after a first try
  const [prices, setPrices] = useState<Record<string, number> | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const one = companies.length === 1;

  const tickers = companies.map((c) => c.ticker);
  const all = tickers.join(' ');

  useEffect(() => { heading.current?.focus(); }, [prices]);
  useEffect(() => {
    let live = true;
    lastPrices(all.split(' ')).then((r) => { if (live) setLast(r); }).catch(() => {});
    return () => { live = false; };
  }, [all]);

  // The last close, offered beside each box while the price feed is on.
  const feed = usePriceFeed();
  const on = feed?.enabled === true;
  const [offers, setOffers] = useState<Closes | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    setOffers(null);
    getCloses(all.split(' ')).then((r) => { if (live) setOffers(r); })
      .catch(() => { if (live) setOffers({ closes: {}, notes: Object.fromEntries(all.split(' ').map((t) => [t, `We could not get a closing price for ${t} just now. Please type the price.`])) }); });
    return () => { live = false; };
  }, [all, on]);
  const closeOf = (t: string) => { const c = offers?.closes[t]; return c ? { [t]: c.close.toFixed(Math.abs(c.close * 100 - Math.round(c.close * 100)) < 1e-6 ? 2 : 4), [`${t}@close`]: c.date } : {}; };
  const chosen = (t: string) => (on && text[`${t}@close`]) || null;
  const closable = tickers.filter((t) => offers?.closes[t] && !chosen(t));

  const set = (t: string, v: string) => onTyped({ ...text, [t]: v, ...(text[`${t}@close`] ? { [`${t}@close`]: '' } : {}) });
  const sameAsLast = (t: string) => !chosen(t) && last[t] != null && parsePrice(text[t] ?? '') === last[t].price;
  const offered = tickers.filter((t) => last[t] && !sameAsLast(t));

  const readPaste = (value: string) => {
    const got = parsePaste(value, tickers);
    const found = tickers.filter((t) => got[t]), missing = tickers.filter((t) => !got[t]);
    if (found.length) onTyped({ ...text, ...got, ...Object.fromEntries(found.filter((t) => text[`${t}@close`]).map((t) => [`${t}@close`, ''])) });
    setPasteResult(!value.trim() ? null : !found.length
      ? `No price found for ${tickers.join(', ')}. Each line needs a ticker and a price, such as ${tickers[0]} 51.34.`
      : `Prices read for ${found.join(', ')}.${missing.length ? ` None found for ${missing.join(', ')}.` : ''} You will check them on the next screen.`);
  };

  const prompt = pricePrompt(tickers);
  const copy = () => navigator.clipboard.writeText(prompt).then(() => setCopied('yes'), () => setCopied('no'));

  const review = (e: FormEvent) => {
    e.preventDefault();
    const parsed = companies.map((c) => [c.ticker, parsePrice(text[c.ticker] ?? '')] as const);
    setChecked(true);
    const bad = parsed.find(([, p]) => p == null);
    if (bad) document.getElementById(`${id}-${bad[0]}`)?.focus();
    else setPrices(Object.fromEntries(parsed) as Record<string, number>);
  };

  const box = 'max-w-3xl mx-auto mb-8 bg-[var(--color-surface-2)] border border-[var(--color-accent)]/40 rounded-xl p-5';
  const cell = 'py-3 pr-3 align-top';

  if (prices) {
    return (
      <section className={box} aria-labelledby={`${id}-h`}>
        <h2 id={`${id}-h`} ref={heading} tabIndex={-1} className="font-bold mb-1 outline-none">
          {one ? 'Is this price right?' : 'Are these prices right?'}
        </h2>
        <p className="text-sm text-[var(--color-text-secondary)] mb-3">
          {one ? 'This is the price' : 'These are the prices'} the analysis will use. If a company value looks far too high or too low, check the price.
        </p>
        <table className="w-full text-sm mb-4">
          <thead>
            <tr className="text-left text-xs text-[var(--color-text-secondary)] border-b border-[var(--color-border)]">
              <th className="py-2 pr-3 font-medium">Company</th>
              <th className="py-2 pr-3 font-medium text-right">{on ? 'Share price' : 'Your share price'}</th>
              <th className="py-2 font-medium text-right">Company value at that price</th>
            </tr>
          </thead>
          <tbody>
            {companies.map((c) => (
              <tr key={c.ticker} className="border-b border-[var(--color-border)]/50 last:border-0">
                <td className={cell}><span className="font-bold font-mono">{c.ticker}</span>{c.name && <span className="block text-xs text-[var(--color-text-secondary)]">{c.name}</span>}</td>
                <td className={`${cell} text-right font-mono font-bold`}>
                  {formatPrice(prices[c.ticker])}
                  {on && !sameAsLast(c.ticker) && <span className="block text-xs font-sans font-normal text-[var(--color-text-secondary)]">{chosen(c.ticker) ? `closing price on ${longDate(chosen(c.ticker)!)}` : 'typed by you'}</span>}
                  {sameAsLast(c.ticker) && <span className="block text-xs font-sans font-normal text-[var(--color-text-secondary)]">the price you used on {formatDate(last[c.ticker].date)}</span>}
                </td>
                <td className="py-3 align-top text-right font-mono">{c.units ? humanMoney(prices[c.ticker] * c.units) : 'Shown in the analysis'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {tickers.some(chosen) && <p className="mb-4 text-xs text-[var(--color-text-secondary)]">{feed!.credit}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={() => onStart(prices, Object.fromEntries(tickers.filter(sameAsLast).map((t) => [t, last[t].date])), Object.fromEntries(tickers.filter(chosen).map((t) => [t, chosen(t)!])))} className="min-h-11 px-5 py-2.5 bg-[var(--color-accent)] text-[var(--color-surface-0)] rounded-lg text-sm font-bold hover:brightness-110 flex items-center gap-2">
            <Check className="w-4 h-4" /> {startLabel}
          </button>
          <button onClick={() => setPrices(null)} className="min-h-11 px-4 py-2 border border-[var(--color-border-light)] rounded-lg text-sm font-bold hover:bg-white/5 flex items-center gap-2">
            <ArrowLeft className="w-4 h-4" /> Change {one ? 'the price' : 'a price'}
          </button>
          <span className="text-xs text-[var(--color-text-secondary)]">{cost}</span>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={review} noValidate className={box} aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} ref={heading} tabIndex={-1} className="font-bold mb-3 outline-none">
        {one ? `What is the ${on ? '' : 'current '}share price of ${companies[0].name || companies[0].ticker}?` : `What is the ${on ? '' : 'current '}share price of each company?`}
      </h2>
      <table className="w-full text-sm mb-3">
        <thead className="sr-only"><tr><th>Company</th><th>Share price in U.S. dollars</th></tr></thead>
        <tbody>
          {companies.map((c) => {
            const typed = text[c.ticker] ?? '';
            const bad = checked && parsePrice(typed) == null;
            return (
              <tr key={c.ticker} className="border-b border-[var(--color-border)]/50 last:border-0">
                <td className={cell}>
                  <label htmlFor={`${id}-${c.ticker}`}>
                    <span className="font-bold font-mono">{c.ticker}</span>
                    {c.name && <span className="block text-xs text-[var(--color-text-secondary)]">{c.name}</span>}
                  </label>
                  <a href={lookupUrl(c.ticker)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 min-h-8 text-xs text-[var(--color-accent)] underline">
                    Look up price <ExternalLink className="w-3 h-3" /><span className="sr-only"> of {c.ticker}, opens in a new tab</span>
                  </a>
                </td>
                <td className="py-3 w-44 sm:w-64">
                  <div className="flex items-center gap-2">
                    <span aria-hidden="true" className="text-[var(--color-text-secondary)]">$</span>
                    <input
                      id={`${id}-${c.ticker}`}
                      type="text" inputMode="decimal" autoComplete="off" required
                      value={typed}
                      onChange={(e) => set(c.ticker, e.target.value)}
                      aria-invalid={bad}
                      aria-describedby={`${id}-help${bad ? ` ${id}-${c.ticker}-err` : ''}`}
                      className={`w-full min-h-11 px-3 py-2 bg-[var(--color-surface-1)] border rounded-lg font-mono text-base text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-[var(--color-accent)]/40 ${bad ? 'border-red-400' : 'border-[var(--color-border-light)]'}`}
                    />
                  </div>
                  {bad && <p id={`${id}-${c.ticker}-err`} className="mt-1 text-xs text-red-300">{typed.trim() ? 'Enter one number above zero, such as 123.45.' : 'A price is needed.'}</p>}
                  {on && (chosen(c.ticker)
                    ? <p className="mt-1 text-xs text-[var(--color-text-secondary)]">Closing price on {longDate(chosen(c.ticker)!)}</p>
                    : offers?.closes[c.ticker]
                      ? <button type="button" onClick={() => onTyped({ ...text, ...closeOf(c.ticker) })} className="mt-1 min-h-8 text-left text-xs text-[var(--color-accent)] underline">
                          Close on {longDate(offers.closes[c.ticker].date)}: {formatPrice(offers.closes[c.ticker].close)}
                        </button>
                      : <p className="mt-1 text-xs text-[var(--color-text-secondary)]">{offers ? offers.notes[c.ticker] : 'Looking up the last closing price...'}</p>)}
                  {last[c.ticker] && !sameAsLast(c.ticker) && (
                    <button type="button" onClick={() => set(c.ticker, String(last[c.ticker].price))} className="mt-1 min-h-8 text-left text-xs text-[var(--color-accent)] underline">
                      Use your last price: {formatPrice(last[c.ticker].price)} ({formatDate(last[c.ticker].date)})
                    </button>
                  )}
                  {c.adr && <p className="mt-1 text-xs text-[var(--color-text-secondary)]">Use the price of the U.S.-listed share, not the price in its home market.</p>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p id={`${id}-help`} className="text-sm text-[var(--color-text-secondary)] mb-4">{on ? 'Use the closing price, or type one from your broker or any finance site.' : PRICE_HELP} Prices are in U.S. dollars.</p>

      {on && offers && Object.keys(offers.closes).length > 0 && <p className="text-xs text-[var(--color-text-secondary)] mb-4">{feed!.credit}</p>}
      {on && closable.length > 1 && (
        <button type="button" onClick={() => onTyped(Object.assign({ ...text }, ...closable.map(closeOf)))}
          className="mb-4 mr-2 min-h-11 px-4 py-2 border border-[var(--color-border-light)] rounded-lg text-sm font-bold hover:bg-white/5">
          Use the closing price for {closable.length} companies
        </button>
      )}
      {offered.length > 1 && (
        <button type="button" onClick={() => onTyped({ ...text, ...Object.fromEntries(offered.map((t) => [t, String(last[t].price)])) })}
          className="mb-4 min-h-11 px-4 py-2 border border-[var(--color-border-light)] rounded-lg text-sm font-bold hover:bg-white/5">
          Use my last price for {offered.length} companies
        </button>
      )}

      <div className="mb-5 p-4 bg-[var(--color-surface-1)] border border-[var(--color-border)] rounded-lg">
        <label htmlFor={`${id}-paste`} className="flex items-center gap-2 text-sm font-bold mb-1"><ClipboardPaste className="w-4 h-4" /> Or paste {one ? 'it' : 'them all'}</label>
        <p id={`${id}-paste-help`} className="text-xs text-[var(--color-text-secondary)] mb-2">
          Tickers and prices, two spreadsheet columns, or a table copied from an AI assistant or finance site. Example: VZ 51.34, T 24.44
        </p>
        <textarea id={`${id}-paste`} rows={3} value={paste} aria-describedby={`${id}-paste-help`} spellCheck={false}
          onChange={(e) => { setPaste(e.target.value); readPaste(e.target.value); }}
          className="w-full px-3 py-2 bg-[var(--color-surface-2)] border border-[var(--color-border-light)] rounded-lg font-mono text-base text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-[var(--color-accent)]/40" />
        <p role="status" className="text-xs text-[var(--color-text-primary)] min-h-4">{pasteResult}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={copy} className="min-h-11 px-3 py-2 border border-[var(--color-border-light)] rounded-lg text-xs font-bold hover:bg-white/5 flex items-center gap-1.5">
            <Copy className="w-3.5 h-3.5" /> {copied === 'yes' ? 'Prompt copied' : 'Copy a prompt for an AI assistant'}
          </button>
          <a href="/share-prices-template.xlsx" download className="min-h-11 px-3 py-2 border border-[var(--color-border-light)] rounded-lg text-xs font-bold hover:bg-white/5 flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> Spreadsheet template
          </a>
        </div>
        {copied === 'yes' && <p className="mt-2 text-xs text-[var(--color-text-secondary)]">Paste it into your AI assistant, then paste its table here. Check the prices: assistants can be out of date.</p>}
        {copied === 'no' && <p className="mt-2 text-xs text-[var(--color-text-primary)]">Your browser did not allow copying. Here is the text: {prompt}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="min-h-11 px-5 py-2.5 bg-[var(--color-accent)] text-[var(--color-surface-0)] rounded-lg text-sm font-bold hover:brightness-110">
          Review {one ? 'the price' : 'the prices'}
        </button>
        <button type="button" onClick={onCancel} className="min-h-11 px-4 py-2 border border-[var(--color-border-light)] rounded-lg text-sm font-bold hover:bg-white/5">Cancel</button>
      </div>
    </form>
  );
}
