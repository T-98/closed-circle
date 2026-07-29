'use client';
/* Everything the room knows about itself: the seat meter, the leaderboard,
   your one invite, the push switch, the tier ladder.

   On a wide screen this is the right rail. Below 1180px the rail is gone, so
   the same cards become the whole of /circle instead — one component, two
   homes, no second copy to keep in sync. That means it owns its own data
   rather than being fed from the shell. */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { seatStats, topRealness } from '@/lib/data';
import { Profile, SeatStats } from '@/lib/types';
import { Seal, TIERS, tierOf } from './Seal';
import InviteCard from './InviteCard';
import PushCard from './PushCard';

export default function CircleRail() {
  const [seats, setSeats] = useState<SeatStats>({ claimed: 0, total: 500 });
  const [top, setTop] = useState<Profile[]>([]);
  const pathname = usePathname();

  /* re-read on navigation: seats fill and verdicts land while you browse */
  useEffect(() => {
    void seatStats().then(setSeats).catch(() => undefined);
    void topRealness().then(setTop).catch(() => undefined);
  }, [pathname]);

  const pct = Math.min(100, Math.round((seats.claimed / seats.total) * 100));

  return (
    <>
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
    </>
  );
}
