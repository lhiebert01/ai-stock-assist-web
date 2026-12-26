/**
 * METRICS DICTIONARY — the single source of truth (WO-ASA-006.1).
 *
 * Every metric name, formula, tier band, pro tip, checklist threshold, and
 * framework binding lives HERE and only here. The sidebar (MetricsGlossary),
 * the Learn-page guide (MetricsGuide), and — when they ship — compare mode
 * and card tooltips all render FROM this file. Re-typed facts drift; bound
 * facts can't. scripts/check-metrics-drift.mjs fails the build if a tier
 * literal reappears in a surface component.
 *
 * Engine-side counterpart: GQ_THRESHOLDS in ai-stock-render/api/lib/verdict.py
 * (scorer + near-miss + What-Would-Change). The framework bindings below
 * must match it; the framework check thresholds are restated here for
 * display only.
 *
 * ── 006.2 RECONCILIATION CANON (owner sign-off Jul 9 2026) ──────────
 * Conflicts between the old sidebar and the full guide resolved as follows
 * (full guide wins — it was the reviewed WO-ASA-002.7 copy):
 *  - P/FCF tiers: guide (<15 / 15–25 / >35) + framework-scores-at-<20x note
 *  - P/B tiers: guide (<1.5 / 1.5–5.0 / >10)
 *  - D/E tiers: guide (<0.5 / 0.5–1.0 / >2.0); ratio-vs-% display = 002.5
 *  - Current Ratio: guide (>2.0 / 1.5–2.0 / <1.0 risky)
 *  - Quick Ratio formula: guide — (Current Assets − Inventory) / CL
 *  - Checklist D/E: guide (<1.0 must-have; >3.0 critical flag)
 *  - Dividend yield red tier: ">8% — possible yield trap" (0% is a style,
 *    not a flag)
 *  - Payout Ratio ADDED to the sidebar (the "is the dividend safe" check)
 *
 * ── v1.4 (Dec 24 2026, rulings on the QA-FIXES-001 close-out) ───────
 *  - Negative free cash flow fails the P/FCF check (it was left unscored)
 *  - Property companies: capital spending is cash spent buying or building property
 * ── v1.3 (Dec 24 2026, WO-ASA-EDGAR-001) ────────────────────────────
 * Definitions are unchanged. Every figure now comes from SEC filings and the
 * price the user enters; `source` records the filed line each metric is built
 * from, with its fallbacks. The exact labels, in order, are CONCEPTS in
 * ai-stock-render/api/lib/fundamentals.py. The 52-week range and the timing
 * entries are gone (they needed price history); the Graham formula's
 * conservative value estimate is added (named so on Dec 24 2026).
 */

export const DEFINITIONS_VERSION = 'v1.4';

export type TierColor = 'green' | 'yellow' | 'red';
export interface MetricTier {
  color: TierColor;
  text: string;
}
export interface MetricDef {
  id: string;
  name: string;
  /** Compact name for the sidebar (defaults to name). */
  shortName?: string;
  formula?: string;
  /** Compact one-liner (sidebar). */
  oneLiner: string;
  /** Full interpretation (guide). */
  interpretation: string;
  tiers: MetricTier[];
  proTip?: string;
  /** The filed lines it is built from, first choice first, then fallbacks. */
  source: string;
  /** Which framework check consumes it (display copy). */
  framework?: string;
  section: 'valuation' | 'cashflow' | 'profitability' | 'balance';
}

