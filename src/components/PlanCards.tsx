import { useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import {
  FREE_ANALYSES, PACK_ANALYSES, PLAN_ANALYSES, PRICES, dollars, type Interval, type PlanId, type PriceKey,
} from '../../shared/plans.js';

interface PlanCardsProps {
  /** 'free' or the price to buy. */
  onChoose: (item: PriceKey | 'free') => void;
  busy?: string | null;
  signedIn?: boolean;
  activePlan?: PlanId | null;
}

const each = [
  'Full fundamental review of each company',
  'Two analysis frameworks',
  'Word export of every analysis',
];

export default function PlanCards({ onChoose, busy = null, signedIn = false, activePlan = null }: PlanCardsProps) {
  const [interval, setInterval] = useState<Interval>('month');
  const yearly = interval === 'year';
  const priceOf = (p: PlanId) => PRICES[`${p}_${interval}` as PriceKey].cents;

  const cards = [
    {
      id: 'free' as const, item: 'free' as const, name: 'Free', price: '$0', unit: 'no card needed',
      note: 'See the full review on companies you already follow.',
      points: [`${FREE_ANALYSES} analyses when you sign up`, ...each],
      cta: signedIn ? 'Go to analysis' : 'Start free',
    },
    {
      id: 'pack' as const, item: 'pack' as const, name: 'Pack', price: dollars(PRICES.pack.cents), unit: 'one-time',
      note: 'For a decision in front of you now, or to add to a plan.',
      points: [`${PACK_ANALYSES} analyses`, 'Credits do not expire', ...each],
      cta: 'Buy a pack',
    },
    {
      id: 'investor' as const, item: `investor_${interval}` as PriceKey, name: 'Investor',
      price: dollars(priceOf('investor')), unit: yearly ? 'per year' : 'per month',
      note: 'A steady monthly routine for reviewing what you own and what you are considering.',
      points: [`${PLAN_ANALYSES.investor} analyses each month`, ...each, 'Add a pack any time'],
      cta: 'Choose Investor',
    },
    {
      id: 'pro' as const, item: `pro_${interval}` as PriceKey, name: 'Pro',
      price: dollars(priceOf('pro')), unit: yearly ? 'per year' : 'per month',
      note: 'For a full watchlist, with companies weighed against each other.',
      points: [`${PLAN_ANALYSES.pro} analyses each month`, 'Multi-Stock Compare: up to 10 companies side by side', ...each, 'Add a pack any time'],
      cta: 'Choose Pro',
    },
  ];

  return (
    <div>
      <div className="flex justify-center mb-10">
        <div role="group" aria-label="Billing period" className="inline-flex p-1 rounded-xl bg-[var(--color-surface-2)] border border-[var(--color-border-light)]">
          {(['month', 'year'] as Interval[]).map((i) => (
            <button
              key={i}
              onClick={() => setInterval(i)}
              aria-pressed={interval === i}
              className={`px-5 py-2.5 rounded-lg text-sm font-bold transition-all ${
                interval === i ? 'bg-[var(--color-accent)] text-[var(--color-surface-0)]' : 'text-[var(--color-text-primary)] hover:bg-white/5'
              }`}
            >
              {i === 'month' ? 'Monthly' : 'Annual: two months free'}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {cards.map((c) => {
          const current = activePlan === c.id;
          const isPlan = c.id === 'investor' || c.id === 'pro';
          const main = c.id === 'investor';
          return (
            <div
              key={c.id}
              className={`bg-[var(--color-surface-2)] border rounded-2xl p-6 flex flex-col ${
                current || (main && !activePlan) ? 'border-[var(--color-accent)]' : 'border-[var(--color-border-light)]'
              }`}
            >
              <h3 className="text-xl font-bold">{c.name}</h3>
              <p className="text-sm text-[var(--color-text-secondary)] mt-1 lg:min-h-[4rem]">{c.note}</p>
              <div className="mt-5 flex items-baseline gap-2">
                <span className="text-4xl font-bold">{c.price}</span>
                <span className="text-sm text-[var(--color-text-secondary)]">{c.unit}</span>
              </div>
              <p className="text-xs text-[var(--color-text-secondary)] mt-1 min-h-[1rem]">
                {isPlan && yearly ? 'Allowance arrives monthly. Two months free.' : ''}
              </p>
              <ul className="flex-1 space-y-3 my-6">
                {c.points.map((p) => (
                  <li key={p} className="flex items-start gap-2 text-sm">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
              <button
                onClick={() => onChoose(c.item)}
                disabled={busy !== null || current}
                className={`w-full min-h-12 px-4 py-3 rounded-xl font-bold transition-all flex items-center justify-center gap-2 disabled:cursor-default ${
                  main
                    ? 'bg-[var(--color-accent)] text-[var(--color-surface-0)] hover:brightness-110'
                    : 'bg-[var(--color-surface-3)] text-[var(--color-text-primary)] border border-[var(--color-border-light)] hover:bg-[var(--color-border-light)]'
                }`}
              >
                {busy === c.item || (busy === 'billing' && isPlan) ? <Loader2 className="w-5 h-5 animate-spin" aria-label="Opening" />
                  : current ? 'Your plan' : activePlan && isPlan ? `Switch to ${c.name}` : c.cta}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
