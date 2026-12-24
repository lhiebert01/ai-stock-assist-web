import type { VercelRequest, VercelResponse } from '@vercel/node';
import { APP } from '../shared/plans.js';
import { getDb, getStripe, must, requireUser, returnOrigin } from './_lib/billing.js';

/** A link to the Stripe billing page: upgrade, downgrade, cancel, change card, see invoices. */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const stripe = getStripe();
  const db = getDb();
  if (!stripe || !db) return res.status(500).json({ error: 'Payments are not configured' });

  try {
    const user = await requireUser(req, db);
    if (!user) return res.status(401).json({ error: 'Please sign in to continue.' });
    const profile = await must(db.from('user_profiles').select('stripe_customer_id').eq('id', user.id).single());
    if (!profile?.stripe_customer_id) return res.status(404).json({ error: 'There is no billing record on this account.' });

    // The Stripe account is shared by several apps, each with its own portal settings.
    const { data } = await stripe.billingPortal.configurations.list({ active: true, limit: 100 });
    const configuration = data.find((c) => c.metadata?.app === APP)?.id;
    if (!configuration) throw new Error('no billing portal configuration for this app');

    const session = await stripe.billingPortal.sessions.create({
      customer: profile.stripe_customer_id,
      configuration,
      return_url: `${returnOrigin(req)}/#pricing`,
    });
    res.json({ url: session.url });
  } catch (error: any) {
    console.error('Billing portal error:', error?.message);
    res.status(500).json({ error: 'The billing page could not be opened. Please try again.' });
  }
}
