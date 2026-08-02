'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AppNav from '@/components/AppNav';
import Shell from '@/components/Shell';
import Composer from '@/components/Composer';
import PostCard from '@/components/PostCard';
import { getFeed, getUser, myProfile } from '@/lib/data';
import { Post, Profile } from '@/lib/types';

const LOOP = [
  { n: '01', c: 'var(--amber)', b: 'Pledge something with a date on it', p: 'One sentence. A deadline you set. The clock is visible to everyone in the room.' },
  { n: '02', c: 'var(--blue)', b: 'People check you', p: 'They are not liking it. They are putting their name on your deadline.' },
  { n: '03', c: 'var(--green)', b: 'Log the receipts while the clock runs', p: 'Text or photos of the actual thing, as many days as it takes. Miss the clock with nothing shown and it is −5, automatically.' },
  { n: '04', c: 'var(--cap)', b: 'The circle rules at the deadline', p: 'Real is +1, not it is −1, and the tally sits there in the open until your clock stops. Nothing moves early.' },
];

export default function FeedPage() {
  const [me, setMe] = useState<Profile | null>(null);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const router = useRouter();

  const refresh = useCallback(() => {
    setLoadError(null);
    getFeed().then(setPosts).catch((e) => {
      setLoadError(e instanceof Error ? e.message : 'The feed did not answer.');
      setPosts((p) => p ?? []);
    });
  }, []);

  useEffect(() => {
    void getUser().then(async (u) => {
      if (!u) { router.replace('/'); return; }
      const prof = await myProfile();
      if (!prof || !prof.seat_no) { router.replace('/onboarding'); return; }
      setMe(prof);
      refresh();
    });
  }, [router, refresh]);

  return (
    <>
      <AppNav />
      <Shell>
        <div className="feed-surface">
          {me && <Composer me={me} onPosted={refresh} />}

          <div className="feed-rule">ranked by what needs you</div>

          {posts === null && (
            <>
              {[0, 1, 2].map((i) => (
                <div className="skel-post" key={i} aria-hidden="true">
                  <div className="post-head"><div className="skel-av" /><div style={{ flex: 1 }}><div className="skel-line w40" /><div className="skel-line w25" /></div></div>
                  <div style={{ padding: '14px 0 4px' }}><div className="skel-line" /><div className="skel-line w80" /><div className="skel-line w60" /></div>
                </div>
              ))}
            </>
          )}

          {loadError && (
            <div className="feed-error" role="alert">
              <b>The feed could not load.</b>
              <p>{loadError}</p>
              <button className="btn btn-secondary btn-sm" onClick={refresh}>Try again</button>
            </div>
          )}

          {/* meHandle rides down from here so a mention of YOU stands out in the
              body. The page already holds the profile, so no card fetches it. */}
          {posts?.map((p) => <PostCard key={p.id} post={p} canInteract={!!me} meId={me?.id ?? null} meHandle={me?.handle ?? null} onChanged={refresh} />)}

          {posts && posts.length === 0 && !loadError && (
            <div className="empty">
              <div className="empty-kicker">nothing here yet</div>
              <h3>The room is quiet because you haven&rsquo;t said anything.</h3>
              <p>Four moves, then you&rsquo;re in the record. Nobody sees a follower count. They see whether you did the thing.</p>
              <ol className="empty-steps">
                {LOOP.map((s) => (
                  <li className="empty-step" key={s.n}>
                    <i style={{ color: s.c }}>{s.n}</i>
                    <div>
                      <b>{s.b}</b>
                      <p>{s.p}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <button className="btn btn-amber" onClick={() => {
                document.querySelector<HTMLButtonElement>('.composer-tab.t-pledge')?.click();
                setTimeout(() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(), 100);
              }}>
                Make your first pledge
              </button>
            </div>
          )}
        </div>
      </Shell>
    </>
  );
}
