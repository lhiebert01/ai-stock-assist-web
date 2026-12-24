import type { VercelRequest, VercelResponse } from '@vercel/node';
import type Stripe from 'stripe';
import { APP, PRICES, type PriceKey } from '../shared/plans.js';
import {
  ensureCustomer, getDb, getStripe, openSubscriptions, requireUser, resolvePrice, returnOrigin,
} from './_lib/billing.js';

const CHALLENGE_REF_RE = /^[A-Za-z0-9]{4,12}$/;

/**
 * Zero-to-One Challenge (WO-PIGENAI-ZERO-TO-ONE-001 §3): read the `z1_ref` cookie set by
 * public/z1-ref.js, validate it again, and MERGE challenge_ref into the session metadata and
 * into payment_intent_data / subscription_data metadata by mode. Existing metadata is kept.
 * With no valid cookie the params come back unchanged (same object, no empty key).
 */
export function withChallengeRef(
  params: Stripe.Checkout.SessionCreateParams,
  cookieHeader: string | string[] | undefined
): Stripe.Checkout.SessionCreateParams {
  const header = Array.isArray(cookieHeader) ? cookieHeader.join('; ') : cookieHeader || '';
  const match = /(?:^|;\s*)z1_ref=([^;]*)/.exec(header);
  const raw = match ? match[1].trim() : '';
  if (!CHALLENGE_REF_RE.test(raw)) return params;
  const code = raw.toUpperCase();
  const out: Stripe.Checkout.SessionCreateParams = {
    ...params,
    metadata: { ...(params.metadata || {}), challenge_ref: code },
  };
  if (params.mode === 'subscription') {
    out.subscription_data = {
      ...(params.subscription_data || {}),
      metadata: { ...(params.subscription_data?.metadata || {}), challenge_ref: code },
    };
  } else if (params.mode === 'payment') {
    out.payment_intent_data = {
      ...(params.payment_intent_data || {}),
      metadata: { ...(params.payment_intent_data?.metadata || {}), challenge_ref: code },
    };
  }
  return out;
}

/**
 * Start a Stripe Checkout for the pack or a plan. The customer always confirms on Stripe's page; this
 * never charges a saved card. Body: { item: 'pack' | 'investor_month' | 'investor_year' | ... }.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const stripe = getStripe();
  const db = getDb();
  if (!stripe || !db) return res.status(500).json({ error: 'Payments are not configured' });

  try {
    const item = req.body?.item as PriceKey;
    if (!Object.hasOwn(PRICES, item || '')) {
      // Includes pages left open since before the new price list.
      return res.status(400).json({ error: 'Please refresh the page to see the current plans.' });
    }
    const user = await requireUser(req, db);
    if (!user) return res.status(401).json({ error: 'Please sign in to continue.' });

    const customer = await ensureCustomer(stripe, db, user);
    const { plan } = PRICES[item];
    if (plan) {
      if ((await openSubscriptions(stripe, customer)).length > 0) {
        return res.status(409).json({
          error: 'You already have a plan. Change it from your billing page.',
          manageBilling: true,
        });
      }
      // A checkout left open in another tab could start a second plan: close it.
      const open = await stripe.checkout.sessions.list({ customer, status: 'open', limit: 20 });
      for (const s of open.data) {
        if (s.mode === 'subscription' && s.metadata?.app === APP) await stripe.checkout.sessions.expire(s.id);
      }
    }

    const origin = returnOrigin(req);
    const metadata = { app: APP, userId: user.id, item };
    const session = await stripe.checkout.sessions.create(
      withChallengeRef(
        {
          mode: plan ? 'subscription' : 'payment',
          customer,
          payment_method_types: ['card'],
          line_items: [{ price: await resolvePrice(stripe, item), quantity: 1 }],
          success_url: `${origin}/?session_id={CHECKOUT_SESSION_ID}&bought=${item}`,
          cancel_url: `${origin}/#pricing`,
          metadata,
          ...(plan ? { subscription_data: { metadata } } : { payment_intent_data: { metadata } }),
        },
        req.headers.cookie
      )
    );
    res.json({ url: session.url });
  } catch (error: any) {
    console.error('Checkout error:', error?.message);
    res.status(500).json({ error: 'Checkout could not be started. Nothing was charged. Please try again.' });
  }
}
