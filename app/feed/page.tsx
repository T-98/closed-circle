'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AppNav from '@/components/AppNav';
import Shell from '@/components/Shell';
import Composer from '@/components/Composer';
import PostCard from '@/components/PostCard';
import { getFeed, getUser, myProfile } from '@/lib/data';
import { Post, Profile } from '@/lib/types';

export default function FeedPage() {
  const [me, setMe] = useState<Profile | null>(null);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const router = useRouter();

  const refresh = useCallback(() => {
    setLoadError(null);
    getFeed().then(setPosts).catch((e) => {
      setLoadError(e instanceof Error ? e.message : 'The table did not answer.');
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
        {posts === null && (
          <>
            {[0, 1, 2].map((i) => (
              <div className="post skel-post" key={i} aria-hidden="true">
                <div className="post-head"><div className="skel-av" /><div style={{ flex: 1 }}><div className="skel-line w40" /><div className="skel-line w25" /></div></div>
                <div style={{ padding: '14px 18px 18px' }}><div className="skel-line" /><div className="skel-line w80" /><div className="skel-line w60" /></div>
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
        {posts?.map((p) => <PostCard key={p.id} post={p} canInteract={!!me} meId={me?.id ?? null} onChanged={refresh} />)}
        {posts && posts.length === 0 && !loadError && (
          <div className="empty">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/empty-feed.svg" alt="" />
            <h3>The table is quiet.</h3>
            <p>Be the one who says the true thing first.</p>
          </div>
        )}
        </div>
      </Shell>
    </>
  );
}
