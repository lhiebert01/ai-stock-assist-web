/** The share price a user types (WO-ASA-EDGAR-001). It is never pre-filled and
 * never guessed at: anything that is not plainly one positive number is refused. */
export const PRICE_HELP = 'Enter the latest share price from your broker or any finance site.';

export const CREDIT_LINE =
  'Financial statement data: company filings with the U.S. Securities and Exchange Commission.';

/** "$1,234.56" -> 1234.56. Null for zero, negatives, words, and "12,50". */
export function parsePrice(text: string): number | null {
  const t = text.trim().replace(/^\$\s*/, '');
  if (!/^(\d+|\d{1,3}(,\d{3})+)?(\.\d+)?$/.test(t) || !/\d/.test(t)) return null;
  const n = Number(t.replace(/,/g, ''));
  return n > 0 && n < 1e8 ? n : null; // same bounds as the server
}

/** Today on the user's own calendar, as YYYY-MM-DD. */
export function localDate(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
