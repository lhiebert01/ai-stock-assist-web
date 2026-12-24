import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import { PRICE_HELP, parsePrice } from '../lib/price';
import { formatPrice, humanMoney } from '../lib/formatters';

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
  onStart: (prices: Record<string, number>) => void;
  onCancel: () => void;
}

/** Step 1: the user types a price for every company. Step 2: they confirm what
 * they typed. Nothing runs, and nothing is charged, before the second step. */
export default function PriceEntry({ companies, cost, startLabel, onStart, onCancel }: PriceEntryProps) {
  const [text, setText] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false); // show what is missing only after a first try
  const [prices, setPrices] = useState<Record<string, number> | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const one = companies.length === 1;

  useEffect(() => { heading.current?.focus(); }, [prices]);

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
          You typed {one ? 'this price' : 'these prices'}. If a company value looks far too high or too low, check the price.
        </p>
        <table className="w-full text-sm mb-4">
          <thead>
            <tr className="text-left text-xs text-[var(--color-text-secondary)] border-b border-[var(--color-border)]">
              <th className="py-2 pr-3 font-medium">Company</th>
              <th className="py-2 pr-3 font-medium text-right">Your share price</th>
              <th className="py-2 font-medium text-right">Company value at that price</th>
            </tr>
          </thead>
          <tbody>
            {companies.map((c) => (
              <tr key={c.ticker} className="border-b border-[var(--color-border)]/50 last:border-0">
                <td className={cell}><span className="font-bold font-mono">{c.ticker}</span>{c.name && <span className="block text-xs text-[var(--color-text-secondary)]">{c.name}</span>}</td>
                <td className={`${cell} text-right font-mono font-bold`}>{formatPrice(prices[c.ticker])}</td>
                <td className="py-3 align-top text-right font-mono">{c.units ? humanMoney(prices[c.ticker] * c.units) : 'Shown in the analysis'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={() => onStart(prices)} className="min-h-11 px-5 py-2.5 bg-[var(--color-accent)] text-[var(--color-surface-0)] rounded-lg text-sm font-bold hover:brightness-110 flex items-center gap-2">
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
        {one ? `What is the current share price of ${companies[0].name || companies[0].ticker}?` : 'What is the current share price of each company?'}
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
                </td>
                <td className="py-3 w-44 sm:w-64">
                  <div className="flex items-center gap-2">
                    <span aria-hidden="true" className="text-[var(--color-text-secondary)]">$</span>
                    <input
                      id={`${id}-${c.ticker}`}
                      type="text" inputMode="decimal" autoComplete="off" required
                      value={typed}
                      onChange={(e) => setText((t) => ({ ...t, [c.ticker]: e.target.value }))}
                      aria-invalid={bad}
                      aria-describedby={`${id}-help${bad ? ` ${id}-${c.ticker}-err` : ''}`}
                      className={`w-full min-h-11 px-3 py-2 bg-[var(--color-surface-1)] border rounded-lg font-mono text-base text-[var(--color-text-primary)] outline-none focus:ring-2 focus:ring-[var(--color-accent)]/40 ${bad ? 'border-red-400' : 'border-[var(--color-border-light)]'}`}
                    />
                  </div>
                  {bad && <p id={`${id}-${c.ticker}-err`} className="mt-1 text-xs text-red-300">{typed.trim() ? 'Enter one number above zero, such as 123.45.' : 'A price is needed.'}</p>}
                  {c.adr && <p className="mt-1 text-xs text-[var(--color-text-secondary)]">Use the price of the U.S.-listed share, not the price in its home market.</p>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p id={`${id}-help`} className="text-sm text-[var(--color-text-secondary)] mb-4">{PRICE_HELP} Prices are in U.S. dollars.</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="min-h-11 px-5 py-2.5 bg-[var(--color-accent)] text-[var(--color-surface-0)] rounded-lg text-sm font-bold hover:brightness-110">
          Review {one ? 'the price' : 'the prices'}
        </button>
        <button type="button" onClick={onCancel} className="min-h-11 px-4 py-2 border border-[var(--color-border-light)] rounded-lg text-sm font-bold hover:bg-white/5">Cancel</button>
      </div>
    </form>
  );
}
