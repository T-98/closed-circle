'use client';
/* The app shell: left rail (nav + identity), center column, right rail
   (the circle's pulse). Rails collapse away on smaller screens. */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { DEMO_MODE, myProfile, onNewNotification, seatStats, topRealness, unseenCount } from '@/lib/data';
import { Profile, SeatStats, realnessLabel } from '@/lib/types';
import { Avatar } from './primitives';
import { IconBell, IconComment, IconRealness } from './Icon';

export default function Shell({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Profile | null>(null);
  const [seats, setSeats] = useState<SeatStats>({ claimed: 0, total: 500 });
  const [top, setTop] = useState<Profile[]>([]);
  const [unseen, setUnseen] = useState(0);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    void myProfile().then(setMe);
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

  /* the notifications page announces when everything has been read */
  useEffect(() => {
    const clear = () => setUnseen(0);
    window.addEventListener('cc:notifs-seen', clear);
    return () => window.removeEventListener('cc:notifs-seen', clear);
  }, []);

  const pct = Math.min(100, Math.round((seats.claimed / seats.total) * 100));

  return (
    <div className="shell">
      {/* ---------- left rail ---------- */}
      <aside className="rail rail-l">
        <div className="rail-sticky">
          <nav className="rail-nav">
            <Link className={`rail-link${pathname === '/feed' ? ' on' : ''}`} href="/feed">
              <IconComment size={17} /> Feed
            </Link>
            <Link className={`rail-link${pathname === '/checks' ? ' on' : ''}`} href="/checks">
              <IconRealness size={17} /> Checks
            </Link>
            <Link className={`rail-link${pathname === '/notifications' ? ' on' : ''}`} href="/notifications">
              <IconBell size={17} /> Notifications
              {unseen > 0 && <span className="rail-dot">{unseen > 9 ? '9+' : unseen}</span>}
            </Link>
            <button className="rail-link" onClick={() => {
              router.push('/feed');
              setTimeout(() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(), 350);
            }}>
              <span className="rail-plus">+</span> New pledge
            </button>
          </nav>

          {me && (
            <Link href={`/u/${me.handle}`} className="rail-me" aria-label="My profile">
              <Avatar src={me.avatar_url} name={me.name} size={38} ring={me.realness >= 20} />
              <div className="rail-me-info">
                <b>{me.name}</b>
                <i className={me.realness < 0 ? 'neg' : ''}>
                  <IconRealness size={10} /> {me.realness}{realnessLabel(me.realness) ? ` · ${realnessLabel(me.realness)}` : ''}
                </i>
              </div>
            </Link>
          )}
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
              <span>seats claimed</span><b>{seats.claimed}/{seats.total}</b>
            </div>
            <div className="seat-bar"><i style={{ width: `${Math.max(2, pct)}%` }} /></div>
            <p className="rail-fine">when they&rsquo;re gone, the door closes.</p>
          </div>

          {top.length > 0 && (
            <div className="rail-card">
              <div className="rail-card-head">most real</div>
              <ol className="rail-board">
                {top.map((p, i) => (
                  <li key={p.id}>
                    <Link href={`/u/${p.handle}`} className="rail-board-row">
                      <span className="rail-rank">{i + 1}</span>
                      <Avatar src={p.avatar_url} name={p.name} size={26} ring={p.realness >= 20} />
                      <span className="rail-board-name">{p.name}</span>
                      <span className={`rail-board-score${p.realness < 0 ? ' neg' : ''}`}>
                        <IconRealness size={10} /> {p.realness}
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
              <p className="rail-fine">verdicts from the circle. nothing else counts.</p>
            </div>
          )}

          <div className="rail-card rail-rules">
            <div className="rail-card-head">house rules</div>
            <p>raw footage only · your word has a score · what&rsquo;s said here stays here</p>
          </div>
        </div>
      </aside>
    </div>
  );
}
