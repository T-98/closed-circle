'use client';
/* The app shell: left rail (nav + identity + on-the-hook), center column,
   right rail (seat meter, most real, the tiers ladder). On mobile the left
   rail becomes a bottom tab bar and the right rail moves to /circle, which
   renders the same cards in the center column — so that route passes
   hideRightRail to keep the shell from showing them twice on a wide screen. */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { DEMO_MODE, myProfile, onNewNotification, postsByAuthor, unseenCount } from '@/lib/data';
import { Post, Profile, canAddProof, timeLeft } from '@/lib/types';
import { Seal, tierOf } from './Seal';
import CircleRail from './CircleRail';

/* the bottom tab bar. These labels are deliberately shorter than the left
   rail's — five of them have to fit across a phone — and they are the
   accessible names too, so nothing here may disagree with what is on screen. */
const NAV = [
  { href: '/feed', label: 'Feed', accent: 'var(--blue)' },
  { href: '/checks', label: 'Checks', accent: 'var(--green)' },
  { href: '/notifications', label: 'Notifs', accent: 'var(--amber)' },
  { href: '/circle', label: 'Circle', accent: 'var(--green)' },
] as const;

export default function Shell({ children, hideRightRail = false }: { children: ReactNode; hideRightRail?: boolean }) {
  const [me, setMe] = useState<Profile | null>(null);
  const [unseen, setUnseen] = useState(0);
  const [hook, setHook] = useState<Post | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    void myProfile().then((p) => {
      setMe(p);
      if (p?.handle) {
        void postsByAuthor(p.handle).then((posts) => {
          /* On the hook = the clock is still running. A pledge with proof
             already in is still owed until its deadline, which is the whole
             point of a pledge you have to show up for every day. */
          setHook(posts.find((x) => canAddProof(x)) ?? null);
        }).catch(() => undefined);
      }
    });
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

  const myTier = me ? tierOf(me.realness ?? 0) : null;
  const profileHref = me ? `/u/${me.handle}` : '/feed';
  const onProfile = !!me && pathname === `/u/${me.handle}`;

  const navItem = (href: string, label: string, accent: string, extra?: ReactNode) => (
    <Link key={href} className={`rail-link${pathname === href ? ' on' : ''}`} href={href}
      aria-current={pathname === href ? 'page' : undefined}
      style={{ '--accent': accent } as React.CSSProperties}>
      <span className="rail-dot-i" /> {label}
      {extra}
    </Link>
  );

  return (
    <>
      {/* the grid keeps its three columns when the right rail is dropped, so the
          left rail and the center column sit at exactly the same x as on every
          other route — no horizontal jump when you navigate to /circle. */}
      <div className="shell">
        {/* ---------- left rail ---------- */}
        <aside className="rail rail-l">
          <div className="rail-sticky">
            <nav className="rail-nav">
              {navItem('/feed', 'Feed', 'var(--blue)')}
              {navItem('/checks', 'Checks', 'var(--green)')}
              {navItem('/notifications', 'Notifications', 'var(--amber)',
                unseen > 0 ? <span className="rail-dot">{unseen > 9 ? '9+' : unseen}</span> : undefined)}
              {/* only below 1180px, where the right rail this duplicates is gone */}
              <Link className={`rail-link rail-link-circle${pathname === '/circle' ? ' on' : ''}`} href="/circle"
                aria-current={pathname === '/circle' ? 'page' : undefined}
                style={{ '--accent': 'var(--green)' } as React.CSSProperties}>
                <span className="rail-dot-i" /> The circle
              </Link>
              {me && (
                <Link className={`rail-link${onProfile ? ' on' : ''}`} href={profileHref}
                  aria-current={onProfile ? 'page' : undefined}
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
        {!hideRightRail && (
          <aside className="rail rail-r">
            <div className="rail-sticky">
              <CircleRail />
            </div>
          </aside>
        )}
      </div>

      {/* ---------- mobile bottom tab bar ---------- */}
      {/* no aria-label on these links on purpose: it would override the name
          computed from contents, which is what carries the unseen count — and a
          name of "Notifications" over visible "Notifs" fails label-in-name. */}
      <nav className="tabbar" aria-label="Primary">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className={pathname === n.href ? 'on' : ''}
            aria-current={pathname === n.href ? 'page' : undefined}
            style={{ '--accent': n.accent } as React.CSSProperties}>
            <span className="rail-dot-i" />
            {n.href === '/notifications' && unseen > 0 && <span className="rail-dot">{unseen > 9 ? '9+' : unseen}</span>}
            {n.label}
          </Link>
        ))}
        {me && (
          <Link href={profileHref} className={onProfile ? 'on' : ''}
            aria-current={onProfile ? 'page' : undefined}
            style={{ '--accent': 'var(--cap)' } as React.CSSProperties}>
            <span className="rail-dot-i" />
            Profile
          </Link>
        )}
      </nav>
    </>
  );
}
