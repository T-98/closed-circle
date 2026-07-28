'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { myProfile, seatStats, signOut, DEMO_MODE } from '@/lib/data';
import { Profile, SeatStats } from '@/lib/types';
import Palette from './Palette';
import { IconSignOut } from './Icon';

export default function AppNav() {
  const [me, setMe] = useState<Profile | null>(null);
  const [seats, setSeats] = useState<SeatStats>({ claimed: 0, total: 500 });

  useEffect(() => {
    void myProfile().then(setMe);
    void seatStats().then(setSeats);
  }, []);

  return (
    <>
      <header className="nav">
        <div className="nav-inner">
          <Link className="nav-logo" href="/feed">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/logo.svg" alt="" width={28} height={28} />
            closed circle
          </Link>
          <div className="nav-right">
            <span className="nav-seat">seats <b>{seats.claimed}</b>/{seats.total}</span>
            <button className="nav-k" type="button" aria-label="Open command palette (Cmd+K)"
              onClick={() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }))}>
              ⌘K
            </button>
            {me && (
              <Link href={`/u/${me.handle}`} className="nav-avatar" aria-label="My profile">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={me.avatar_url || '/assets/avatar-a1.svg'} alt={me.name} />
              </Link>
            )}
            <button className="icon-btn" aria-label="Sign out" title="Sign out" onClick={() => void signOut()}>
              <IconSignOut />
            </button>
          </div>
        </div>
      </header>
      {DEMO_MODE && (
        <div className="container" style={{ maxWidth: 'var(--feed-w)', paddingTop: 16 }}>
          <div className="page-note"><b>demo mode</b> — no Supabase configured. Seeded data, stored locally. See README to go live.</div>
        </div>
      )}
      <Palette myHandle={me?.handle} />
    </>
  );
}
