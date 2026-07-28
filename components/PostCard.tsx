'use client';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { addComment, getComments, toggleReaction } from '@/lib/data';
import { Comment, Post, REACTION_HINTS, REACTION_KINDS, REACTION_LABELS, ReactionKind, COMMENT_MAX, timeAgo } from '@/lib/types';
import { IconComment, IconRealness, ReactionIcon } from './Icon';
import { Avatar, Lightbox, Tip } from './primitives';
import PledgeBlock from './PledgeBlock';

export default function PostCard({ post, canInteract, meId = null, onChanged }: { post: Post; canInteract: boolean; meId?: string | null; onChanged?: () => void }) {
  const [reactions, setReactions] = useState(post.reactions);
  const [mine, setMine] = useState<ReactionKind[]>(post.myReactions);
  const [openThread, setOpenThread] = useState(false);
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [count, setCount] = useState(post.commentCount);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [busy, setBusy] = useState(false);

  async function onReact(kind: ReactionKind) {
    if (!canInteract) return;
    const on = !mine.includes(kind);
    setMine((m) => (on ? [...m, kind] : m.filter((k) => k !== kind)));
    setReactions((r) => ({ ...r, [kind]: Math.max(0, r[kind] + (on ? 1 : -1)) }));
    try { await toggleReaction(post.id, kind, on); } catch { /* optimistic */ }
  }

  async function openComments() {
    setOpenThread((o) => !o);
    if (!comments) setComments(await getComments(post.id));
  }

  async function submitComment() {
    const body = draft.trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      const c = await addComment(post.id, body.slice(0, COMMENT_MAX), replyTo?.id ?? null);
      setComments((cs) => [...(cs || []), c]);
      setCount((n) => n + 1);
      setDraft('');
      setReplyTo(null);
    } finally { setBusy(false); }
  }

  const roots = (comments || []).filter((c) => !c.parent_id);
  const childrenOf = (id: string) => (comments || []).filter((c) => c.parent_id === id);

  return (
    <article className="post">
      <div className="post-head">
        <Link href={`/u/${post.author.handle}`} aria-label={post.author.name}>
          <Avatar src={post.author.avatar_url} name={post.author.name} size={40} ring={(post.author.realness ?? 0) >= 20} />
        </Link>
        <div className="post-who">
          <div className="post-topline">
            <span className="post-name"><Link href={`/u/${post.author.handle}`}>{post.author.name}</Link></span>
            <span className="post-headline">{post.author.headline}</span>
          </div>
          <div className="post-meta">
            <span className="seat">seat {String(post.author.seat_no).padStart(3, '0')}</span>
            <Tip label={`${post.author.realness ?? 0} realness — verified follow-through`}>
              <span className={`meta-realness${(post.author.realness ?? 0) < 0 ? ' neg' : ''}`}>
                <IconRealness size={11} /> {post.author.realness ?? 0}
              </span>
            </Tip>
            <span className="post-time">{timeAgo(post.created_at)}</span>
            {post.whyRanked === 'verdict' && <span className="why-chip w-verdict">needs your verdict</span>}
            {post.whyRanked === 'closing' && <span className="why-chip w-closing">closing soon</span>}
          </div>
        </div>
      </div>

      {post.kind === 'pledge' && <PledgeBlock post={post} meId={meId} onChanged={onChanged || (() => undefined)} />}

      <div className="post-body">{post.body}</div>

      {post.image_url && (
        <Lightbox src={post.image_url} alt="Post image, full size">
          <button className="post-image" aria-label="View image full size">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={post.image_url} alt="" loading="lazy" />
          </button>
        </Lightbox>
      )}

      <div className="post-foot">
        <div className="react-row" role="group" aria-label="Reactions">
          {REACTION_KINDS.map((k) => (
            <Tip key={k} label={REACTION_HINTS[k]}>
              <button className={`react-chip k-${k}${mine.includes(k) ? ' on' : ''}`}
                onClick={() => void onReact(k)} aria-pressed={mine.includes(k)}
                aria-label={REACTION_LABELS[k]}>
                <ReactionIcon kind={k} />
                {reactions[k] > 0 && <span className="rc-n">{reactions[k]}</span>}
              </button>
            </Tip>
          ))}
        </div>
        <button className="comment-toggle" onClick={() => void openComments()} aria-expanded={openThread}>
          <IconComment />
          {count > 0 ? `${count} ${count === 1 ? 'comment' : 'comments'}` : 'Comment'}
        </button>
      </div>

      {openThread && (
        <div className="thread">
          {comments === null && <div className="skel-line" />}
          {roots.map((c) => (
            <div key={c.id}>
              <CommentRow c={c} onReply={canInteract ? () => setReplyTo(c) : undefined} />
              {childrenOf(c.id).map((r) => <CommentRow key={r.id} c={r} reply />)}
            </div>
          ))}
          {comments && comments.length === 0 && (
            <div className="comment-body" style={{ padding: '4px 0 8px' }}>No comments yet. Say the true thing.</div>
          )}
          {canInteract && (
            <div className="comment-form">
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void submitComment(); }}
                placeholder={replyTo ? `Replying to ${replyTo.author.name}…` : 'Add to the thread…'}
                maxLength={COMMENT_MAX}
                aria-label="Write a comment"
              />
              {replyTo && <button className="btn-ghost" onClick={() => setReplyTo(null)}>cancel</button>}
              <button className="btn btn-secondary btn-sm" disabled={!draft.trim() || busy} onClick={() => void submitComment()}>
                Reply
              </button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function CommentRow({ c, reply, onReply }: { c: Comment; reply?: boolean; onReply?: () => void }) {
  return (
    <div className={`comment${reply ? ' reply' : ''}`}>
      <Avatar src={c.author.avatar_url} name={c.author.name} size={30} />
      <div className="comment-main">
        <div className="comment-head">
          <span className="comment-name">{c.author.name}</span>
          <span className="comment-time">seat {String(c.author.seat_no).padStart(3, '0')} · {timeAgo(c.created_at)}</span>
        </div>
        <div className="comment-body">{c.body}</div>
        {onReply && <div className="comment-actions"><button className="btn-ghost" onClick={onReply}>reply</button></div>}
      </div>
    </div>
  );
}
