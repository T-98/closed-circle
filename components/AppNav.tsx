'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { myProfile, seatStats, signOut, DEMO_MODE } from '@/lib/data';
import { Profile, SeatStats } from '@/lib/types';
import Palette from './Palette';
import { Menu } from './primitives';
import { Seal, tierOf } from './Seal';

export default function AppNav() {
  const [me, setMe] = useState<Profile | null>(null);
  const [seats, setSeats] = useState<SeatStats>({ claimed: 0, total: 500 });
  const router = useRouter();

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
            <img src="/assets/logo.svg" alt="" width={26} height={26} />
            <span>closed circle</span>
          </Link>
          <div className="nav-right">
            <span className="nav-seat">seats <b>{seats.claimed}</b> /{seats.total}</span>
            <button className="nav-k" type="button" aria-label="Open command palette (Cmd+K)"
              onClick={() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }))}>
              ⌘K
            </button>
            {me && (
              <Menu
                trigger={
                  <button className="nav-avatar-btn" aria-label="Account menu">
                    <Seal realness={me.realness ?? 0} size={30} src={me.avatar_url || null} name={me.name} />
                  </button>
                }
                items={[
                  {
                    label: (
                      <span className="dd-who">
                        <b>{me.name}</b>
                        <i>{tierOf(me.realness ?? 0).name} · seat {String(me.seat_no).padStart(3, '0')}</i>
                      </span>
                    ),
                    onSelect: () => router.push(`/u/${me.handle}`),
                  },
                  { label: 'My profile', onSelect: () => router.push(`/u/${me.handle}`), separatorAbove: true },
                  { label: 'Feed', onSelect: () => router.push('/feed') },
                  { label: 'Realness checks', onSelect: () => router.push('/checks') },
                  { label: 'Notifications', onSelect: () => router.push('/notifications') },
                  { label: 'Sign out', onSelect: () => { void signOut(); }, danger: true, separatorAbove: true },
                ]}
              />
            )}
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
