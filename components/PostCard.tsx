'use client';
import Link from 'next/link';
import { useState } from 'react';
import { addComment, getComments, toggleReaction } from '@/lib/data';
import { Comment, Post, REACTION_KINDS, REACTION_LABELS, ReactionKind, COMMENT_MAX, timeAgo } from '@/lib/types';
import { IconComment, IconRealness, ReactionIcon } from './Icon';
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
    try { await toggleReaction(post.id, kind, on); } catch { /* optimistic; refresh reconciles */ }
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
        <div className="avatar">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={post.author.avatar_url || '/assets/avatar-a1.svg'} alt="" />
        </div>
        <div className="post-who">
          <div className="post-name"><Link href={`/u/${post.author.handle}`}>{post.author.name}</Link></div>
          <div className="post-meta">
            <span>{post.author.headline}</span>
            <span>·</span>
            <span className="seat">seat {String(post.author.seat_no).padStart(3, '0')}</span>
            <span>·</span>
            <span className={`meta-realness${(post.author.realness ?? 0) < 0 ? ' neg' : ''}`} title="Realness"><IconRealness size={11} /> {post.author.realness ?? 0}</span>
            <span>·</span>
            <span>{timeAgo(post.created_at)}</span>
          </div>
        </div>
      </div>

      {post.kind === 'pledge' && <PledgeBlock post={post} meId={meId} onChanged={onChanged || (() => undefined)} />}

      <div className="post-body">{post.body}</div>

      {post.image_url && (
        <div className="post-image">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={post.image_url} alt="" loading="lazy" />
        </div>
      )}

      <div className="post-foot">
        {REACTION_KINDS.map((k) => (
          <button key={k} className={`react-chip k-${k}${mine.includes(k) ? ' on' : ''}`}
            onClick={() => void onReact(k)} aria-pressed={mine.includes(k)}
            title={REACTION_LABELS[k]}>
            <ReactionIcon kind={k} />
            {REACTION_LABELS[k]}{reactions[k] > 0 ? ` ${reactions[k]}` : ''}
          </button>
        ))}
        <button className="react-chip comment-toggle" onClick={() => void openComments()} aria-expanded={openThread}>
          <IconComment />
          {count > 0 ? count : 'Comment'}
        </button>
      </div>

      {openThread && (
        <div className="thread">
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
              <button className="btn btn-secondary" style={{ padding: '8px 16px', fontSize: 13 }} disabled={!draft.trim() || busy} onClick={() => void submitComment()}>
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
      <div className="avatar sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={c.author.avatar_url || '/assets/avatar-a1.svg'} alt="" />
      </div>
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