export const METRICS: MetricDef[] = [
  // ── Price & Valuation ─────────────────────────────────────────────
  {
    id: 'pe', name: 'P/E Ratio (Price-to-Earnings)', shortName: 'P/E Ratio',
    formula: 'Stock Price / Earnings Per Share', section: 'valuation',
    oneLiner: 'How much you pay per dollar of earnings. Lower = cheaper.',
    interpretation: 'How much you pay per dollar of earnings. Lower = cheaper. S&P 500 average is ~20-22. Tech/growth companies normally trade at 25-40+.',
    source: 'Your price ÷ filed diluted earnings per share over the last four quarters. Fallback, when the filing gives no usable per-share figure: market cap ÷ net income. Not available when there is no profit.',
    tiers: [
      { color: 'green', text: '< 15 Excellent' },
      { color: 'yellow', text: '15–25 Fair' },
      { color: 'red', text: '> 35 Expensive' },
    ],
    proTip: "Compare to industry average AND the company's own historical P/E, not just absolute numbers.",
    framework: 'Graham ✓ (P/E < 15 check) · G&Q context',
  },
  {
    id: 'pb', name: 'P/B Ratio (Price-to-Book)', shortName: 'P/B Ratio',
    formula: "Market Cap / Shareholders' Equity", section: 'valuation',
    oneLiner: 'Price vs. net asset value. Under 1.5 = potential bargain.',
    interpretation: "Compares stock price to the company's actual net asset value. Below 1.0 means you're buying assets for less than they're worth on paper. Warren Buffett looks for P/B < 1.5.",
    source: "Market cap ÷ equity belonging to common shareholders (shareholders' equity less preferred stock). Not available when preferred stock exists but its value is not filed.",
    tiers: [
      { color: 'green', text: '< 1.5 Bargain' },
      { color: 'yellow', text: '1.5–5.0 Fair' },
      { color: 'red', text: '> 10 Very Expensive' },
    ],
    proTip: "P/B < 0.5 may indicate bankruptcy risk, not a bargain. Always check WHY it's cheap.",
    framework: 'Graham ✓ (P/B < 1.5 check) · G&Q context',
  },
  {
    id: 'pfcf', name: 'P/FCF Ratio (Price-to-Free Cash Flow)', shortName: 'P/FCF Ratio',
    formula: 'Market Cap / Free Cash Flow', section: 'valuation',
    oneLiner: 'How much you pay per dollar of real cash. Lower = better.',
    interpretation: "How much you pay per dollar of real cash. More reliable than P/E because cash can't be manipulated like accounting earnings. Warren Buffett's preferred metric. Our framework's own line is stricter than the general guidance: under 20x counts as 'cheap' for scoring. See How Verdicts Are Scored.",
    source: 'Market cap ÷ free cash flow over the last four quarters. Not meaningful when cash flow is negative.',
    tiers: [
      { color: 'green', text: '< 15 Excellent' },
      { color: 'yellow', text: '15–25 Good' },
      { color: 'red', text: '> 35 Expensive' },
    ],
    proTip: "If P/FCF is much higher than P/E, that's an accounting red flag — earnings may be inflated.",
    framework: 'G&Q ✓ (< 20x scores full credit)',
  },
  {
    id: 'mcap', name: 'Market Capitalization', shortName: 'Market Cap',
    formula: 'Share Price x Shares Outstanding', section: 'valuation',
    oneLiner: 'Total value of all shares. Mega (>$200B), Large, Mid, Small, Micro.',
    interpretation: 'Total value of all shares. Mega/Large = more stable. Small/Micro = more growth potential but riskier. Large Cap: $10B-$200B. Small Cap: $300M-$2B.',
    source: "Your price × the share count on the cover of the latest filing. Fallbacks: for companies with unequal share classes, net income ÷ that class's earnings per share; if the cover count contradicts the statements, the diluted share count.",
    tiers: [
      { color: 'green', text: 'Mega >$200B' },
      { color: 'yellow', text: 'Mid $2B–$10B' },
      { color: 'red', text: 'Micro <$300M' },
    ],
    framework: 'Graham ✓ (size ≥ $2B check)',
  },
  {
    id: 'grahamnumber', name: 'Conservative value estimate (Graham formula)', shortName: 'Conservative value estimate',
    formula: '√(22.5 × Earnings Per Share × Book Value Per Share)', section: 'valuation',
    oneLiner: "What Benjamin Graham's formula says a cautious buyer could pay.",
    interpretation: "Benjamin Graham's formula values a company from its earnings and its net assets. A price below the estimate passes his test for a cautious buyer. It ignores growth, so it runs low for fast-growing companies. Not a forecast. It moves only when the company files new results, not when the market does, and companies that own few physical assets usually trade far above it.",
    source: 'Filed diluted earnings per share and common equity per share. Not available without positive earnings and equity.',
    tiers: [
      { color: 'green', text: 'Price below the estimate: passes' },
      { color: 'red', text: 'Price above the estimate: does not pass' },
    ],
    framework: 'Graham ✓ (P/E × P/B < 22.5 check)',
  },
  {
    id: 'divyield', name: 'Dividend Yield',
    formula: 'Annual Dividend / Current Price x 100', section: 'valuation',
    oneLiner: 'Cash returned to shareholders yearly as a percentage of price.',
    interpretation: 'Cash returned to shareholders yearly as a percentage of price. Utilities/REITs typically pay 3-6%. Tech companies often pay 0-2%, preferring stock buybacks.',
    source: 'Dividends declared per share over the last four quarters ÷ your price. Fallback: common dividends paid ÷ market cap. Zero when the filings show no dividend.',
    tiers: [
      { color: 'green', text: '> 2% Good income' },
      { color: 'yellow', text: '1–2% Modest' },
      { color: 'red', text: '> 8% — possible yield trap' },
    ],
    proTip: 'High yield + declining stock price often signals a coming dividend cut. Check if FCF covers the dividend. Paying nothing is a style choice, not a warning sign.',
    framework: 'Graham ✓ (dividend record check)',
  },
  {
    id: 'payout', name: 'Payout Ratio',
    formula: 'Annual Dividends / Net Income x 100', section: 'valuation',
    oneLiner: "The 'is this dividend safe?' check. Below 60% = room to keep paying.",
    interpretation: "What share of profit a company pays out as dividends. Below 60% = plenty of room to keep paying and grow. Above 100% = paying out more than they earn (borrowing the difference) — a dividend cut is usually coming. The single best 'is this dividend safe?' check.",
    source: 'Dividends declared per share ÷ diluted earnings per share, both for the last four quarters. Fallback: common dividends paid ÷ net income. Not available when there is no profit.',
    tiers: [
      { color: 'green', text: '< 60% Sustainable' },
      { color: 'yellow', text: '60–100% Watch carefully' },
      { color: 'red', text: '> 100% Borrowing to pay' },
    ],
    proTip: "Pair with Dividend Yield. A high yield + high payout ratio is the classic 'yield trap' (think 12% yield with 162% payout — unsustainable). A modest 3% yield with 44% payout is what J&J pays — and what compounds for decades.",
    framework: 'context-only',
  },
  // ── Cash Flow ─────────────────────────────────────────────────────
  {
    id: 'fcf', name: 'Free Cash Flow (FCF)',
    formula: 'Operating Cash Flow - Capital Expenditures', section: 'cashflow',
    oneLiner: 'Cash left after running the business. The truest measure of profitability.',
    interpretation: 'The cash left after running the business. The truest measure of profitability. This is the cash available to pay dividends, buy back stock, pay down debt, or fund growth without borrowing.',
    source: 'Operating cash flow less capital expenditures, from the cash flow statement. Not available when any part is missing.',
    tiers: [
      { color: 'green', text: 'Positive & growing' },
      { color: 'red', text: 'Negative or declining' },
    ],
    proTip: 'Negative FCF is OK for early-stage growth companies investing heavily. For mature companies, it\'s a red flag. Right now, watch Capex/OCF for big tech: many are spending half or more of their operating cash on AI infrastructure — the card\'s bridge line shows the split so you can judge which it is.',
    framework: 'feeds FCF Yield & P/FCF checks',
  },
  {
    id: 'fcfyield', name: 'FCF Yield',
    formula: '(Free Cash Flow / Market Cap) x 100', section: 'cashflow',
    oneLiner: 'Cash return on the stock price. Higher = more cash per dollar invested.',
    interpretation: "Cash return on the stock price. A 6% FCF Yield means you're getting 6% of your investment back in cash each year. Compare to the current 10-year Treasury yield — if FCF Yield > 5%, the stock may be undervalued.",
    source: 'Free cash flow over the last four quarters ÷ market cap. Not available when any part is missing.',
    tiers: [
      { color: 'green', text: '> 5% Very good' },
      { color: 'yellow', text: '3–5% Good' },
      { color: 'red', text: '< 0% Burning cash' },
    ],
    proTip: '> 8% FCF Yield is excellent — better than most bonds! This is what value investors hunt for.',
    framework: 'G&Q ✓ (≥ 5% scores full credit)',
  },
  {
    id: 'ocf', name: 'Operating Cash Flow (OCF)', section: 'cashflow',
    oneLiner: 'Cash generated from core business operations, before capital spending.',
    interpretation: 'Cash generated from core business operations, before capital spending. Should be positive and ideally larger than Net Income (this is the quality check). Consistent growth = healthy business model.',
    source: 'Net cash from operating activities, from the cash flow statement, over the last four quarters. Banks can swing widely as deposits and loans move.',
    tiers: [
      { color: 'green', text: 'Positive & growing' },
      { color: 'red', text: 'Negative' },
    ],
    framework: 'feeds OCF/NI check',
  },
  {
    id: 'ocfni', name: 'OCF/Net Income Ratio', shortName: 'OCF/NI Ratio',
    formula: 'Operating Cash Flow / Net Income', section: 'cashflow',
    oneLiner: 'Earnings quality check. Below 1.0 = profits not arriving as cash.',
    interpretation: "THE critical red flag check. Cash cannot be faked, but earnings can be manipulated. Below 1.0 means the company is reporting profits it's NOT collecting in cash. Enron and WorldCom both had OCF/NI < 1.0 before their collapse.",
    source: 'Operating cash flow ÷ net income, both for the last four quarters. Not available when there is no profit.',
    tiers: [
      { color: 'green', text: '> 1.0 Quality earnings' },
      { color: 'yellow', text: '0.8–1.0 Caution' },
      { color: 'red', text: '< 0.8 RED FLAG' },
    ],
    proTip: 'This metric is non-negotiable. If consistently < 1.0, investigate: aggressive revenue recognition? Customers not paying? Potential fraud?',
    framework: 'G&Q ✓ (≥ 1.0 scores full credit)',
  },
  // ── Profitability ─────────────────────────────────────────────────
  {
    id: 'roe', name: 'Return on Equity (ROE)',
    formula: "Net Income / Shareholders' Equity", section: 'profitability',
    oneLiner: 'How efficiently the company turns shareholder money into profit.',
    interpretation: 'How efficiently the company uses shareholder money to generate profit. Above 20% is best-in-class. Tech companies typically 15-30%, banks 10-15%, utilities 8-12%.',
    source: "Net income for the last four quarters ÷ average shareholders' equity at the start and end of that year. Not available when either is missing or negative.",
    tiers: [
      { color: 'green', text: '> 15% Good' },
      { color: 'yellow', text: '10–15% Average' },
      { color: 'red', text: '< 10% Poor' },
    ],
    proTip: "Warren Buffett's rule: Look for ROE > 15% consistently over multiple years, not just one good quarter. One more rule: very high ROE (50%+) is usually a leverage artifact, not a talent signal — debt shrinks the equity denominator and inflates the ratio. Check Debt/Equity next, and prefer ROIC, which can't be flattered by borrowing.",
    framework: 'G&Q ✓ (> 15% scores full credit)',
  },
  {
    id: 'margin', name: 'Profit Margin',
    formula: '(Net Income / Revenue) x 100', section: 'profitability',
    oneLiner: 'How much of each revenue dollar becomes profit.',
    interpretation: 'How much of each revenue dollar becomes profit. Software/Tech: 15-30% typical. Retail: 2-5%. Above 20% is excellent. A margin above 60% may include one-time or revaluation gains, so check it in the filing.',
    source: 'Net income ÷ total revenue, both for the last four quarters.',
    tiers: [
      { color: 'green', text: '> 10% Passes' },
      { color: 'yellow', text: '5–10% Fair' },
      { color: 'red', text: '< 5% Thin margins' },
    ],
    framework: 'G&Q ✓ (> 10% scores full credit)',
  },
  // ── Balance Sheet ─────────────────────────────────────────────────
  {
    id: 'health', name: 'Balance Sheet Health Score (0-100)', shortName: 'Health Score', section: 'balance',
    oneLiner: 'Composite of Debt/Equity, Current Ratio, and Quick Ratio.',
    interpretation: 'Our composite score based on Debt/Equity (35 pts), Current Ratio (35 pts), and Quick Ratio (30 pts). Quick way to assess financial stability and bankruptcy risk.',
    source: "Built from the three ratios in this section. Not available when the company's debt cannot be totalled.",
    tiers: [
      { color: 'green', text: '80-100 (A) Excellent' },
      { color: 'yellow', text: '50-69 (C+/B) Fair' },
      { color: 'red', text: '< 40 (D) Weak' },
    ],
    framework: 'G&Q ✓ (≥ 70 scores full credit)',
  },
  {
    id: 'de', name: 'Debt-to-Equity Ratio', shortName: 'Debt-to-Equity',
    formula: 'Total Debt / Total Equity', section: 'balance',
    oneLiner: 'How leveraged the company is. Lower = safer.',
    interpretation: 'How leveraged the company is. Lower = safer. Software/Tech: 0.0-0.5 typical. Utilities/REITs: 1.0-2.0 typical (capital intensive). Rising debt + falling revenue = danger.',
    source: 'All borrowings plus lease obligations ÷ total equity, at the latest balance sheet date. Not available for banks, or when part of the debt is not filed for that date.',
    tiers: [
      { color: 'green', text: '< 0.5x Low debt' },
      { color: 'yellow', text: '0.5–1.0x Moderate' },
      { color: 'red', text: '> 2.0x High risk' },
    ],
    proTip: 'Shown everywhere as a ratio with an "x" (1.32x means the company owes $1.32 of debt per $1 of equity). Compare within a sector — utilities and REITs carry more debt by nature than software. This is a general guide; D/E feeds the Health Score rather than scoring directly.',
    framework: 'feeds Health Score (general guide)',
  },
  {
    id: 'current', name: 'Current Ratio',
    formula: 'Current Assets / Current Liabilities', section: 'balance',
    oneLiner: 'Can the company pay its bills this year? Above 2 = comfortable.',
    interpretation: 'Can the company pay its short-term bills? Above 2 means they have $2 in assets for every $1 of short-term debt. Below 1.0 for extended periods = liquidity crisis risk.',
    source: 'Total current assets ÷ total current liabilities at the latest balance sheet date. Not available for banks, insurers and property trusts, which do not file these totals.',
    tiers: [
      { color: 'green', text: '> 2.0 Strong' },
      { color: 'yellow', text: '1.5–2.0 Good' },
      { color: 'red', text: '< 1.0 Risky' },
    ],
    framework: 'Graham ✓ (≥ 2.0 check) · feeds Health Score',
  },
  {
    id: 'quick', name: 'Quick Ratio (Acid Test)', shortName: 'Quick Ratio',
    formula: '(Current Assets - Inventory) / Current Liabilities', section: 'balance',
    oneLiner: 'Like current ratio but excludes inventory. Stricter liquidity test.',
    interpretation: 'Like Current Ratio but stricter — excludes inventory (which might not sell quickly). More conservative measure of liquidity. If both ratios are healthy, the company is in great shape.',
    source: 'Current assets less inventory ÷ current liabilities at the latest balance sheet date. Not available when inventory is normally filed but missing for that date.',
    tiers: [
      { color: 'green', text: '> 1.0 Good' },
      { color: 'yellow', text: '0.5–1.0 Fair' },
      { color: 'red', text: '< 0.5 Poor' },
    ],
    framework: 'feeds Health Score',
  },
];

