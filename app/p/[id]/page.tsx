'use client';
/* Post permalink. A concluded pledge is the product's trophy — this page
   gives it a frame: lit green container, the CONCLUDED banner, and the
   closing line of the record. Everything else renders as a normal post. */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import AppNav from '@/components/AppNav';
import Shell from '@/components/Shell';
import PostCard from '@/components/PostCard';
import { getPost, getUser, myProfile } from '@/lib/data';
import { Post, Profile, pledgeStatus } from '@/lib/types';

export default function PostPage() {
  const { id } = useParams<{ id: string }>();
  const [me, setMe] = useState<Profile | null>(null);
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

  /* The trophy frame belongs to a pledge whose clock has STOPPED. A pledge
     with proof in but time left is still running — it gets the plain card,
     because framing it as a closed record is the exact bug this replaces. */
  const concluded = post && post.kind === 'pledge' && pledgeStatus(post) === 'concluded';
  /* Once settled, settled_delta is what actually landed on their realness.
     Before the sweep runs, the live tally is the best available reading. */
  const net = post ? (post.settled_at ? post.settled_delta : post.verdictUp - post.verdictDown) : 0;

  const card = post && (
    <PostCard key={post.id} post={post} canInteract={!!me} meId={me?.id ?? null}
      meHandle={me?.handle ?? null} onChanged={load} openThreadInitially />
  );

  return (
    <>
      <AppNav />
      <Shell>
        <div className="feed-surface">
          <div className="perma-head">
            <Link href="/feed" className="perma-back">← back to the feed</Link>
          </div>

          {post === undefined && (
            <div className="skel-post" aria-hidden="true">
              <div className="post-head"><div className="skel-av" /><div style={{ flex: 1 }}><div className="skel-line w40" /><div className="skel-line w25" /></div></div>
              <div style={{ padding: '14px 0 4px' }}><div className="skel-line" /><div className="skel-line w80" /></div>
            </div>
          )}

          {post === null && (
            <div className="empty">
              <div className="empty-kicker">nothing at this address</div>
              <h3>This post is gone.</h3>
              <p>Deleted, or never existed. The feed remembers what matters.</p>
            </div>
          )}

          {post && concluded && (
            <div className="trophy">
              <div className="trophy-banner">
                <div className="tb-kicker">concluded · proof delivered · net {net >= 0 ? `+${net}` : net}</div>
              </div>
              {card}
              <div className="trophy-foot">
                {post.verdictUp} said real · {post.verdictDown} said not it · the record is closed
              </div>
            </div>
          )}

          {post && !concluded && card}
        </div>
      </Shell>
    </>
  );
}
