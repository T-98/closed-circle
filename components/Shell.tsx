'use client';
/* The app shell: left rail (nav + identity + on-the-hook), center column,
   right rail (seat meter, most real, the tiers ladder). On mobile the left
   rail becomes a bottom tab bar. */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { DEMO_MODE, mintInvite, myInvite, myProfile, onNewNotification, postsByAuthor, seatStats, topRealness, unseenCount } from '@/lib/data';
import { MyInvite, Post, Profile, SeatStats, pledgeStatus, timeLeft } from '@/lib/types';
import { Seal, TIERS, tierOf } from './Seal';
import InviteCard from './InviteCard';
import PushCard from './PushCard';

const NAV = [
  { href: '/feed', label: 'Feed', accent: 'var(--blue)' },
  { href: '/checks', label: 'Checks', accent: 'var(--green)' },
  { href: '/notifications', label: 'Notifications', accent: 'var(--amber)' },
] as const;

export default function Shell({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Profile | null>(null);
  const [seats, setSeats] = useState<SeatStats>({ claimed: 0, total: 500 });
  const [top, setTop] = useState<Profile[]>([]);
  const [unseen, setUnseen] = useState(0);
  const [hook, setHook] = useState<Post | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    void myProfile().then((p) => {
      setMe(p);
      if (p?.handle) {
        void postsByAuthor(p.handle).then((posts) => {
          setHook(posts.find((x) => pledgeStatus(x) === 'open') ?? null);
        }).catch(() => undefined);
      }
    });
    void seatStats().then(setSeats);
    void topRealness().then(setTop);
    void unseenCount().then(setUnseen);
  }, [pathname]);

  /* live wire: new notifications arrive over the websocket */
  useEffect(() => {
    if (!me || DEMO_MODE) return;
    const off = onNewNotification(me.id, () => {
      setUnseen((n) => n + 1);
      toast('The circle acted on you. Check notifications.');
    });
    return off;
  }, [me]);

  useEffect(() => {
    const clear = () => setUnseen(0);
    window.addEventListener('cc:notifs-seen', clear);
    return () => window.removeEventListener('cc:notifs-seen', clear);
  }, []);

  const pct = Math.min(100, Math.round((seats.claimed / seats.total) * 100));
  const myTier = me ? tierOf(me.realness ?? 0) : null;
  const profileHref = me ? `/u/${me.handle}` : '/feed';
  const onProfile = !!me && pathname === `/u/${me.handle}`;

  const navItem = (href: string, label: string, accent: string, extra?: ReactNode) => (
    <Link key={href} className={`rail-link${pathname === href ? ' on' : ''}`} href={href}
      style={{ '--accent': accent } as React.CSSProperties}>
      <span className="rail-dot-i" /> {label}
      {extra}
    </Link>
  );

  return (
    <>
      <div className="shell">
        {/* ---------- left rail ---------- */}
        <aside className="rail rail-l">
          <div className="rail-sticky">
            <nav className="rail-nav">
              {navItem('/feed', 'Feed', 'var(--blue)')}
              {navItem('/checks', 'Checks', 'var(--green)')}
              {navItem('/notifications', 'Notifications', 'var(--amber)',
                unseen > 0 ? <span className="rail-dot">{unseen > 9 ? '9+' : unseen}</span> : undefined)}
              {me && (
                <Link className={`rail-link${onProfile ? ' on' : ''}`} href={profileHref}
                  style={{ '--accent': 'var(--cap)' } as React.CSSProperties}>
                  <span className="rail-dot-i" /> Profile
                </Link>
              )}
              <button className="rail-link" onClick={() => {
                router.push('/feed');
                setTimeout(() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(), 350);
              }}>
                <span className="rail-plus">+</span> New pledge
              </button>
            </nav>

            {me && (
              <Link href={profileHref} className="rail-me" aria-label="My profile">
                <Seal realness={me.realness ?? 0} size={40} src={me.avatar_url || null} name={me.name} />
                <div className="rail-me-info" style={{ '--tier-c': myTier?.color } as React.CSSProperties}>
                  <b>{me.name}</b>
                  <i>{myTier?.name}</i>
                </div>
              </Link>
            )}

            <div className="rail-hook">
              <span className="rail-hook-head">on the hook</span>
              {hook && hook.deadline
                ? <span className="rail-hook-line">1 open pledge · {timeLeft(hook.deadline).replace(' left', '')}</span>
                : <span className="rail-hook-line" style={{ color: 'var(--fg-faint)' }}>nothing. suspicious.</span>}
            </div>
          </div>
        </aside>

        {/* ---------- center ---------- */}
        <main className="shell-main">{children}</main>

        {/* ---------- right rail ---------- */}
        <aside className="rail rail-r">
          <div className="rail-sticky">
            <div className="rail-card">
              <div className="rail-card-head">the circle</div>
              <div className="rail-seatrow">
                <span>seats claimed</span><b>{seats.claimed}<i>/{seats.total}</i></b>
              </div>
              <div className="seat-bar"><i style={{ width: `${Math.max(2, pct)}%` }} /></div>
              <p className="rail-fine">when they&rsquo;re gone, the door closes.</p>
            </div>

            {top.length > 0 && (
              <div className="rail-card">
                <div className="rail-card-head">most real</div>
                <ol className="rail-board">
                  {top.map((p, i) => {
                    const t = tierOf(p.realness ?? 0);
                    return (
                      <li key={p.id}>
                        <Link href={`/u/${p.handle}`} className="rail-board-row">
                          <span className="rail-rank">{i + 1}</span>
                          <Seal realness={p.realness ?? 0} size={26} src={p.avatar_url || null} name={p.name} />
                          <span className="rail-board-name">{p.name}</span>
                          <span className="rail-board-score" style={{ '--tier-c': t.color } as React.CSSProperties}>
                            {t.name}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
                <p className="rail-fine">verdicts from the circle. nothing else counts.</p>
              </div>
            )}

            <InviteCard />

            <PushCard />

            <div className="rail-card">
              <div className="rail-card-head">tiers</div>
              {TIERS.map((t) => (
                <div className="tier-row" key={t.name}>
                  <span className="tier-dot" style={{ background: t.color }} />
                  <span className="tier-name" style={{ color: t.color }}>{t.name}</span>
                  <span className="tier-range">
                    {t.min === -Infinity ? '< 0' : t.max === Infinity ? `${t.min} +` : `${t.min} – ${t.max}`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {/* ---------- mobile bottom tab bar ---------- */}
      <nav className="tabbar" aria-label="Primary">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className={pathname === n.href ? 'on' : ''}
            style={{ '--accent': n.accent } as React.CSSProperties}>
            <span className="rail-dot-i" />
            {n.label === 'Notifications' && unseen > 0 && <span className="rail-dot">{unseen > 9 ? '9+' : unseen}</span>}
            {n.label}
          </Link>
        ))}
        {me && (
          <Link href={profileHref} className={onProfile ? 'on' : ''}
            style={{ '--accent': 'var(--cap)' } as React.CSSProperties}>
            <span className="rail-dot-i" />
            Profile
          </Link>
        )}
      </nav>
    </>
  );
}