export const SECTIONS: { id: MetricDef['section']; title: string; emoji: string; chip: string }[] = [
  { id: 'valuation', title: 'Price & Valuation Metrics', emoji: '1️⃣', chip: 'P/FCF under 20x counts toward the score. P/E and P/B are context, not score inputs.' },
  { id: 'cashflow', title: 'Cash Flow Metrics', emoji: '2️⃣', chip: 'FCF yield ≥ 5% and OCF/NI ≥ 1.0 — two of the six points live here. Cash is the heart of this framework.' },
  { id: 'profitability', title: 'Profitability & Efficiency', emoji: '3️⃣', chip: 'ROE > 15% and profit margin > 10%. High ROE next to high debt gets flagged, not celebrated.' },
  { id: 'balance', title: 'Balance Sheet Health', emoji: '4️⃣', chip: 'Health score ≥ 70 of 100. This is the check most otherwise-strong stocks fail.' },
];

/** "Two Lenses" header (sidebar + tooltip surfaces). */
export const TWO_LENSES = [
  { name: 'Growth & Quality', body: 'Six checks on cash, earnings honesty, profitability, balance sheet. 0–6 score: BUY ≥ 4.5 · HOLD ≥ 3.0 · below = SELL.' },
  { name: 'Graham Classic', body: "Benjamin Graham's 1949 criteria, unmodified. A strict historical lens; a useful sparring partner for any modern verdict." },
];

