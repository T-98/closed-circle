'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DEMO_MODE, getUser, myProfile, seatStats, signIn, Provider } from '@/lib/data';
import { SeatStats } from '@/lib/types';
import { ProviderIcon } from '@/components/Icon';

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
    // Already in? Go to the table.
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

      <section className="hero">
        <div className="container hero-grid">
          <div>
            <div className="hero-badge"><span className="dot" /> invite-only · {seats.total} seats · text &amp; images only</div>
            <h1>The table where founders say how it actually went.</h1>
            <p className="sub">
              Building in a silo is the #1 reason founders lose momentum. LinkedIn is a marketing
              game. Closed Circle is the other thing: an end-of-day room of
              <strong> founders and people who&rsquo;ve been founders</strong>, where you talk about the day,
              the doubt, and the hard cold truths — and nobody is performing, because there is no
              audience to perform for.
            </p>

            <div className="auth-card">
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

      <section className="section">
        <div className="container">
          <div className="section-eyebrow">Why this exists</div>
          <h2>No clout to chase. Nothing to pretend.</h2>
          <p className="lead">
            Think of the end of a real day: you sit down with friends and mentors who are or have
            been founders, and you tell the truth about it. That&rsquo;s the whole product. Three rules
            hold it together.
          </p>
          <div className="principles">
            <div className="principle">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/assets/icon-circle.svg" alt="" />
              <h3>The circle is closed</h3>
              <p>500 seats, invite-only, every member vouched for by another. When the seats are gone, the door closes. Small enough that your face is known and your word matters.</p>
            </div>
            <div className="principle">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/assets/icon-ledger.svg" alt="" />
              <h3>Accountability, not applause</h3>
              <p>Say what you&rsquo;ll do; the circle remembers. Telling forty founders you&rsquo;ll ship by Friday is a stronger forcing function than any OKR. Reactions here mean respect, not reach.</p>
            </div>
            <div className="principle">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/assets/icon-nomask.svg" alt="" />
              <h3>Raw footage only</h3>
              <p>Text and images. No reposts, no metrics dashboards, no audience-building. The churn post is worth more here than the $10k-MRR post, and everyone knows it.</p>
            </div>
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
