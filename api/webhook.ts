import type { VercelRequest, VercelResponse } from '@vercel/node';
import type Stripe from 'stripe';
import { APP, EARLIER_PACKS, PACK_ANALYSES } from '../shared/plans.js';
import { getDb, getStripe, must, syncSubscription } from './_lib/billing.js';

export const config = {
  api: { bodyParser: false },
};

async function getRawBody(req: VercelRequest): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

const idOf = (x: any): string | null => (typeof x === 'string' ? x : x?.id ?? null);

/** Which subscription an invoice belongs to, in the older and the newer event formats. */
const invoiceSubscription = (inv: any) =>
  idOf(inv.subscription) ?? idOf(inv.parent?.subscription_details?.subscription);

/**
 * App gate: the shared PIGENAI Stripe account delivers EVERY app's events here, and sibling apps use
 * the same metadata keys. Ours carry `app`; checkouts opened before Dec 23, 2026 carry only our URLs.
 */
export function packCredits(session: Stripe.Checkout.Session): { credits: number; earlier: boolean } | null {
  const m = session.metadata || {};
  if (m.app) return m.app === APP && m.item === 'pack' ? { credits: PACK_ANALYSES, earlier: false } : null;
  const urls = `${session.success_url || ''} ${session.cancel_url || ''}`;
  const credits = Object.hasOwn(EARLIER_PACKS, m.planId || '') ? EARLIER_PACKS[m.planId] : 0;
  return /\/\/(www\.)?aistockassist\.com/.test(urls) && credits ? { credits, earlier: true } : null;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const stripe = getStripe();
  const db = getDb();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const sig = req.headers['stripe-signature'];
  if (!stripe || !db || !sig || !secret) return res.status(400).send('Missing configuration');

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await getRawBody(req), sig, secret);
  } catch (err: any) {
    console.error(`Webhook signature error: ${err.message}`);
    return res.status(400).send('Invalid signature');
  }

  // Anything thrown below answers 500, and Stripe delivers the event again. Every step is safe to repeat.
  try {
    let result = 'ignored';
    switch (event.type) {
      case 'checkout.session.completed': {
        const s = event.data.object as Stripe.Checkout.Session;
        if (s.mode === 'subscription') {
          const id = idOf(s.subscription);
          if (s.metadata?.app === APP && id) result = await syncSubscription(stripe, db, id);
          break;
        }
        const pack = packCredits(s);
        if (!pack || s.payment_status !== 'paid') break;
        if (!s.metadata?.userId) throw new Error(`paid session ${s.id} has no account`);
        const added = await must(db.rpc('grant_pack', {
          p_user: s.metadata.userId, p_session: s.id, p_credits: pack.credits,
          p_cents: s.amount_total ?? 0, p_customer: idOf(s.customer), p_legacy: pack.earlier,
        }));
        result = added ? `pack +${pack.credits}` : 'pack already applied';
        break;
      }
      case 'invoice.paid':
      case 'invoice.payment_failed': {
        const id = invoiceSubscription(event.data.object);
        if (id) result = await syncSubscription(stripe, db, id);
        break;
      }
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        result = await syncSubscription(stripe, db, (event.data.object as Stripe.Subscription).id);
        break;
    }
    console.log(`webhook ${event.type} ${event.id}: ${result}`);
    res.json({ received: true, result });
  } catch (error: any) {
    console.error(`webhook ${event.type} ${event.id} FAILED:`, error?.message);
    res.status(500).send('Internal Server Error');
  }
}
