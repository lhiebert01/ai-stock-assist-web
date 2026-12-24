import type { Interval, PlanId } from '../../shared/plans.js';

export interface AppUser {
  id: string;
  email: string;
  avatar_url?: string | null;
  full_name?: string | null;
}

export interface UserProfile {
  id: string;
  email: string;
  username: string | null;
  credits_remaining: number;
  credits_lifetime: number;
  stripe_customer_id: string | null;
  total_purchases: number;
  total_spent_cents: number;
  analyses_total_lifetime: number;
  unique_tickers_lifetime: number;
  is_admin: boolean;
  created_at: string;
  last_login: string | null;
  // Plans (WO-ASA-PRICING-001). Written only by the server.
  plan?: PlanId | null;
  plan_interval?: Interval | null;
  plan_status?: string | null;
  plan_period_end?: string | null;
  plan_cancel_at_period_end?: boolean;
  allowance_total?: number;
  allowance_remaining?: number;
  allowance_resets_at?: string | null;
  legacy_credits?: number;
  /** The plan usable right now, as judged by the database (my_balance). */
  active_plan?: PlanId | null;
}

/** Balance as reported by the database after a charge, or by my_balance(). */
export interface Balance {
  plan: PlanId | null;
  allowance_remaining: number;
  allowance_total: number;
  allowance_resets_at: string | null;
  credits_remaining: number;
  legacy_credits: number;
  remaining: number;
}

export const withBalance = (p: UserProfile, b: Balance | null): UserProfile => (b ? {
  ...p, active_plan: b.plan, allowance_remaining: b.allowance_remaining, allowance_total: b.allowance_total,
  allowance_resets_at: b.allowance_resets_at, credits_remaining: b.credits_remaining, legacy_credits: b.legacy_credits,
} : p);

/** Everything the user can spend: this month's allowance plus credits. */
export const analysesLeft = (p: UserProfile | null) => (p ? (p.allowance_remaining ?? 0) + p.credits_remaining : 0);

/** Multi-Stock Compare: Pro, or enough credits bought before Dec 23, 2026. The server decides; this only draws. */
export const canCompare = (p: UserProfile | null, tickers = 2) =>
  p?.active_plan === 'pro' || Math.min(p?.legacy_credits ?? 0, p?.credits_remaining ?? 0) >= tickers;
