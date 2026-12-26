/** Round numbers covering low to high, for a price axis. */
export function ticks(low: number, high: number, want = 5): number[] {
  const raw = Math.max(high - low, high * 0.01, 0.01) / (want - 1);
  const size = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * size).find((s) => s >= raw)!;
  const first = Math.floor(low / step), last = Math.max(Math.ceil(high / step), first + 1);
  return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toFixed(6)));
}

export type Point = [string, number];
export const RANGES = [
  { id: '1M', label: '1 month', months: 1 }, { id: '6M', label: '6 months', months: 6 }, { id: 'YTD', label: 'Year to date', months: 0 },
  { id: '1Y', label: '1 year', months: 12 }, { id: '5Y', label: '5 years', months: 60 },
] as const;
export type RangeId = (typeof RANGES)[number]['id'];

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** The points of a range, starting from the close it is measured from. */
export function inRange(points: Point[], id: RangeId): Point[] {
  if (!points.length) return [];
  const [y, m, d] = points[points.length - 1][0].split('-').map(Number);
  const back = RANGES.find((r) => r.id === id)!.months;
  const t = y * 12 + (m - 1) - back, ty = Math.floor(t / 12), tm = (t % 12) + 1;
  const start = id === 'YTD' ? iso(y - 1, 12, 31) : iso(ty, tm, Math.min(d, new Date(ty, tm, 0).getDate()));
  let from = points.findIndex((p) => p[0] > start);
  if (from > 0) from -= 1;
  return from < 0 ? points.slice(-1) : points.slice(from);
}

/** The last close of each month (or each day, for one month): the chart as a table. */
export function tableRows(points: Point[], id: RangeId): Point[] {
  if (id === '1M') return [...points].reverse();
  return points.filter((p, i) => i === points.length - 1 || p[0].slice(0, 7) !== points[i + 1][0].slice(0, 7)).reverse();
}
