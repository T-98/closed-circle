'use client';
/* /circle — the right rail as a place you can actually get to.

   Below 1180px the rail is hidden, which on a phone meant the leaderboard,
   your one invite and the push switch simply did not exist. This route renders
   the same <CircleRail /> in the center column instead, so there is one copy of
   those cards and one set of behaviours. It passes hideRightRail to the shell so
   a wide screen does not show them twice. */
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AppNav from '@/components/AppNav';
import Shell from '@/components/Shell';
import CircleRail from '@/components/CircleRail';
import { getUser, myProfile, postsByAuthor } from '@/lib/data';
import { Post, Profile, canAddProof, timeLeft } from '@/lib/types';

export default function CirclePage() {
  const [me, setMe] = useState<Profile | null>(null);
  const [hook, setHook] = useState<Post | null>(null);
  const router = useRouter();

  useEffect(() => {
    void getUser().then(async (u) => {
      if (!u) { router.replace('/'); return; }
      const prof = await myProfile();
      if (!prof || !prof.seat_no) { router.replace('/onboarding'); return; }
      setMe(prof);
      if (prof.handle) {
        void postsByAuthor(prof.handle)
          /* Proof already delivered does not let you off the hook — the
             deadline does. canAddProof is exactly "the clock still runs". */
          .then((posts) => setHook(posts.find((x) => canAddProof(x)) ?? null))
          .catch(() => undefined);
      }
    });
  }, [router]);

  return (
    <>
      <AppNav />
      <Shell hideRightRail>
        <div className="circle-page">
          <div className="page-head">
            <h1>The circle</h1>
            <p>Who is most real, the seats still open, and the one invite you get to spend. Vouching is on the record — their name ends up next to yours.</p>
          </div>

          {/* the guard below redirects a visitor with no seat, but that runs in an
              effect — so hold the members-only cards until we know who this is
              rather than flashing "mint your invite" at someone signed out. */}
          {me && <CircleRail />}

          {me && (
            <div className="rail-card circle-hook">
              <div className="rail-card-head">on the hook</div>
              {hook && hook.deadline
                ? <span className="rail-hook-line">1 pledge on the clock · {timeLeft(hook.deadline).replace(' left', '')}</span>
                : <span className="rail-hook-line" style={{ color: 'var(--fg-faint)' }}>nothing. suspicious.</span>}
              <button className="btn btn-amber btn-sm circle-pledge" onClick={() => {
                router.push('/feed');
                setTimeout(() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(), 350);
              }}>
                New pledge
              </button>
            </div>
          )}
        </div>
      </Shell>
    </>
  );
}
