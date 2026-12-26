import { Clock, LineChart } from 'lucide-react';
import type { StockSnapshot } from '../types/stock';
import { longDate, percent, usePriceFeed, type PriceChange } from '../lib/priceFeed';
import { formatPrice } from '../lib/formatters';
import PriceChart from './PriceChart';

const PANEL = 'bg-[var(--color-surface-1)] rounded-xl p-4 border border-[var(--color-border)]/50';
const NA = 'Not available';

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="px-3 py-2.5 bg-[var(--color-surface-2)] rounded-lg border border-[var(--color-border)]/50">
      <p className="text-xs text-[var(--color-text-secondary)]">{label}</p>
      <p className={value === NA ? 'text-xs' : 'font-bold font-mono'}>{value}</p>
      {note && <p className="text-[11px] leading-snug text-[var(--color-text-secondary)]">{note}</p>}
    </div>
  );
}

const reason = (note?: string) => note?.replace(/^Not available: /, '').replace(/^./, (c) => c.toUpperCase());
function Change({ c, label }: { c: PriceChange; label: string }) {
  if (c.pct == null) return <Tile label={label} value={NA} note={reason(c.note)} />;
  return <Tile label={label} value={percent(c.pct)} note={c.total != null ? `${percent(c.total)} in all, from the close on ${longDate(c.from!)}` : `from the close on ${longDate(c.from!)}`} />;
}

/** The chart, the change boxes, the 52-week range and the timing panel. Every word
 * and figure but the chart is in the report itself, as the server wrote it. */
export default function PriceHistory({ snapshot: s }: { snapshot: StockSnapshot }) {
  const settings = usePriceFeed();
  const p = s.price_feed;
  const credit = settings && <p className="text-xs text-[var(--color-text-secondary)]">{settings.credit}</p>;
  if (!settings || (!p && !s.price_close_on)) return null;
  if (!p?.available) return <div className="space-y-1">{p?.note && <p className="text-sm text-[var(--color-text-secondary)]">{p.note}</p>}{s.price_close_on && credit}</div>;
  const r = p.range52!, t = p.timing;
  return (
    <div className="space-y-4">
      <section className={PANEL} aria-label={`${s.ticker} price history`}>
        <h4 className="text-sm font-bold flex items-center gap-2 mb-3"><LineChart className="w-4 h-4 text-[var(--color-accent)]" /> Price history to {longDate(p.as_of!)}</h4>
        <PriceChart ticker={s.ticker} through={p.as_of!} />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-3">
          {p.changes!.map((c) => <Change key={c.id} c={c} label={c.label} />)}
          <Tile label="52-week high (closing price)" value={r.high != null ? formatPrice(r.high) : NA} note={r.high != null ? `on ${longDate(r.high_on!)}` : reason(r.note)} />
          <Tile label="52-week low (closing price)" value={r.low != null ? formatPrice(r.low) : NA} note={r.low != null ? `on ${longDate(r.low_on!)}` : reason(r.note)} />
          {p.growth!.map((g) => <Change key={g.id} c={g} label={`${g.label}, per year`} />)}
        </div>
        <p className="mt-3 text-xs text-[var(--color-text-secondary)]">All to the close on {longDate(p.as_of!)}. {p.basis}</p>
        <div className="mt-1">{credit}</div>
      </section>
      {t && (
        <section className={PANEL} aria-label={`${s.ticker} timing signals`}>
          <h4 className="text-sm font-bold flex flex-wrap items-center gap-2 mb-1">
            <Clock className="w-4 h-4 text-[var(--color-accent)]" /> {t.title}
            <span className="px-1.5 py-0.5 rounded border border-[var(--color-accent)]/60 text-[10px] text-[var(--color-text-primary)]">BETA</span>
          </h4>
          <p className="text-xs text-[var(--color-text-secondary)] mb-2">{t.lead}</p>
          <ul>
            {t.signals.map((g) => (
              <li key={g.id} className="py-2.5 border-t border-[var(--color-border)]/60">
                <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                  <span className="font-medium">{g.name}</span>
                  <span className="font-bold">{g.result}</span>
                </p>
                <p className="text-sm text-[var(--color-text-secondary)]">{g.text}</p>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-[var(--color-text-secondary)]">{t.closing}</p>
          <div className="mt-1">{credit}</div>
        </section>
      )}
    </div>
  );
}