/** "Choosing a Lens" — single source for the framework-picker ⓘ panel AND the
 * guide section (WO-ASA-FRAMEWORK-PICKER). Names are canon and unchanged;
 * "(Recommended)" is a product default, not advice. */
export const CHOOSING_A_LENS = {
  title: 'Not sure which framework to use?',
  sublabels: {
    'Growth & Quality': '(Recommended)',
    'Graham Value Investing': '(Strict 1949 deep-value method)',
  } as Record<string, string>,
  recommendation:
    'Most people should start with Growth & Quality. If you specifically want ' +
    "Benjamin Graham's strict 1949 deep-value test, choose Graham Classic.",
  lenses: [
    {
      name: 'Growth & Quality',
      question: 'Is this a well-run business generating real cash at a sane price today?',
      detail:
        'Six checks — cash yield, price vs. cash, earnings honesty, balance-sheet ' +
        'strength, returns, margins — scored 0–6; BUY ≥ 4.5.',
    },
    {
      name: 'Graham Classic',
      question: "Is this statistically cheap by Graham's unmodified 1949 standards?",
      detail:
        'Thresholds so strict most modern companies fail them. That’s the point: it ' +
        'shows what "cheap" meant when value investing was invented, and makes a useful ' +
        'sparring partner for any modern verdict.',
    },
  ],
  bothProduce:
    'Both produce the same outputs: a BUY/HOLD/SELL verdict, a score, key strengths ' +
    'and risks, and the "what would change this verdict" arithmetic. Different question, ' +
    'same evidence card — and when the two disagree on a stock, the card says so.',
  honestNote:
    'One honest note: neither framework scores growth. Revenue and earnings growth ' +
    'appear on every card as context, but they don’t feed either score — so a fast-' +
    'growing stock can rate HOLD or SELL here while the market loves it. A growth-focused ' +
    'lens is on our roadmap.',
  footerLinkText: 'Full comparison → Metrics Guide: Choosing a Lens',
  footerLinkHref: '/?view=metrics#choosing-a-lens',
};

