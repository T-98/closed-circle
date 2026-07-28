'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AppNav from '@/components/AppNav';
import Composer from '@/components/Composer';
import PostCard from '@/components/PostCard';
import { getFeed, getUser, myProfile } from '@/lib/data';
import { Post, Profile } from '@/lib/types';

export default function FeedPage() {
  const [me, setMe] = useState<Profile | null>(null);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const router = useRouter();

  const refresh = useCallback(() => { void getFeed().then(setPosts); }, []);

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
      <main className="app-main">
        {me && <Composer me={me} onPosted={refresh} />}
        {posts === null && <div className="page-note">pulling up chairs…</div>}
        {posts?.map((p) => <PostCard key={p.id} post={p} canInteract={!!me} meId={me?.id ?? null} onChanged={refresh} />)}
        {posts && posts.length === 0 && (
          <div className="empty">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/empty-feed.svg" alt="" />
            <h3>The table is quiet.</h3>
            <p>Be the one who says the true thing first.</p>
          </div>
        )}
      </main>
    </>
  );
}
