import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { RANGES, inRange, tableRows, ticks, type Point, type RangeId } from '../lib/chartScale';
import { longDate } from '../lib/priceFeed';
import { formatPrice } from '../lib/formatters';
import { getPriceHistory } from '../services/stockApi';

const H = 220, TOP = 14, BOTTOM = 26;
const month = (d: string, year: boolean) =>
  new Date(`${d}T00:00`).toLocaleDateString('en-US', year ? { month: 'short', year: '2-digit' } : { month: 'short', day: 'numeric' }).replace(/ (\d\d)$/, year ? " '$1" : ' $1');

/** Daily closes up to the report's own date. One line, one axis. */
export default function PriceChart({ ticker, through }: { ticker: string; through: string }) {
  const [points, setPoints] = useState<Point[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [range, setRange] = useState<RangeId>('1Y');
  const [at, setAt] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  const load = () => {
    setFailed(false);
    getPriceHistory(ticker, through).then((p) => (p.length > 1 ? setPoints(p) : setFailed(true)), () => setFailed(true));
  };
  useEffect(load, [ticker, through]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!box.current) return;
    const seen = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    seen.observe(box.current);
    return () => seen.disconnect();
  }, []);

  const rows = points ? inRange(points, range) : [];
  const last = rows.length - 1;
  const i = Math.min(at ?? last, last);
  const draw = rows.length > 1 && width > 0;
  const marks = draw ? ticks(Math.min(...rows.map((r) => r[1])), Math.max(...rows.map((r) => r[1])), 4) : [];
  const whole = marks.every(Number.isInteger);
  const money = (v: number) => (whole ? `$${v.toLocaleString('en-US')}` : formatPrice(v));
  const left = Math.max(...marks.map((m) => money(m).length), 0) * 7 + 10, right = width - 10;
  const day = (d: string) => Date.parse(`${d}T00:00Z`);
  const x = (n: number) => left + ((right - left) * (day(rows[n][0]) - day(rows[0][0]))) / (day(rows[last][0]) - day(rows[0][0]));
  const y = (v: number) => H - BOTTOM - ((H - BOTTOM - TOP) * (v - marks[0])) / (marks[marks.length - 1] - marks[0]);
  const path = draw ? rows.map((r, n) => `${n ? 'L' : 'M'}${x(n).toFixed(1)},${y(r[1]).toFixed(1)}`).join('') : '';
  const labels = draw ? Array.from({ length: width < 480 ? 3 : 5 }, (_, k, n = width < 480 ? 3 : 5) => Math.round(((k + 0.5) * last) / n)) : [];

  const point = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let near = 0;
    for (let n = 1; n <= last; n++) if (Math.abs(x(n) - px) < Math.abs(x(near) - px)) near = n;
    setAt(near);
  };
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, PageDown: -20, PageUp: 20, Home: -last, End: last }[e.key];
    if (step == null) return;
    e.preventDefault();
    setAt(Math.max(0, Math.min(last, i + step)));
  };

  return (
    <div ref={box}>
      <div role="group" aria-label="Chart range" className="no-print flex flex-wrap gap-1.5 mb-3">
        {RANGES.map((r) => (
          <button key={r.id} type="button" aria-label={r.label} aria-pressed={range === r.id} onClick={() => { setRange(r.id); setAt(null); }}
            className={`min-h-10 min-w-12 px-2.5 rounded-lg text-xs font-bold border ${range === r.id
              ? 'bg-[var(--color-accent)]/15 border-[var(--color-accent)] text-[var(--color-text-primary)]'
              : 'border-[var(--color-border-light)] text-[var(--color-text-secondary)] hover:bg-white/5'}`}>
            {r.id}
          </button>
        ))}
      </div>
      {failed && (
        <p className="text-sm text-[var(--color-text-secondary)]">
          The price chart could not be loaded. <button type="button" onClick={load} className="min-h-10 underline text-[var(--color-accent)]">Try again</button>
        </p>
      )}
      {!points && !failed && <p className="text-sm text-[var(--color-text-secondary)]" style={{ height: H }}>Loading the price chart...</p>}
      {draw && (
        <>
          <p className="text-sm mb-1" aria-live="polite">
            <span className="font-bold font-mono">{formatPrice(rows[i][1])}</span>
            <span className="text-[var(--color-text-secondary)]"> close on {longDate(rows[i][0])}</span>
          </p>
          <svg width={width} height={H} tabIndex={0} role="img" onPointerMove={point} onPointerDown={point} onPointerLeave={() => setAt(null)}
            onKeyDown={key} onBlur={() => setAt(null)} style={{ touchAction: 'pan-y' }} className="block outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] rounded"
            aria-label={`${ticker} closing prices, ${RANGES.find((r) => r.id === range)!.label}, from ${formatPrice(rows[0][1])} on ${longDate(rows[0][0])} to ${formatPrice(rows[last][1])} on ${longDate(rows[last][0])}. Use the arrow keys to read each day.`}>
            {marks.map((m) => (
              <g key={m}>
                <line x1={left} x2={right} y1={y(m)} y2={y(m)} stroke="var(--color-border-light)" strokeOpacity={0.6} />
                <text x={left - 6} y={y(m) + 4} textAnchor="end" fontSize={11} fill="var(--color-text-secondary)">{money(m)}</text>
              </g>
            ))}
            {labels.map((n) => <text key={n} x={x(n)} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--color-text-secondary)">{month(rows[n][0], range === '5Y' || range === '1Y')}</text>)}
            <path d={`${path}L${right},${H - BOTTOM}L${left},${H - BOTTOM}Z`} fill="var(--color-accent)" fillOpacity={0.1} />
            <path d={path} fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {at != null && <line x1={x(i)} x2={x(i)} y1={TOP} y2={H - BOTTOM} stroke="var(--color-text-secondary)" />}
            <circle cx={x(i)} cy={y(rows[i][1])} r={4.5} fill="var(--color-accent)" stroke="var(--color-surface-1)" strokeWidth={2} />
          </svg>
          <details className="no-print mt-1 text-xs text-[var(--color-text-secondary)]">
            <summary className="cursor-pointer min-h-8 py-2">Show as a table</summary>
            <div className="max-h-56 overflow-y-auto">
              <table className="w-full">
                <thead><tr><th className="text-left py-1 font-medium">{range === '1M' ? 'Day' : 'Last close of each month'}</th><th className="text-right font-medium">Close</th></tr></thead>
                <tbody>{tableRows(rows, range).map(([d, c]) => <tr key={d} className="border-t border-[var(--color-border)]"><td className="py-1">{longDate(d)}</td><td className="text-right font-mono">{formatPrice(c)}</td></tr>)}</tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
