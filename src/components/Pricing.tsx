import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { AppUser, UserProfile } from '../types/user';
import { analysesLeft } from '../types/user';
import { openBilling, startCheckout } from '../services/billing';
import { PACK_ANALYSES, PLAN_NAMES, type PriceKey } from '../../shared/plans.js';
import PlanCards from './PlanCards';
import SEO from './SEO';

interface PricingProps {
  user: AppUser | null;
  userProfile: UserProfile | null;
  onAuthRequired: () => void;
  onAnalyze: () => void;
}

const day = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '';

const questions = [
  { q: 'What counts as one analysis?', a: 'One company, reviewed once. Reviewing three companies together uses three. A ticker that cannot be completed is not counted.' },
  { q: 'How does the monthly allowance work?', a: 'It resets on your billing date each month, on monthly and annual plans alike. Each month starts fresh, so unused analyses are not added to the next month.' },
  { q: 'What if I need more in a busy month?', a: `Add a pack of ${PACK_ANALYSES}. Your monthly allowance is used first, and pack credits stay on your account until you use them.` },
  { q: 'Can I change or cancel a plan?', a: 'Yes, from your Stripe billing page at any time. An upgrade starts right away. A move to a smaller plan starts at your next renewal. After you cancel, your plan stays on until the end of the period you have paid for.' },
  { q: 'I bought credits earlier. Do I keep them?', a: 'Yes. Every credit you bought stays on your account with the features it came with, including Multi-Stock Compare, until you use it.' },
];

export default function Pricing({ user, userProfile, onAuthRequired, onAnalyze }: PricingProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const p = userProfile;
  const plan = p?.active_plan ?? null;
  const pastDue = Boolean(p?.plan && ['past_due', 'unpaid'].includes(p.plan_status ?? ''));

  const run = async (label: string, action: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const choose = (item: PriceKey | 'free') => {
    if (!user) return onAuthRequired();
    if (item === 'free') return onAnalyze();
    // Someone with a plan changes it on the billing page; a second plan is never sold.
    if (item !== 'pack' && (plan || pastDue)) return void run('billing', openBilling);
    // Remembered so the return page can confirm the pack really arrived.
    sessionStorage.setItem('credits_before', String(p?.credits_remaining ?? 0));
    void run(item, () => startCheckout(item));
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
      <SEO title="Pricing" description="Plans for self-directed investors who want a disciplined, repeatable fundamental review of a company before they act." />
      <div className="text-center mb-10">
        <h1 className="text-3xl sm:text-4xl font-bold mb-4">Review every company the same careful way</h1>
        <p className="text-[var(--color-text-secondary)] text-lg max-w-2xl mx-auto">
          For serious self-directed investors who want a disciplined, repeatable fundamental review before they act.
        </p>
      </div>

      {p && (
        <div className="max-w-3xl mx-auto mb-10 p-5 rounded-2xl bg-[var(--color-surface-2)] border border-[var(--color-border-light)] flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm space-y-1">
            <p className="text-base font-bold">
              {plan ? `${PLAN_NAMES[plan]} plan` : 'Your balance'}: {analysesLeft(p)} {analysesLeft(p) === 1 ? 'analysis' : 'analyses'} available
            </p>
            {plan && (
              <p className="text-[var(--color-text-secondary)]">
                {p.allowance_remaining} of {p.allowance_total} left this month
                {p.credits_remaining > 0 && `, plus ${p.credits_remaining} in credits`}.{' '}
                {p.plan_cancel_at_period_end
                  ? `Your plan stays on until ${day(p.plan_period_end)}.`
                  : `Resets ${day(p.allowance_resets_at)}.`}
              </p>
            )}
            {pastDue && (
              <p className="text-amber-300">
                Your renewal payment did not go through. Update your card on the billing page to restart your monthly analyses.
              </p>
            )}
          </div>
          {p.plan && (
            <button
              onClick={() => run('billing', openBilling)}
              disabled={busy !== null}
              className="min-h-11 px-4 py-2 rounded-xl border border-[var(--color-border-light)] text-sm font-bold hover:bg-white/5 flex items-center gap-2"
            >
              Manage billing <ExternalLink className="w-4 h-4" aria-label="(opens in a new tab)" />
            </button>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="max-w-3xl mx-auto mb-8 px-4 py-3 rounded-xl border border-red-400/40 bg-red-500/10 text-red-300 text-sm text-center">{error}</p>
      )}

      <PlanCards onChoose={choose} busy={busy} signedIn={Boolean(user)} activePlan={plan} />

      <p className="mt-8 text-center text-sm text-[var(--color-text-secondary)]">
        Prices are in US dollars. Plans renew automatically until you cancel. You confirm every purchase on Stripe's secure page.
      </p>

      <section className="max-w-3xl mx-auto mt-16">
        <h2 className="text-2xl font-bold text-center mb-8">Good to know</h2>
        <dl className="space-y-6">
          {questions.map(({ q, a }) => (
            <div key={q}>
              <dt className="font-bold mb-1">{q}</dt>
              <dd className="text-[var(--color-text-secondary)] leading-relaxed">{a}</dd>
            </div>
          ))}
        </dl>
      </section>

      <p className="mt-14 max-w-2xl mx-auto text-center text-sm text-[var(--color-text-secondary)] leading-relaxed">
        AI Stock Assist provides AI-generated analysis for educational purposes only. This is not financial advice and not a
        prediction. Always do your own research before making investment decisions.
      </p>
    </div>
  );
}
