import { useState } from 'react';
import { motion } from 'motion/react';
import {
  BookOpen, ExternalLink, Shield, TrendingUp, CheckCircle2, Sparkles, Newspaper, Mail,
} from 'lucide-react';
import type { UserProfile } from '../types/user';
import { METRICS } from '../lib/metricsDictionary';

// In-place Substack email capture — pre-fills the address on Substack's subscribe page
// so the reader lands one click from confirmation instead of bouncing to a cold homepage.
function SubstackSubscribe() {
  const [email, setEmail] = useState('');
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const base = 'https://lindsayhiebert.substack.com/subscribe';
    const url = email.trim()
      ? `${base}?email=${encodeURIComponent(email.trim())}`
      : base;
    window.open(url, '_blank', 'noopener,noreferrer');
  };
  return (
    <div className="max-w-xl mx-auto bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-2xl p-6 sm:p-8 text-center">
      <div className="flex items-center justify-center gap-2 mb-2">
        <BookOpen className="w-5 h-5 text-[var(--color-accent)]" />
        <h3 className="text-lg font-bold">Get every episode in your inbox</h3>
      </div>
      <p className="text-sm text-[var(--color-text-secondary)] mb-5">
        Free. New lessons in the <span className="font-semibold">Investing in the Intelligence Era</span> series, plus the why behind every number.
      </p>
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Mail className="w-4 h-4 text-[var(--color-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@email.com"
            className="w-full pl-9 pr-3 py-3 rounded-xl bg-[var(--color-surface-3)] border border-[var(--color-border)] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:outline-none focus:border-[var(--color-accent)]/50"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-[var(--color-accent)] text-black font-bold rounded-xl hover:opacity-90 transition-all whitespace-nowrap"
        >
          Subscribe Free
          <ExternalLink className="w-4 h-4" />
        </button>
      </form>
      <p className="text-xs text-[var(--color-text-muted)] mt-3">
        No spam. Unsubscribe anytime. Opens Substack to confirm.
      </p>
    </div>
  );
}

// The evergreen "why now" entry point — read this first.
const startHere = {
  emoji: '🌍',
  title: 'The New Investing Reality: Why Better Stock Intelligence Matters More Than Ever',
  hook: 'Markets now swing on politics, oil shocks, inflation fears, and sentiment faster than investors can react. Learn why disciplined, AI-powered analysis is no longer optional — it\'s essential.',
  url: 'https://lindsayhiebert.substack.com/p/the-new-investing-reality-why-better',
  date: 'Mar 29, 2026',
  tag: 'Start Here',
};

// The relaunch announcement — the segue from "600 books" to "one app."
const segueArticle = {
  emoji: '📚',
  title: 'The Library Is Now an App',
  hook: 'After 600 books on investing, I built the tool I always wished existed — Graham, Buffett, and Munger in your pocket, ready to test any stock in 30 seconds.',
  url: 'https://lindsayhiebert.substack.com/p/the-library-is-now-an-app',
  date: 'May 21, 2026',
  tag: 'Relaunch',
};

