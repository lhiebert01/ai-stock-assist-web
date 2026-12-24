import { useState, useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { supabase } from './supabase';
import { analysesLeft, withBalance, type AppUser, type Balance, type UserProfile } from './types/user';
import { fetchBalance } from './services/billing';
import { PACK_ANALYSES, PLAN_NAMES, PRICES, type PriceKey } from '../shared/plans.js';

import Navbar from './components/Navbar';
import MarketingLanding from './components/MarketingLanding';
import Auth from './components/Auth';
import StockAnalyzer from './components/StockAnalyzer';
import StockDiscovery from './components/StockDiscovery';
import WatchlistPage from './components/WatchlistPage';
import AnalysisHistory from './components/AnalysisHistory';
import Pricing from './components/Pricing';
import AdminDashboard from './components/AdminDashboard';
import LearnPage from './components/LearnPage';
import PrivacyPolicy from './components/PrivacyPolicy';
import TermsOfService from './components/TermsOfService';
import MetricsGuide from './components/MetricsGuide';
import SetNewPassword from './components/SetNewPassword';
import Footer from './components/Footer';
import { healthCheck } from './services/stockApi';
import { track, trackOnce } from './lib/analytics';

type View = 'landing' | 'analyzer' | 'discovery' | 'watchlist' | 'history' | 'pricing' | 'admin' | 'auth' | 'learn' | 'metrics' | 'privacy' | 'terms' | 'reset-password';

export default function App() {
  const [user, setUser] = useState<AppUser | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [view, setView] = useState<View>('landing');
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [analyzerInput, setAnalyzerInput] = useState('');
  const [paymentMessage, setPaymentMessage] = useState<string | null>(null);

  // ── Auth setup ──────────────────────────────────────────────
  useEffect(() => {
    const timeout = setTimeout(() => setIsAuthReady(true), 3000);

    // Don't await profile load inside onAuthStateChange — it causes deadlock
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        const meta = (session.user.user_metadata ?? {}) as Record<string, unknown>;
        const appUser: AppUser = {
          id: session.user.id,
          email: session.user.email || '',
          avatar_url: (meta.avatar_url as string) || (meta.picture as string) || null,
          full_name: (meta.full_name as string) || (meta.name as string) || null,
        };
        setUser(appUser);

        // PASSWORD_RECOVERY event → show "Set New Password" screen instead of auto-login
        if (_event === 'PASSWORD_RECOVERY') {
          console.log('[Auth] Password recovery detected — showing reset screen');
          setView('reset-password');
        } else {
          // Use functional update to read CURRENT view (not stale closure value)
          // Someone who signed in to buy goes back to the plans.
          const toPlans = sessionStorage.getItem('after_auth') === 'pricing';
          if (toPlans) sessionStorage.removeItem('after_auth');
          setView(curr => toPlans ? 'pricing' : (curr === 'auth' || curr === 'landing') ? 'analyzer' : curr);
        }

        // Load profile outside the lock — use setTimeout to break out of the callback
        setTimeout(() => loadProfile(appUser), 100);
      } else {
        setUser(null);
        setUserProfile(null);
        // Use functional update to read CURRENT view
        setView(curr => (curr !== 'landing' && curr !== 'pricing' && curr !== 'auth' && curr !== 'privacy' && curr !== 'terms' && curr !== 'learn' && curr !== 'metrics' && curr !== 'reset-password') ? 'landing' : curr);
      }
      setIsAuthReady(true);
    });

    // Warm up Render backend
    healthCheck();

    return () => {
      clearTimeout(timeout);
      subscription.unsubscribe();
    };
  }, []);

  // ── Profile loader ─────────────────────────────────────────
  async function loadProfile(appUser: AppUser): Promise<UserProfile | null> {
    let loaded: UserProfile | null = null;
    try {
      // Wait for auth token to settle before querying
      await new Promise(resolve => setTimeout(resolve, 500));
      console.log('[Profile] Loading profile for:', appUser.id, appUser.email);
      const { data: profile, error } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('id', appUser.id)
        .single();

      console.log('[Profile] Result:', { profile, error });

      if (error && error.code === 'PGRST116') {
        // No profile — create one
        console.log('[Profile] No profile found, creating one...');
        const isAdmin = appUser.email.toLowerCase() === 'lindsay.hiebert@gmail.com';
        const { data: newProfile, error: insertError } = await supabase.from('user_profiles').insert({
          id: appUser.id,
          email: appUser.email,
          username: appUser.full_name || appUser.email.split('@')[0],
          is_admin: isAdmin,
        }).select().single();
        console.log('[Profile] Insert result:', { newProfile, insertError });
        if (newProfile) {
          setUserProfile(newProfile);
          loaded = newProfile;
          // GOAL 1 — a profile row is created exactly once, on the first sign-in
          // of a brand-new account, for both Google and email paths.
          trackOnce('signup');
        }
      } else if (error) {
        console.error('[Profile] Unexpected error:', JSON.stringify(error));
      } else if (profile) {
        // The database works out what is usable now (monthly reset, ended plan).
        loaded = withBalance(profile, await fetchBalance());
        console.log('[Profile] Loaded successfully:', analysesLeft(loaded), 'analyses');
        setUserProfile(loaded);
      }
    } catch (err) {
      console.error('[Profile] Exception:', err);
    }
    return loaded;
  }

  // ── Navigation ─────────────────────────────────────────────
  // viewEpoch keys each section component so clicking a nav tab ALWAYS lands
  // on that section's root — including the active tab (standard tab
  // semantics: active-tab click resets the section's internal stack, e.g.
  // History detail → History list). One behavior for every tab.
  const [viewEpoch, setViewEpoch] = useState(0);

  const navigateTo = (newView: View) => {
    setView(newView);
    setViewEpoch((e) => e + 1);
    // Real route hashes (#history, #analyzer, …) so the URL reflects the
    // actual view (no stale in-page anchors like #cash-flow) and browser
    // back/forward traverse views correctly.
    const target = newView === 'landing' ? '' : `#${newView}`;
    if (window.location.hash !== target) {
      window.location.hash = target;
    }
    window.scrollTo(0, 0);
  };

  // Browser back/forward + hash deep links (#history/{id} handled inside
  // AnalysisHistory; the section part routes here). Unknown hashes (in-page
  // guide anchors like #choosing-a-lens) are left alone.
  useEffect(() => {
    const sections: View[] = ['landing', 'analyzer', 'discovery', 'watchlist', 'history', 'pricing', 'learn', 'metrics', 'privacy', 'terms'];
    // /pricing is a shareable address; inside the app the view is #pricing.
    if (window.location.pathname === '/pricing') window.history.replaceState({}, '', `/${window.location.search}#pricing`);
    const onHash = () => {
      const name = window.location.hash.slice(1).split('/')[0];
      const section = (name === 'payments' ? 'pricing' : name) as View; // older links
      if (section && sections.includes(section)) {
        setView((curr) => {
          if (curr !== section) {
            setViewEpoch((e) => e + 1);
            window.scrollTo(0, 0);
          }
          return section;
        });
      }
    };
    window.addEventListener('hashchange', onHash);
    onHash(); // honor a #section hash on first load
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setUserProfile(null);
    setView('landing');
  };

  const handleDiscoveryAnalyze = (tickers: string) => {
    setAnalyzerInput(tickers);
    navigateTo('analyzer');
  };

  const deductCredits = async (count: number = 1, balance: Balance | null = null) => {
    // Credits are charged ONLY by the backend, with the server key (ai-stock-render
    // api/lib/credits.py). The browser never writes credits: signed-in users have no
    // UPDATE privilege on credits_remaining (migration 20261122_credits_server_only).
    // Here we only sync local state and record analytics.
    const firstRun = (userProfile?.analyses_total_lifetime || 0) === 0;
    if (balance) {
      setUserProfile(prev => prev ? {
        ...withBalance(prev, balance),
        analyses_total_lifetime: (prev.analyses_total_lifetime || 0) + count,
      } : null);
    } else if (user) {
      // Server did not report a balance (enforcement off/unreachable): re-read the
      // profile rather than writing a balance from the browser.
      await loadProfile(user);
    }
    // GOAL 2 — activation: zero lifetime analyses before this run means it was the first.
    if (firstRun) trackOnce('first_analysis_run', { stocks: count });
    track('analysis_run', { stocks: count });
  };

  // ── Payment callback handling ──────────────────────────────
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('session_id');

    // Only process payment callback once user is authenticated
    if (sessionId && user) {
      // Clear URL params now that we have the user
      window.history.replaceState({}, '', '/');
      // GOAL 3 — Stripe returned the buyer here with a session_id, and the URL is
      // stripped immediately after, so this fires once per completed checkout.
      track('purchase');
      const bought = params.get('bought') as PriceKey | null;
      const before = Number(sessionStorage.getItem('credits_before') ?? 'NaN');
      setPaymentMessage('Thank you. Adding your purchase to your account...');
      setView('analyzer');
      void (async () => {
        // Say it arrived only once the account shows it.
        const plan = bought && PRICES[bought]?.plan;
        for (let i = 0; i < 12; i++) {
          const p = await loadProfile(user);
          if (plan ? p?.active_plan === plan : p && p.credits_remaining > before) {
            setPaymentMessage(plan
              ? `Your ${PLAN_NAMES[plan]} plan is on. You have ${analysesLeft(p)} analyses available.`
              : `Your ${PACK_ANALYSES} analyses are on your account. You have ${analysesLeft(p)} available.`);
            setTimeout(() => setPaymentMessage(null), 10000);
            return;
          }
          await new Promise((r) => setTimeout(r, 2000));
        }
        setPaymentMessage('Your payment was received. If your new balance is not showing yet, refresh this page in a minute.');
      })();
    }
  }, [user]);

  // ── Deep-link: open a public view directly from ?view= (e.g. /?view=learn) ──
  // Lets us share one URL straight to the Learn page / series or the Metrics Guide.
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('view');
    const deepLinkable: View[] = ['learn', 'metrics', 'privacy', 'terms'];
    if (requested && deepLinkable.includes(requested as View)) {
      setView(requested as View);
    }
  }, []);

  // ── Loading ────────────────────────────────────────────────
  if (!isAuthReady) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-8 h-8 animate-spin text-[var(--color-accent)] mx-auto mb-3" />
          <p className="text-sm text-[var(--color-text-muted)]">Loading...</p>
        </div>
      </div>
    );
  }

  // ── Render ─────────────────────────────────────────────────
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar
        user={user}
        userProfile={userProfile}
        view={view}
        onNavigate={navigateTo}
        onLogout={handleLogout}
      />

      <main className="flex-1">
        {view === 'landing' && (
          <MarketingLanding
            onGetStarted={() => navigateTo(user ? 'analyzer' : 'auth')}
            onSeePlans={() => navigateTo('pricing')}
          />
        )}

        {view === 'auth' && !user && (
          <Auth
            onAuthSuccess={() => {}}
            onBack={() => navigateTo('landing')}
          />
        )}

        {view === 'reset-password' && user && (
          <SetNewPassword onSuccess={() => navigateTo('analyzer')} />
        )}

        {paymentMessage && (
          <div className="max-w-3xl mx-auto mt-4 px-4">
            <div className="px-4 py-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-400 text-sm font-medium text-center">
              {paymentMessage}
            </div>
          </div>
        )}

        {view === 'analyzer' && user && (
          <StockAnalyzer
            key={`${analyzerInput}-${viewEpoch}`}
            userId={user.id}
            userProfile={userProfile}
            onCreditsUsed={deductCredits}
            onSeePlans={() => navigateTo('pricing')}
            initialTickers={analyzerInput}
          />
        )}

        {view === 'discovery' && user && (
          <StockDiscovery key={viewEpoch} onAnalyze={handleDiscoveryAnalyze} />
        )}

        {view === 'watchlist' && user && (
          <WatchlistPage key={viewEpoch} userId={user.id} onAnalyze={handleDiscoveryAnalyze} />
        )}

        {view === 'history' && user && (
          <AnalysisHistory key={viewEpoch} user={user} onReanalyze={handleDiscoveryAnalyze} />
        )}

        {view === 'pricing' && (
          <Pricing
            user={user}
            userProfile={userProfile}
            onAuthRequired={() => { sessionStorage.setItem('after_auth', 'pricing'); navigateTo('auth'); }}
            onAnalyze={() => navigateTo('analyzer')}
          />
        )}

        {view === 'admin' && user && userProfile?.is_admin && (
          <AdminDashboard />
        )}

        {view === 'learn' && (
          <LearnPage
            userProfile={userProfile}
            onNavigateMetrics={() => navigateTo('metrics')}
          />
        )}

        {/* Metrics Guide is public education content — no auth gate, so the
            ?view=metrics deep link works for logged-out visitors too. */}
        {view === 'metrics' && (
          <MetricsGuide onBack={() => navigateTo('learn')} />
        )}

        {view === 'privacy' && (
          <PrivacyPolicy onBack={() => navigateTo('landing')} />
        )}

        {view === 'terms' && (
          <TermsOfService onBack={() => navigateTo('landing')} />
        )}
      </main>

      <Footer onNavigate={navigateTo} />
    </div>
  );
}
