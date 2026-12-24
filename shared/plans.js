// The price list (WO-ASA-PRICING-001). One source for the pricing page, checkout, webhook, structured
// data and the Stripe setup script. Amounts are checked against Stripe before every checkout.
export const APP = 'aistockassist';
export const FREE_ANALYSES = 3;

/** What can be bought. `lookup` is the Stripe price lookup key; the same keys exist in test and live. */
export const PRICES = {
  pack: { lookup: 'asa_pack_5', plan: null, interval: null, cents: 999 },
  investor_month: { lookup: 'asa_investor_month', plan: 'investor', interval: 'month', cents: 1900 },
  investor_year: { lookup: 'asa_investor_year', plan: 'investor', interval: 'year', cents: 19000 },
  pro_month: { lookup: 'asa_pro_month', plan: 'pro', interval: 'month', cents: 3900 },
  pro_year: { lookup: 'asa_pro_year', plan: 'pro', interval: 'year', cents: 39000 },
};

export const PACK_ANALYSES = 5;
/** Analyses per month, on monthly and annual billing alike. */
export const PLAN_ANALYSES = { investor: 15, pro: 40 };
export const PLAN_NAMES = { investor: 'Investor', pro: 'Pro' };

/** Packs sold before Dec 23, 2026. A checkout opened just before the change can still complete. */
export const EARLIER_PACKS = { starter: 20, pro: 50 };

export const dollars = (cents) => (cents % 100 ? `$${(cents / 100).toFixed(2)}` : `$${cents / 100}`);