const blogEpisodes = [
  { ep: 0, emoji: '💎', title: 'The Diamond in the Brook', hook: 'The "acres of diamonds" parable — investment opportunities are already in public markets.', url: 'https://lindsayhiebert.substack.com/p/episode-0-the-diamond-in-the-brook' },
  { ep: 1, emoji: '🎰', title: 'Gambling vs Investing', hook: 'Why "AI is the future" isn\'t an investment thesis. Learn Benjamin Graham\'s 5 criteria.', url: 'https://lindsayhiebert.substack.com/p/episode-1-the-difference-between' },
  { ep: 2, emoji: '💰', title: 'Cash Doesn\'t Lie', hook: 'How a 35% earnings surprise fooled millions — and why cash flow saves your financial future.', url: 'https://lindsayhiebert.substack.com/p/episode-2-cash-doesnt-lie' },
  { ep: 3, emoji: '🚗', title: 'The $100 Honda', hook: 'Share price means nothing alone — learn why Price-to-Free-Cash-Flow reveals true value.', url: 'https://lindsayhiebert.substack.com/p/episode-3-the-100-honda' },
  { ep: 4, emoji: '🐺', title: 'The Boy Who Cried Wolf', hook: '22% earnings growth sounds amazing — until you check the OCF/NI ratio. Spot creative accounting.', url: 'https://lindsayhiebert.substack.com/p/22-earnings-growth-so-why-didnt-the' },
  { ep: 5, emoji: '🪤', title: 'The Trap', hook: 'A 12% dividend looks like a golden goose — until you check the payout ratio. Tell a real Dividend King from a doomed imposter.', url: 'https://lindsayhiebert.substack.com/p/episode-5-the-trap' },
  { ep: 6, emoji: '🗺️', title: 'The Two Maps', hook: 'Wall Street says STRONG BUY, the value lens says SELL — and both can be right. Learn to read both maps and pick the one for your time horizon.', url: 'https://lindsayhiebert.substack.com/p/episode-6-the-two-maps' },
  { ep: 7, emoji: '🍎', title: 'The Three Apple Stands', hook: 'Three stocks look identical on price — until you check which one\'s earnings are actually backed by cash. A spreadsheet gives data; OCF/NI picks the winner.', url: 'https://lindsayhiebert.substack.com/p/episode-7-the-three-apple-stands' },
  { ep: 8, emoji: '✉️', title: 'The Sealed Envelope', hook: 'Bought on a tip and can\'t remember why? Save your thesis the day you buy — the Executive Summary writes the verdict and the FCF Yield, and one click seals it as a dated PDF you can reopen.', url: 'https://lindsayhiebert.substack.com/p/the-sealed-envelope' },
  { ep: 9, emoji: '🕵️', title: 'The Detective\'s Notebook', hook: 'Picking "by feel" for ten years isn\'t ten years of experience — it\'s one year, ten times. Keep a dated casebook of your calls (and demand ROE that\'s high every year, not just once).', url: 'https://lindsayhiebert.substack.com/p/episode-9-the-detectives-notebook' },
];

const grahamMetrics = [
  { name: 'P/E Ratio', benchmark: '< 15 (undervalued)' },
  { name: 'P/B Ratio', benchmark: '< 1.5 (asset value)' },
  { name: 'Current Ratio', benchmark: '> 2.0 (liquid)' },
  { name: 'Dividend History', benchmark: '20+ years consistent' },
  { name: 'Conservative value estimate (Graham formula)', benchmark: 'Price below it passes' },
];

const growthMetrics = [
  { name: 'FCF Yield', benchmark: '> 5% (strong cash generation)' },
  { name: 'P/FCF Ratio', benchmark: '< 20 (fairly priced)' },
  { name: 'OCF/NI Ratio', benchmark: '> 1.0 (quality earnings)' },
  { name: 'ROE', benchmark: '> 15% (efficient capital use)' },
  { name: 'Profit Margin', benchmark: '> 10% (keeps what it earns)' },
];

const ecosystem = [
  { name: 'AI Stock Assist', tagline: 'Wealthy', url: 'https://aistockassist.com', emoji: '📈' },
  { name: 'Neo-Aesop', tagline: 'Wise', url: 'https://neoaesop.com', emoji: '📚' },
  { name: 'HeroicVerse', tagline: 'Healthy', url: 'https://heroicverse.app', emoji: '🏋️' },
  { name: 'iAppreciateYou', tagline: 'Positivity', url: 'https://affirm.neoaesop.com', emoji: '🙏' },
];

interface LearnPageProps {
  userProfile?: UserProfile | null;
  onNavigateMetrics?: () => void;
}

