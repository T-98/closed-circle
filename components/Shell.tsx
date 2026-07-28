'use client';
/* The app shell: left rail (identity + nav), center column, right rail
   (the circle's pulse). Rails collapse away on smaller screens. */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useEffect, useState } from 'react';
import { myProfile, seatStats, signOut, topRealness } from '@/lib/data';
import { Profile, SeatStats, realnessLabel } from '@/lib/types';
import { Avatar } from './primitives';
import { IconComment, IconRealness, IconSignOut } from './Icon';

export default function Shell({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Profile | null>(null);
  const [seats, setSeats] = useState<SeatStats>({ claimed: 0, total: 500 });
  const [top, setTop] = useState<Profile[]>([]);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    void myProfile().then(setMe);
    void seatStats().then(setSeats);
    void topRealness().then(setTop);
  }, [pathname]);

  const pct = Math.min(100, Math.round((seats.claimed / seats.total) * 100));

  return (
    <div className="shell">
      {/* ---------- left rail ---------- */}
      <aside className="rail rail-l">
        <div className="rail-sticky">
          <nav className="rail-nav">
            <Link className={`rail-link${pathname === '/feed' ? ' on' : ''}`} href="/feed">
              <IconComment size={17} /> The table
            </Link>
            {me && (
              <Link className={`rail-link${pathname === `/u/${me.handle}` ? ' on' : ''}`} href={`/u/${me.handle}`}>
                <IconRealness size={17} /> My realness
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
            <div className="rail-me">
              <Avatar src={me.avatar_url} name={me.name} size={38} ring={me.realness >= 20} />
              <div className="rail-me-info">
                <b>{me.name}</b>
                <i className={me.realness < 0 ? 'neg' : ''}>
                  <IconRealness size={10} /> {me.realness}{realnessLabel(me.realness) ? ` · ${realnessLabel(me.realness)}` : ''}
                </i>
              </div>
              <button className="icon-btn" aria-label="Sign out" title="Sign out" onClick={() => void signOut()}>
                <IconSignOut size={15} />
              </button>
            </div>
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
            <p>raw footage only · your word has a score · what happens at the table stays at the table</p>
          </div>
        </div>
      </aside>
    </div>
  );
}
