import { supabase } from '../supabase';
import type { AIRecommendation, FullHistoryEntry, Methodology, StockSnapshot } from '../types/stock';
import { getComparativeAnalysis, getRecommendation } from './stockApi';

export interface WriteUp {
  comparative: string | null;
  plain: string | null;
  recs: Record<string, AIRecommendation>;
}

/** The written half of a report, for a new analysis and for a re-run at a new
 * price alike. `onProgress` lets a page show each part as it arrives. */
export async function writeUp(
  snapshots: StockSnapshot[],
  methodology: Methodology,
  compare: boolean,
  onStep: (text: string) => void,
  onProgress: (soFar: WriteUp) => void = () => {},
): Promise<WriteUp> {
  const out: WriteUp = { comparative: null, plain: null, recs: {} };
  // One company: no comparison, and a Bottom Line in a single-stock voice.
  if (snapshots.length < 2 || compare) {
    onStep(snapshots.length >= 2 ? 'Generating comparative analysis...' : 'Writing the Bottom Line...');
    const comp = await getComparativeAnalysis(snapshots, methodology);
    out.comparative = comp.analysis || null;
    out.plain = comp.plain_summary || null;
    onProgress({ ...out });
  }
  // Recommendations are STANDALONE: a rating depends only on the company's own
  // figures, never on which peers it was run with.
  onStep('Generating AI recommendations...');
  for (const snap of snapshots) {
    let rec: AIRecommendation;
    try {
      rec = await getRecommendation(snap, methodology);
    } catch {
      rec = { rating: 'ERROR', text: 'Failed to generate recommendation', has_recommendation: false };
    }
    out.recs = { ...out.recs, [snap.ticker]: rec };
    onProgress({ ...out });
  }
  return out;
}

/** Save to History. Null when it could not be saved: Supabase returns errors
 * rather than throwing, and a silent failure here once hid a broken save for
 * five days, so callers must tell the user. */
export async function saveReport(
  userId: string, methodology: Methodology, snapshots: StockSnapshot[], w: WriteUp,
): Promise<FullHistoryEntry | null> {
  try {
    const { data, error } = await supabase.from('analysis_history').insert({
      user_id: userId,
      tickers: snapshots.map((s) => s.ticker),
      methodology,
      snapshots,
      recommendation: w.recs,
      comparative_analysis: w.comparative,
      plain_summary: w.plain,
    }).select('*').single();
    if (error) console.error('[History] Failed to save:', error.message);
    return error ? null : (data as FullHistoryEntry);
  } catch (err) {
    console.error('[History] Failed to save:', err);
    return null;
  }
}