// Full-width article card shared by the "Start Here" and segue sections.
function FeatureCard({ article }: { article: typeof startHere }) {
  return (
    <motion.a
      href={article.url}
      target="_blank"
      rel="noopener noreferrer"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -2 }}
      className="group block bg-gradient-to-r from-[var(--color-surface-2)] to-[var(--color-surface-1)] border border-[var(--color-accent)]/20 rounded-2xl p-6 sm:p-8 hover:border-[var(--color-accent)]/40 transition-all"
    >
      <div className="flex items-start gap-4">
        <span className="text-3xl shrink-0">{article.emoji}</span>
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <span className="px-2 py-0.5 bg-[var(--color-accent)]/15 border border-[var(--color-accent)]/25 rounded text-[10px] font-bold text-[var(--color-accent)] uppercase tracking-wider">
              {article.tag}
            </span>
            <span className="text-xs text-[var(--color-text-muted)]">{article.date}</span>
          </div>
          <h3 className="text-lg font-bold mb-2 group-hover:text-[var(--color-accent)] transition-colors leading-snug">
            {article.title}
          </h3>
          <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed mb-3">
            {article.hook}
          </p>
          <div className="flex items-center gap-1 text-xs text-[var(--color-accent)] font-medium">
            Read on Substack <ExternalLink className="w-3 h-3" />
          </div>
        </div>
      </div>
    </motion.a>
  );
}

