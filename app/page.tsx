'use client';
/* Landing — sell a $0 product to a skeptical founder in five seconds.
   Hero + the door, four acts with live component demos, house rules, CTA. */
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DEMO_MODE, getUser, myProfile, seatStats, signIn } from '@/lib/data';
import { SeatStats } from '@/lib/types';
import { Seal } from '@/components/Seal';
import RoomPreview from '@/components/RoomPreview';
import { IconEye, IconRealness } from '@/components/Icon';

const RULES = [
  { t: 'Raw footage only', p: 'Proof is what happened, not what it looked like. Nobody here is impressed by a render.' },
  { t: 'Your word has a score', p: 'Realness moves through verdicts and lapses. There is no other input. There will never be one.' },
  { t: 'What’s said here stays here', p: 'No public profiles, no share buttons, no screenshots of the room.' },
  { t: 'No follower counts, ever', p: 'Not hidden, not private — absent. The number on your avatar is whether you deliver.' },
  { t: 'Roasting is sanctioned', p: 'Cap, Cope and Cooked sit next to Respect and Real. Friends do not only clap.' },
  { t: '500 seats', p: 'Then the door closes. Scarcity is not a growth tactic here, it is the only way the room stays honest.' },
];

export default function Landing() {
  const [seats, setSeats] = useState<SeatStats>({ claimed: 41, total: 500 });
  const router = useRouter();

  useEffect(() => {
    void seatStats().then(setSeats);
    void getUser().then(async (u) => {
      if (u) {
        const p = await myProfile();
        if (p?.seat_no) router.replace('/feed');
      }
    });
  }, [router]);

  const left = seats.total - seats.claimed;
  /* deterministic scatter for the door grid */
  const doorCells = useMemo(() => {
    const cells: ('claimed' | 'newest' | '')[] = Array.from({ length: 200 }, () => '');
    const n = Math.min(200, seats.claimed);
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    let placed = 0;
    /* fill mostly from the front with light scatter, newest last */
    for (let i = 0; i < 200 && placed < n; i++) {
      if (i < n * 0.7 || rnd() < 0.25) { cells[i] = 'claimed'; placed++; }
    }
    for (let i = 0; placed < n && i < 200; i++) {
      if (!cells[i]) { cells[i] = 'claimed'; placed++; }
    }
    const lastIdx = cells.lastIndexOf('claimed');
    if (lastIdx >= 0) cells[lastIdx] = 'newest';
    return cells;
  }, [seats.claimed]);

  function enter() { void signIn('google'); }

  return (
    <>
      <header className="nav">
        <div className="nav-inner">
          <span className="nav-logo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/logo.svg" alt="" width={26} height={26} />
            <span>closed circle</span>
          </span>
          <span className="nav-seat">pilot · <b>{left}</b> seats left</span>
        </div>
      </header>

      {/* ---------- hero ---------- */}
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <span className="hero-badge">invite-only · 500 seats · realness is earned</span>
            <h1>
              Say what you&rsquo;ll do.<br />
              Show that you did.<br />
              <span className="dim">We&rsquo;ll know which.</span>
            </h1>
            <p className="sub">
              Closed Circle is where founders tell the truth about the day and get held
              to their word. Pledge in public, deliver proof before it expires, and the
              circle rates your <strong>realness</strong>. No clout to chase. No audience
              to perform for. Just people who&rsquo;ve carried the same weight, watching
              you carry yours.
            </p>
            <div className="hero-ctas">
              <button className="btn btn-blue" onClick={enter}>Take your seat →</button>
              <a className="btn btn-secondary" href="#act-1">See the room</a>
            </div>
            <p className="hero-ticker"><b>seat {String(seats.claimed).padStart(3, '0')}</b> was just taken · recently</p>
          </div>

          {/* the door */}
          <div className="door" aria-label={`${seats.claimed} of ${seats.total} seats claimed`}>
            <div className="door-head">
              <span className="dh-l">the door</span>
              <span className="dh-r">{seats.claimed} / {seats.total} claimed</span>
            </div>
            <div className="door-grid">
              {doorCells.map((c, i) => <i key={i} className={c} />)}
            </div>
            <p className="door-foot">
              every filled square is a founder who put their word on the record.<br />
              when they&rsquo;re gone, the door closes.
            </p>
          </div>
        </div>
      </section>

      {/* ---------- act 1 · pledge ---------- */}
      <section className="act" id="act-1">
        <div className="container act-grid">
          <div>
            <div className="act-kicker"><span className="n">01</span><span style={{ color: 'var(--amber)' }}>pledge</span></div>
            <h2>Say it where it costs something.</h2>
            <p className="act-body">
              A deadline you pick yourself, in a room of people who will remember it.
              No draft, no scheduling, no audience to warm up.
            </p>
            <p className="act-note">the composer has two tabs. one of them starts a clock.</p>
          </div>
          <div className="act-demo">
            <div className="demo-tabs"><span>Post</span><span className="on">Pledge</span></div>
            <p className="demo-pledge-body">PLEDGE: pilot batch of 60 units ships Friday. Photos of the pallet or it didn&rsquo;t happen.</p>
            <div className="demo-chips">
              <span className="demo-chip amber">3d</span>
              <span className="demo-chip">fri 18:00</span>
              <span className="demo-count">2d 23h left</span>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- act 2 · check ---------- */}
      <section className="act band">
        <div className="container act-grid">
          <div>
            <div className="act-kicker"><span className="n">02</span><span style={{ color: 'var(--blue)' }}>check</span></div>
            <h2>Someone decides to watch.</h2>
            <p className="act-body">
              A realness check is not a like. It is a person saying: I am holding this.
              Their name is attached to your clock until it stops.
            </p>
            <p className="act-note">&ldquo;realness check — show us&rdquo;</p>
          </div>
          <div className="act-demo">
            <div className="demo-check-head">2 checking</div>
            <div className="demo-checker">
              <Seal realness={31} size={28} name="Sam Idowu" />
              <span><b>Sam Idowu</b><i>checked 3h ago</i></span>
            </div>
            <div className="demo-checker">
              <Seal realness={23} size={28} name="Ana Reyes" />
              <span><b>Ana Reyes</b><i>checked 1h ago</i></span>
            </div>
            <div className="demo-checkbtn"><IconEye size={13} /> realness check — show us</div>
          </div>
        </div>
      </section>

      {/* ---------- act 3 · proof ---------- */}
      <section className="act">
        <div className="container act-grid">
          <div>
            <div className="act-kicker"><span className="n">03</span><span style={{ color: 'var(--green)' }}>proof</span></div>
            <h2>The receipts, or the −5.</h2>
            <p className="act-body">
              Before the clock runs out you post what actually happened. Text, a photo,
              the ugly screenshot. Miss it and the record writes itself: minus five,
              automatically, forever.
            </p>
            <p className="act-note">raw footage only.</p>
          </div>
          <div className="act-demo">
            <div className="proof" style={{ margin: 0 }}>
              <div className="proof-top">
                <span className="proof-label"><IconRealness size={14} /> the receipts</span>
                <span className="proof-when">day 3 of 5 · 3 days shown</span>
              </div>
              <p className="proof-body">Sent Tuesday, three days early. Confirmation attached; the circle works.</p>
              <div className="proof-file" style={{ border: '1px solid var(--border)', borderRadius: 9, marginTop: 11 }}>
                pallet-friday.jpg · raw footage only
              </div>
              {/* No stamp here on purpose. Act 3 is showing your work; act 4 is
                  the ruling. Proof in hand with time left on the clock has not
                  concluded anything, and this page should not pretend it has. */}
              <div className="proof-provisional" style={{ marginTop: 12 }}>
                <span className="proof-tally">3 real · 0 not it</span>
                <span className="proof-settles">settles in 2d 4h</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- act 4 · verdict ---------- */}
      <section className="act band">
        <div className="container act-grid">
          <div>
            <div className="act-kicker"><span className="n">04</span><span style={{ color: 'var(--cap)' }}>verdict</span></div>
            <h2>The circle rules on it.</h2>
            <p className="act-body">
              Real, plus one. Not it, minus one. Realness cannot be bought, farmed or
              posted for — and it cannot be banked early. Verdicts land while the
              clock runs, but they are a tally, not a score. Nothing moves until
              your deadline passes and the pledge is finally settled.
            </p>
            <p className="act-note">below zero we call it pre-revenue. it is funnier when it is not you.</p>
          </div>
          <div className="act-demo">
            <div className="demo-check-head" style={{ color: 'var(--fg-ghost)' }}>the scoreboard</div>
            <div className="demo-scoreboard">
              <span className="demo-score"><Seal realness={31} size={46} showNum /><i style={{ color: 'var(--green)' }}>real</i></span>
              <span className="demo-score"><Seal realness={12} size={46} showNum /><i style={{ color: 'var(--amber)' }}>holding</i></span>
              <span className="demo-score"><Seal realness={0} size={46} showNum /><i>unproven</i></span>
              <span className="demo-score"><Seal realness={-3} size={46} showNum /><i style={{ color: 'var(--red)' }}>pre-revenue</i></span>
            </div>
            <p className="demo-note">the ring fills toward the next tier. it empties too.</p>
          </div>
        </div>
      </section>

      {/* ---------- the room, right now ---------- */}
      <section className="room">
        <div className="container room-head">
          <span className="kicker">the room, right now</span>
          <h2>This is what it looks like inside.</h2>
          <p>
            {left} seats are still open. Founders are already at the table — see what they're saying
          </p>
        </div>
        <RoomPreview />
        <p className="room-foot">no highlight reel. this is the whole feed.</p>
      </section>

      {/* ---------- house rules ---------- */}
      <section className="rules">
        <div className="container">
          <div className="rules-head">house rules</div>
          <div className="rules-grid">
            {RULES.map((r) => (
              <div className="rule" key={r.t}>
                <b>{r.t}</b>
                <p>{r.p}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- CTA ---------- */}
      <section className="cta">
        <div className="container">
          <div className="cta-kicker">{left} seats left</div>
          <h2>The circle keeps score.<br /><span className="dim">Nothing else does.</span></h2>
          <button className="btn btn-primary" onClick={enter}>Take your seat</button>
          {DEMO_MODE && (
            <p className="hero-ticker" style={{ marginTop: 18 }}>demo mode — the door opens without credentials.</p>
          )}
        </div>
      </section>

      <footer className="footer">
        <div className="footer-inner">
          <span className="copy">closed circle · pilot</span>
          <span className="copy">no followers. no feed algorithm you can game. no light mode.</span>
        </div>
      </footer>
    </>
  );
}
