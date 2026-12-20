import type { VercelRequest, VercelResponse } from '@vercel/node';
import Stripe from 'stripe';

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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { planId, userId, email, returnUrl } = req.body;
  const stripeKey = process.env.STRIPE_SECRET_KEY;

  if (!stripeKey) {
    return res.status(500).json({ error: 'Stripe not configured' });
  }

  const stripe = new Stripe(stripeKey);

  try {
    const priceId =
      planId === 'pro'
        ? process.env.VITE_STRIPE_PRICE_ID_PRO
        : process.env.VITE_STRIPE_PRICE_ID_STARTER;

    if (!priceId) {
      throw new Error(`Price ID for plan '${planId}' is not configured.`);
    }

    const appUrl = returnUrl || process.env.VITE_APP_URL || 'https://aistockassist.com';

    const session = await stripe.checkout.sessions.create(
      withChallengeRef(
        {
          payment_method_types: ['card'],
          line_items: [{ price: priceId, quantity: 1 }],
          mode: 'payment',
          success_url: `${appUrl}/?session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${appUrl}`,
          customer_email: email,
          metadata: { userId, planId },
        },
        req.headers.cookie
      )
    );

    res.json({ sessionId: session.id, url: session.url });
  } catch (error: any) {
    console.error('Stripe Error:', error);
    res.status(500).json({ error: error.message });
  }
}