export default function LearnPage({ userProfile, onNavigateMetrics }: LearnPageProps) {
  void userProfile; // no longer gates anything — kept for prop compatibility
  return (
    <div className="relative max-w-6xl mx-auto px-4 sm:px-6 py-8">
      <div className="fixed inset-0 -z-10 pointer-events-none">
        <div className="absolute inset-0 bg-cover bg-center opacity-[0.06]" style={{ backgroundImage: "url('/hero-bg.jpg')" }} />
        <div className="absolute inset-0 bg-gradient-to-b from-[var(--color-surface-0)]/80 via-transparent to-[var(--color-surface-0)]" />
      </div>

      {/* Header */}
      <div className="text-center mb-12">
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--color-accent)]/10 border border-[var(--color-accent)]/20 text-sm text-[var(--color-accent)] font-medium mb-6">
          <BookOpen className="w-4 h-4" />
          Free Education
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold mb-4">Learn to Invest Smarter</h1>
        <p className="text-[var(--color-text-secondary)] text-lg max-w-xl mx-auto">
          Short, actionable lessons and reference guides — no jargon, no fluff.
        </p>
      </div>

      {/* Powered by frontier AI — capability + value blurb (D1: no provider names on visitor surfaces) */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-12 bg-gradient-to-r from-[var(--color-accent)]/10 to-purple-500/10 border border-[var(--color-accent)]/25 rounded-2xl p-6 sm:p-8"
      >
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 shrink-0 rounded-xl bg-[var(--color-accent)]/15 flex items-center justify-center">
            <Sparkles className="w-6 h-6 text-[var(--color-accent)]" />
          </div>
          <div>
            <h2 className="text-lg font-bold mb-2">
              Powered by <span className="text-[var(--color-accent)]">frontier AI</span>
            </h2>
            <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
              Frontier-level intelligence aimed at the unglamorous part of investing: the research. Every stock runs through two time-tested frameworks side by side — <span className="font-semibold text-[var(--color-text-primary)]">Graham Classic</span> and <span className="font-semibold text-[var(--color-text-primary)]">Growth &amp; Quality</span> — cross-checking valuation, cash-flow quality, and earnings integrity, with every figure taken from the company's own SEC filings and weighed at the share price you enter. Work that takes a careful investor dozens of hours — and hundreds across a full portfolio — now takes seconds, checked and correlated to sharpen decisions for value- <em>and</em> growth-minded investors. Through our series, <span className="font-semibold text-[var(--color-text-primary)]">Investing in the Intelligence Era</span>, we keep teaching the <em>why</em> behind every number — so novice and veteran investors alike grow <span className="font-semibold text-[var(--color-text-primary)]">wealthier and wiser</span>.
            </p>
          </div>
        </div>
      </motion.div>

      {/* Metrics Guide CTA — public education content. Gating this on
          credits_remaining > 0 locked out paying users who had spent their
          last credit, and hid SEO-worthy content from visitors. */}
      {onNavigateMetrics && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-12"
        >
          <button
            onClick={onNavigateMetrics}
            className="w-full group bg-gradient-to-r from-[var(--color-accent)]/10 to-purple-500/10 border border-[var(--color-accent)]/30 rounded-2xl p-6 sm:p-8 hover:border-[var(--color-accent)]/50 transition-all text-left"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-[var(--color-accent)]/15 flex items-center justify-center">
                  <BookOpen className="w-6 h-6 text-[var(--color-accent)]" />
                </div>
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="text-lg font-bold group-hover:text-[var(--color-accent)] transition-colors">Complete Metrics Guide</h3>
                    <span className="px-2 py-0.5 bg-[var(--color-accent)]/15 border border-[var(--color-accent)]/25 rounded text-[10px] font-bold text-[var(--color-accent)] uppercase tracking-wider flex items-center gap-1">
                      <Sparkles className="w-3 h-3" /> Pro
                    </span>
                  </div>
                  <p className="text-sm text-[var(--color-text-secondary)]">
                    {METRICS.length} metrics explained with formulas, benchmarks, red flags, and investment strategies
                  </p>
                </div>
              </div>
              <ExternalLink className="w-5 h-5 text-[var(--color-text-muted)] group-hover:text-[var(--color-accent)] transition-colors hidden sm:block" />
            </div>
          </button>
        </motion.div>
      )}

      {/* Start Here — the "why now" entry point */}
      <section className="mb-16">
        <h2 className="text-xl font-bold mb-6 flex items-center gap-2">
          <Newspaper className="w-5 h-5 text-[var(--color-accent)]" />
          Start Here
        </h2>
        <FeatureCard article={startHere} />
      </section>

      {/* Blog Episodes — the story-driven teaching arc */}
      <section className="mb-16">
        <div className="mb-6">
          <h2 className="text-xl font-bold mb-1">Learning to Invest in the Intelligence Era</h2>
          <p className="text-[var(--color-text-secondary)] text-sm">
            A story-driven series — best read in order, starting with Episode 0.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {blogEpisodes.map((ep, i) => (
            <motion.a
              key={ep.ep}
              href={ep.url}
              target="_blank"
              rel="noopener noreferrer"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.06 }}
              whileHover={{ y: -4 }}
              className="group bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-2xl p-6 hover:border-[var(--color-accent)]/30 transition-all"
            >
              <div className="flex items-center gap-3 mb-3">
                <span className="text-2xl">{ep.emoji}</span>
                <span className="text-xs font-bold text-[var(--color-text-muted)] uppercase tracking-wider">Ep {ep.ep}</span>
              </div>
              <h3 className="text-base font-bold mb-1.5 group-hover:text-[var(--color-accent)] transition-colors">{ep.title}</h3>
              <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">{ep.hook}</p>
              <div className="mt-3 flex items-center gap-1 text-xs text-[var(--color-accent)] font-medium">
                Read on Substack <ExternalLink className="w-3 h-3" />
              </div>
            </motion.a>
          ))}
        </div>
        <div className="mt-10">
          <SubstackSubscribe />
        </div>
      </section>

      {/* Segue: the series leads into the app itself */}
      <section className="mb-16">
        <p className="text-center text-sm text-[var(--color-text-muted)] mb-6">
          Where the series' lessons meet the tool that puts it in your pocket.
        </p>
        <FeatureCard article={segueArticle} />
      </section>

      {/* Methodology Deep-Dive */}
      <section className="mb-16">
        <h2 className="text-xl font-bold mb-2">Two Investment Frameworks</h2>
        <p className="text-[var(--color-text-secondary)] text-sm mb-6">
          Choose the methodology that matches your investing style.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Graham Value */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            className="bg-[var(--color-surface-2)] border border-blue-500/30 rounded-2xl p-8"
          >
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-xl bg-blue-500/15 flex items-center justify-center">
                <Shield className="w-5 h-5 text-blue-400" />
              </div>
              <h3 className="text-lg font-bold">Graham Classic</h3>
            </div>
            <p className="text-xs text-blue-400 font-medium mb-5">Best for: Conservative, long-term value investors</p>
            <ul className="space-y-3">
              {grahamMetrics.map((m) => (
                <li key={m.name} className="flex items-start gap-2 text-sm">
                  <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                  <span>
                    <span className="font-semibold text-[var(--color-text-primary)]">{m.name}</span>
                    {' '}
                    <span className="text-[var(--color-text-muted)]">— {m.benchmark}</span>
                  </span>
                </li>
              ))}
            </ul>
          </motion.div>

          {/* Growth & Quality */}
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            className="bg-[var(--color-surface-2)] border border-[var(--color-accent)]/30 rounded-2xl p-8"
          >
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-xl bg-[var(--color-accent)]/15 flex items-center justify-center">
                <TrendingUp className="w-5 h-5 text-[var(--color-accent)]" />
              </div>
              <h3 className="text-lg font-bold">Growth & Quality</h3>
            </div>
            <p className="text-xs text-[var(--color-accent)] font-medium mb-5">Best for: Growth-oriented investors focused on cash flow</p>
            <ul className="space-y-3">
              {growthMetrics.map((m) => (
                <li key={m.name} className="flex items-start gap-2 text-sm">
                  <CheckCircle2 className="w-4 h-4 text-[var(--color-accent)] shrink-0 mt-0.5" />
                  <span>
                    <span className="font-semibold text-[var(--color-text-primary)]">{m.name}</span>
                    {' '}
                    <span className="text-[var(--color-text-muted)]">— {m.benchmark}</span>
                  </span>
                </li>
              ))}
            </ul>
          </motion.div>
        </div>
      </section>

      {/* Ecosystem */}
      <section>
        <h2 className="text-xl font-bold mb-2">AI for Good — Making Every Person Smarter</h2>
        <p className="text-[var(--color-text-secondary)] text-sm mb-6">
          A family of AI apps designed to make you wealthier, wiser, healthier, and more positive.
        </p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 max-w-3xl mx-auto mb-8">
          {ecosystem.map((app, i) => (
            <motion.a
              key={app.name}
              href={app.url}
              target="_blank"
              rel="noopener noreferrer"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.06 }}
              whileHover={{ y: -4 }}
              className="group bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-2xl p-5 text-center hover:border-[var(--color-accent)]/30 transition-all"
            >
              <span className="text-3xl block mb-2">{app.emoji}</span>
              <h3 className="text-sm font-bold mb-0.5 group-hover:text-[var(--color-accent)] transition-colors">{app.name}</h3>
              <p className="text-xs text-[var(--color-text-muted)]">{app.tagline}</p>
            </motion.a>
          ))}
        </div>
        <div className="flex items-center justify-center gap-4">
          <a href="https://twitter.com/intent/tweet?text=Check%20out%20AI%20Stock%20Assist%20%E2%80%94%20AI-powered%20stock%20analysis%20in%20seconds!&url=https://aistockassist.com" target="_blank" rel="noopener noreferrer" className="px-4 py-2 bg-[var(--color-surface-3)] border border-[var(--color-border)] rounded-lg text-xs font-medium text-[var(--color-text-secondary)] hover:text-white hover:border-[var(--color-accent)]/30 transition-all">
            Share on Twitter
          </a>
          <a href="https://www.linkedin.com/sharing/share-offsite/?url=https://aistockassist.com" target="_blank" rel="noopener noreferrer" className="px-4 py-2 bg-[var(--color-surface-3)] border border-[var(--color-border)] rounded-lg text-xs font-medium text-[var(--color-text-secondary)] hover:text-white hover:border-[var(--color-accent)]/30 transition-all">
            Share on LinkedIn
          </a>
          <a href="https://www.facebook.com/sharer/sharer.php?u=https://aistockassist.com" target="_blank" rel="noopener noreferrer" className="px-4 py-2 bg-[var(--color-surface-3)] border border-[var(--color-border)] rounded-lg text-xs font-medium text-[var(--color-text-secondary)] hover:text-white hover:border-[var(--color-accent)]/30 transition-all">
            Share on Facebook
          </a>
        </div>
      </section>
    </div>
  );
}
