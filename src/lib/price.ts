/** The share price a user types (WO-ASA-EDGAR-001). Nothing is fetched and nothing
 * is guessed at: anything that is not plainly one positive number is refused, and
 * every price, typed, pasted or remembered, is confirmed before it is used. */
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

// One whole amount: not part of a word ("5G", "$216B"), a percentage, a signed
// change, a date, a time, or a number with a decimal comma ("51,34").
const AMOUNT = String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)(?![\w%/:]|[.,]\d|-\d|\s?%|\s?(?:billion|million|trillion)\b)`;
// (No look-behind in these patterns: iPhones before iOS 16.4 cannot read it.)
const DOLLARS = new RegExp(String.raw`(^|[^\w+\-−])\$\s?` + AMOUNT, 'i');
const PLAIN = new RegExp(String.raw`(^|[^\w.,%+\-−$€£¥/:])` + AMOUNT, 'i');
const TICKER = /(^|[\s|,;:("'*[])([A-Za-z][A-Za-z0-9]*(?:[.\-/][A-Za-z]+)?)(?=$|[\s|,;:)"'*\]])/g;

/**
 * Read prices out of pasted text: "VZ 51.34, T 24.44", two spreadsheet columns, or
 * a table copied from an AI assistant or finance site. For each of `tickers`: the
 * first dollar amount after it on its line, else the first plain number. Everything
 * else is ignored. Returns the amounts as text, for the price boxes.
 */
export function parsePaste(text: string, tickers: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  const norm = (t: string) => t.toUpperCase().replace(/[./]/g, '-');
  const wanted = new Map(tickers.map((t) => [norm(t), t]));
  for (const line of text.split(/\r?\n/)) {
    // A ticker stands alone, in capitals, or starts a line or a pair in any case:
    // the T in "AT&T" and the word "a" in a sentence are not tickers.
    const found = [...line.matchAll(TICKER)]
      .map((m) => ({ word: m[2], from: m.index! + m[1].length }))
      .filter((m) => wanted.has(norm(m.word)) && (m.word === m.word.toUpperCase() || /(^|[,;|\t])\s*$/.test(line.slice(0, m.from))));
    found.forEach((m, i) => {
      const ticker = wanted.get(norm(m.word))!;
      if (ticker in out) return;
      const rest = line.slice(m.from + m.word.length, found[i + 1]?.from);
      const hit = DOLLARS.exec(rest) ?? PLAIN.exec(rest) ?? (found.length === 1 ? DOLLARS.exec(line) : null);
      if (hit && parsePrice(hit[2]) != null) out[ticker] = hit[2].replace(/,/g, '');
    });
  }
  return out;
}

/** What to ask an AI assistant for. The user runs it; the app never does. */
export const pricePrompt = (tickers: string[]) =>
  `Give me a table of the latest closing share price in U.S. dollars for these tickers: ${tickers.join(', ')}. Columns: Ticker, Company, Share Price (USD).`;

/** A public quote page, opened in a new tab. The app reads nothing from it. */
export const lookupUrl = (ticker: string) =>
  `https://www.nasdaq.com/market-activity/stocks/${encodeURIComponent(ticker.toLowerCase().replace('-', '.'))}`;

export const ESTIMATE_LABEL = 'Conservative value estimate (Graham formula)';
export const ESTIMATE_NOTE =
  "Benjamin Graham's formula values a company from its earnings and its net assets. A price below the estimate passes " +
  'his test for a cautious buyer. It ignores growth, so it runs low for fast-growing companies. Not a forecast.';

/** The price against the estimate, never the other way round. */
export function priceAgainstEstimate(price: number, estimate: number, close = false): string {
  const whose = close ? 'The closing' : 'Your';
  const gap = ((price - estimate) / estimate) * 100;
  const p = `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return Math.abs(gap) < 0.5
    ? `${whose} price of ${p} is about the same as this estimate.`
    : `${whose} price of ${p} is ${Math.abs(gap).toFixed(0)}% ${gap < 0 ? 'below' : 'above'} this estimate.`;
}
