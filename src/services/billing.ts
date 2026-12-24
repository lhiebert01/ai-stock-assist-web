import { supabase } from '../supabase';
import type { Balance } from '../types/user';
import type { PriceKey } from '../../shared/plans.js';

async function post(path: string, body: object = {}): Promise<{ url: string }> {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.url) throw new Error(json.error || 'Something went wrong. Nothing was charged. Please try again.');
  return json;
}

/** Go to Stripe Checkout. The customer enters or confirms the card there. */
export async function startCheckout(item: PriceKey) {
  const { url } = await post('/api/create-checkout-session', { item });
  window.location.href = url;
}

/** Open the Stripe billing page in a new tab (opened before the request, or browsers block it). */
export async function openBilling() {
  const tab = window.open('', '_blank');
  try {
    const { url } = await post('/api/billing-portal');
    if (tab) {
      tab.opener = null;
      tab.location.href = url;
    } else {
      window.location.href = url;
    }
  } catch (e) {
    tab?.close();
    throw e;
  }
}

/** The signed-in user's balance, brought up to date by the database. */
export async function fetchBalance(): Promise<Balance | null> {
  const { data, error } = await supabase.rpc('my_balance');
  if (error) console.error('[Balance]', error.message);
  return error ? null : (data as Balance | null);
}
