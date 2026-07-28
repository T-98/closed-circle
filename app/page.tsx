'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DEMO_MODE, getUser, myProfile, seatStats, signIn, Provider } from '@/lib/data';
import { SeatStats } from '@/lib/types';
import { IconRealness, ProviderIcon, ReactionIcon } from '@/components/Icon';

const PROVIDERS: { id: Provider; label: string }[] = [
  { id: 'google', label: 'Continue with Google' },
  { id: 'apple', label: 'Continue with Apple' },
  { id: 'twitter', label: 'Continue with X' },
  { id: 'linkedin_oidc', label: 'Continue with LinkedIn' },
];

export default function Landing() {
  const [seats, setSeats] = useState<SeatStats>({ claimed: 41, total: 500 });
  const router = useRouter();

  useEffect(() => {
    void seatStats().then(setSeats);
    void getUser().then(async (u) => {
      if (u && (await myProfile())) router.replace('/feed');
    });
  }, [router]);

  const pct = Math.min(100, Math.round((seats.claimed / seats.total) * 100));

  return (
    <>
      <header className="nav">
        <div className="nav-inner">
          <span className="nav-logo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/logo.svg" alt="" width={28} height={28} />
            closed circle
          </span>
          <span className="nav-seat">pilot · <b>{seats.total - seats.claimed}</b> seats left</span>
        </div>
      </header>

      {/* ================= HERO ================= */}
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <div className="hero-badge"><span className="dot" /> invite-only · {seats.total} seats · realness is earned</div>
            <h1>Say what you&rsquo;ll do. Show that you did. That&rsquo;s the whole app.</h1>
            <p className="sub">
              Closed Circle is where founders tell the truth about the day and get held to their
              word. <strong>Every kind of founder</strong> — the bakery, the clinic, the fund, the
              farm, the studio, the SaaS. Pledge in public, deliver proof before it expires, and
              the circle rates your <strong>realness</strong>. No clout to chase. No audience to
              perform for. Just people who&rsquo;ve carried the same weight, watching you carry yours.
            </p>

            <div className="auth-card" id="join">
              <h3>Take your seat</h3>
              <p className="hint">You&rsquo;ll need an invite code from a member after sign-in.</p>
              <div className="auth-providers">
                {PROVIDERS.map((p) => (
                  <button key={p.id} className="btn-provider" onClick={() => void signIn(p.id)}>
                    <ProviderIcon provider={p.id} />
                    {p.label}
                  </button>
                ))}
              </div>
              <p className="auth-foot">
                {DEMO_MODE ? 'demo mode · any provider signs you into a seeded circle' : 'we store your name and avatar. nothing else. no feed algorithm, no ads, ever.'}
              </p>
            </div>

            <div className="seat-meter">
              <div className="row"><span>seats claimed</span><b>{seats.claimed} / {seats.total}</b></div>
              <div className="seat-bar"><i style={{ width: `${Math.max(2, pct)}%` }} /></div>
            </div>
          </div>

          <div className="hero-art">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/hero-circle.svg" alt="A closed circle of twelve seats around a table labeled 'the table — no clout, no pitch', ringed by a dashed invite-only boundary" />
          </div>
        </div>
      </section>

      {/* ================= REALNESS ================= */}
      <section className="section">
        <div className="container">
          <div className="section-eyebrow">The Realness System</div>
          <h2>Accountability with a score attached.</h2>
          <p className="lead">
            Realness is the number next to your name. You can&rsquo;t buy it, post your way to it, or
            network it up. There is exactly one way to earn it: do the thing you said you&rsquo;d do,
            in front of people who checked.
          </p>

          <div className="realness-grid">
            <ol className="realness-steps">
              <li>
                <span className="step-n">01</span>
                <div>
                  <h3>Pledge it, in public</h3>
                  <p>A pledge is a post with a deadline you set. &ldquo;Second location lease signed by Friday.&rdquo; &ldquo;Ten customer calls before Sunday.&rdquo; The moment you post it, the circle is watching the clock with you.</p>
                </div>
              </li>
              <li>
                <span className="step-n">02</span>
                <div>
                  <h3>The circle checks you</h3>
                  <p>Any member can run a <strong>realness check</strong> on your open pledge — a public &ldquo;show us.&rdquo; Checks stack on the card. Telling one person your plan is easy to forget; being checked by four founders isn&rsquo;t.</p>
                </div>
              </li>
              <li>
                <span className="step-n">03</span>
                <div>
                  <h3>Deliver the receipts</h3>
                  <p>Before your deadline, post proof — words, photos, whatever shows the work. The circle judges it: <strong>Real</strong> is +1 realness. <strong>Not it</strong> is −1. Your score is other founders&rsquo; verdicts, nothing else.</p>
                </div>
              </li>
              <li>
                <span className="step-n">04</span>
                <div>
                  <h3>Miss it, and it costs you</h3>
                  <p>No proof before expiry: the pledge lapses and drains <strong>−5 realness</strong>, automatically. Yes, your score can go negative. Your profile will say <strong className="pre-rev">pre-revenue</strong>. Everyone will know what it means.</p>
                </div>
              </li>
            </ol>

            {/* live-styled mock of an actual pledge card */}
            <div className="realness-demo" aria-hidden="true">
              <article className="post">
                <div className="post-head">
                  <div className="avatar">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/assets/avatar-a3.svg" alt="" />
                  </div>
                  <div className="post-who">
                    <div className="post-name">Rosa Delgado</div>
                    <div className="post-meta">
                      <span>Founder · Third Wave Bakery</span>
                      <span>·</span>
                      <span className="seat">seat 118</span>
                      <span>·</span>
                      <span className="meta-realness"><IconRealness size={11} /> 17</span>
                    </div>
                  </div>
                </div>
                <div className="pledge-strip s-open">
                  <IconRealness />
                  <span className="ps-kind">pledge</span>
                  <span className="ps-dot">·</span>
                  <span className="ps-time">2d 6h left</span>
                  <span className="ps-checks">4 checking</span>
                </div>
                <div className="post-body">
                  PLEDGE: lease signed on the second location by Friday — or I tell you all exactly why I flinched.
                </div>
                <div className="post-foot">
                  <div className="react-row">
                    <span className="react-chip on"><ReactionIcon kind="respect" /><span className="rc-n">6</span></span>
                    <span className="react-chip on k-real"><ReactionIcon kind="real" /><span className="rc-n">3</span></span>
                    <span className="react-chip on k-ship"><ReactionIcon kind="ship" /><span className="rc-n">2</span></span>
                  </div>
                  <span className="comment-toggle" style={{ pointerEvents: 'none' }}>2 comments</span>
                </div>
              </article>
              <div className="demo-outcomes">
                <div className="outcome good"><IconRealness /> proof delivered → circle verdicts → <b>+realness</b></div>
                <div className="outcome bad">deadline missed → lapsed → <b>−5</b> · negative score reads <b>&ldquo;pre-revenue&rdquo;</b></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================= WHY ================= */}
      <section className="section">
        <div className="container">
          <div className="section-eyebrow">Why this exists</div>
          <h2>The real truths of being a founder need a room.</h2>
          <p className="lead">
            Building alone is the #1 reason founders lose momentum — and LinkedIn is a marketing
            game where everyone is fine and everything is up-and-to-the-right. This is the other
            room: friends and mentors who are founders or have been, the end-of-day table where you
            say how it actually went. Three rules hold it together.
          </p>
          <div className="principles">
            <div className="principle">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/assets/icon-nomask.svg" alt="" />
              <h3>Raw footage only</h3>
              <p>The churn week, the flinch, the lease you almost didn&rsquo;t sign. Text and images, no reposts, no reach metrics. The hard-truth post is worth more here than the highlight reel, and everyone knows it.</p>
            </div>
            <div className="principle">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/assets/icon-ledger.svg" alt="" />
              <h3>Your word has a score</h3>
              <p>Pledges, realness checks, receipts, and a realness rating on every profile. Telling 500 founders you&rsquo;ll do a thing is the strongest forcing function ever built. We just wrote it down.</p>
            </div>
            <div className="principle">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/assets/icon-circle.svg" alt="" />
              <h3>The circle is closed</h3>
              <p>500 seats, invite-only, every member vouched for by another — restaurateurs, builders, clinicians, creators. When the seats are gone, the door closes. Small enough that your word matters.</p>
            </div>
          </div>

          <div className="landing-cta">
            <h3>{seats.total - seats.claimed} seats left in the pilot.</h3>
            <p>When they&rsquo;re gone, the door closes. Bring your realness.</p>
            <a className="btn btn-primary" href="#join">Take your seat</a>
          </div>
        </div>
      </section>

      <footer className="footer">
        <div className="footer-inner">
          <div className="copy">© 2026 Closed Circle · built by <a href="https://divyanshkhare.com">Divyansh Khare</a></div>
          <div className="copy">seat {String(seats.claimed).padStart(3, '0')} of {seats.total} was just taken</div>
        </div>
      </footer>
    </>
  );
}
