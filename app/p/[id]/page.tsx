'use client';
/* Post permalink — where notifications land. Thread opens ready to read. */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import AppNav from '@/components/AppNav';
import Shell from '@/components/Shell';
import PostCard from '@/components/PostCard';
import { getPost, getUser, myProfile } from '@/lib/data';
import { Post, Profile } from '@/lib/types';

export default function PostPage() {
  const { id } = useParams<{ id: string }>();
  const [me, setMe] = useState<Profile | null>(null);
  /* undefined = loading, null = gone */
  const [post, setPost] = useState<Post | null | undefined>(undefined);
  const router = useRouter();

  const load = useCallback(() => {
    getPost(String(id)).then(setPost).catch(() => setPost(null));
  }, [id]);

  useEffect(() => {
    void getUser().then(async (u) => {
      if (!u) { router.replace('/'); return; }
      const prof = await myProfile();
      if (!prof || !prof.seat_no) { router.replace('/onboarding'); return; }
      setMe(prof);
      load();
    });
  }, [router, load]);

  return (
    <>
      <AppNav />
      <Shell>
        <div className="feed-surface">
          <div className="perma-head">
            <Link href="/feed" className="perma-back">← back to the feed</Link>
          </div>

          {post === undefined && (
            <div className="post skel-post" aria-hidden="true">
              <div className="post-head"><div className="skel-av" /><div style={{ flex: 1 }}><div className="skel-line w40" /><div className="skel-line w25" /></div></div>
              <div style={{ padding: '14px 18px 18px' }}><div className="skel-line" /><div className="skel-line w80" /></div>
            </div>
          )}

          {post === null && (
            <div className="empty" style={{ border: 'none' }}>
              <h3>This post is gone.</h3>
              <p>Deleted, or never existed. The feed remembers what matters.</p>
            </div>
          )}

          {post && (
            <PostCard key={post.id} post={post} canInteract={!!me} meId={me?.id ?? null}
              onChanged={load} openThreadInitially />
          )}
        </div>
      </Shell>
    </>
  );
}