/** "Reading the Card" micro-entries (sidebar; the guide has the full section). */
export const READING_THE_CARD_MICRO = [
  { title: '"Data as of"', body: 'One card, one clock: every number on a card comes from the same period, converted to one currency.' },
  { title: 'Negative cash flow', body: 'A price divided by negative cash flow is not a number. The card says "Failed: free cash flow is negative" and the P/FCF check scores zero.' },
];

/** Price history and timing (WO-ASA-MARKETSTACK-001). Shown only while the price
 * feed is on. No thresholds: these describe the price and feed no verdict. */
export const PRICE_SECTION = {
  id: 'price-history', title: 'Price History and Timing',
  intro: 'These figures describe what the share price has done. They come from daily closing prices, never feed the BUY, HOLD or SELL verdict, and say nothing about what the price will do.',
  basis: 'One basis everywhere: the chart, the price changes, the 52-week range, the growth figures and the timing signals all use closing prices adjusted for share splits and spin-offs. They are not adjusted for dividends, so they leave out what a shareholder received in dividends.',
};
export const PRICE_METRICS: { id: string; name: string; formula?: string; oneLiner: string; interpretation: string }[] = [
  { id: 'close', name: 'Closing price', oneLiner: 'The last price of a trading day, always shown with its date.',
    interpretation: 'The price of the last trade of the day on the exchange. The price screen offers the last one we have, with its date. You can use it or type a different price, and the report says which it was.' },
  { id: 'chart', name: 'Price chart', oneLiner: 'Daily closing prices over 1 month, 6 months, the year to date, 1 year or 5 years.',
    interpretation: 'One point for each trading day. Before a share split or a spin-off, older prices are scaled down so the line does not drop on a day when shareholders lost nothing. The chart ends on the date of the report.' },
  { id: 'change', name: 'Price changes', formula: 'Last close / Earlier close - 1', oneLiner: 'How far the price moved over 1 day, 1 month, the year to date and 1 year.',
    interpretation: 'Each one names the day it is measured from. Year to date starts from the last close of the year before. If a day has no close, the one before it is used.' },
  { id: 'range52', name: '52-week high and low', oneLiner: 'The highest and lowest closing price of the last year.',
    interpretation: 'Taken from closing prices, so a high or low touched during a day is not counted. Other sites may show slightly wider ranges for that reason.' },
  { id: 'pricegrowth', name: 'Price growth over 3 and 5 years', formula: '(Last close / Earlier close)^(1 / years) - 1', oneLiner: 'The average change per year, with the change in all beside it.',
    interpretation: 'The steady yearly rate that would take the earlier price to the last one. It hides the ups and downs in between. A company listed for less time shows when its price history starts instead.' },
  { id: 'best', name: 'Best Performer', oneLiner: 'The company in a set with the highest price change year to date.',
    interpretation: 'A fact about the price, not a rating. A company can lead on price and still be rated SELL.' },
  { id: 'momentum', name: 'Momentum focus', oneLiner: 'The BUY-rated company with the highest 1-year change, if it is also up year to date.',
    interpretation: 'A line in "Which profile does each framework fit?". Only a BUY-rated company whose price is higher both year to date and over 1 year can be named. If none is, the line says so.' },
  { id: 'avg50', name: 'Timing signal: price against its 50-day average', formula: 'Average of the last 50 closes', oneLiner: 'Whether the price is above, below or at its average of about ten weeks.',
    interpretation: 'States how far the last close is from the average of the last 50 closing prices.' },
  { id: 'avg200', name: 'Timing signal: price against its 200-day average', formula: 'Average of the last 200 closes', oneLiner: 'The same comparison over about ten months.',
    interpretation: 'States how far the last close is from the average of the last 200 closing prices. It moves slowly, so it reflects the longer run.' },
  { id: 'range', name: 'Timing signal: price against its usual range', formula: '50-day average, 5% either side', oneLiner: 'Whether the price is below, inside or above a band around its 50-day average.',
    interpretation: 'The band is the same width for every company, so a share that swings a lot will leave it more often than a steady one.' },
  { id: 'strength', name: 'Timing signal: strength against the broad market', formula: 'Three-month change, compared with SPY', oneLiner: 'Whether the price did better or worse than the broad market over three months.',
    interpretation: 'The broad market is SPY, a fund that follows the S&P 500. A share can be stronger than the market and still have fallen, if the market fell more.' },
  { id: 'fcf20', name: 'Timing signal: price at 20 times free cash flow', formula: '20 x Free cash flow / Shares', oneLiner: 'The share price at which the company would cost 20 times its yearly free cash flow.',
    interpretation: 'Twenty times is the same line the Growth & Quality framework uses for P/FCF. It is a yardstick, not an estimate of what the share is worth. Not available when free cash flow is negative. When the statements are more than nine months old, the signal says so.' },
];

/** Screening checklist — rendered from here on every surface. */
export const CHECKLIST = {
  quality: [
    'OCF/Net Income ≥ 1.0 (cash quality check)',
    'Debt/Equity < 1.0 (manageable debt)',
    'Current Ratio > 1.5 (can pay bills)',
    'Health Score > 70 (B+ or better)',
    'ROE > 15% (efficient capital use)',
    'Profit Margin > 10% (keeps what it earns)',
    'Positive Free Cash Flow (generating cash)',
  ],
  redFlags: [
    'OCF/NI < 0.8 — possible accounting manipulation',
    'Debt/Equity > 3.0 — dangerously overleveraged',
    'Current Ratio < 1.0 — liquidity crisis risk',
    'Negative FCF for 3+ years (mature company)',
    'Health Score < 40 (D grade)',
    'Payout Ratio > 100% — borrowing to pay dividends',
    'Dividend yield > 8% with Payout Ratio > 80% — yield trap',
  ],
  warnings: [
    'ROE < 10% — inefficient business',
    'Declining revenue for 2+ years',
    'P/E > 50 with slowing growth',
  ],
  canonicalLine: 'OCF/NI below 1.0 means stop and ask why.',
};
