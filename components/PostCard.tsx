'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { addComment, getComments, getReactors, setReaction } from '@/lib/data';
import { Comment, Post, REACTION_HINTS, REACTION_KINDS, REACTION_LABELS, ReactionKind, Reactor, COMMENT_MAX, timeAgo } from '@/lib/types';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { IconComment, IconReact, ReactionIcon } from './Icon';
import { Seal, tierOf } from './Seal';
import { Lightbox, Pop } from './primitives';
import PledgeBlock from './PledgeBlock';
import PollBlock from './PollBlock';
import MentionText from './MentionText';

/* ---- the who-reacted panel ---- */
function ReactorsPanel({ postId }: { postId: string }) {
  const [rows, setRows] = useState<Reactor[] | null>(null);
  useEffect(() => { void getReactors(postId).then(setRows); }, [postId]);
  return (
    <div className="rxn-panel">
      <div className="rxn-panel-head">reactions · logged, not counted</div>
      {rows === null && <div className="skel-line" style={{ margin: '8px 10px' }} />}
      {rows?.length === 0 && <div className="rxn-empty">Nobody yet.</div>}
      {rows?.map((r) => (
        <Link key={r.profile.id} href={`/u/${r.profile.handle}`} className="rxn-row">
          <Seal realness={r.profile.realness ?? 0} size={26} src={r.profile.avatar_url || null} name={r.profile.name} />
          <b>{r.profile.name}</b>
          <span className="rxn-row-kinds">
            {r.kinds.map((k) => <i key={k} className={`rxn-glyph k-${k}`} title={REACTION_LABELS[k]}><ReactionIcon kind={k} size={11} /></i>)}
          </span>
        </Link>
      ))}
    </div>
  );
}

/* `meHandle` is passed DOWN by the page, never fetched here: a feed renders
   dozens of these cards and a per-card lookup of "who am I" would be dozens of
   round trips for one string the page already holds. Without it mentions still
   render — you just lose the "that one is you" highlight. */
export default function PostCard({ post, canInteract, meId = null, meHandle = null, onChanged, openThreadInitially = false }: { post: Post; canInteract: boolean; meId?: string | null; meHandle?: string | null; onChanged?: () => void; openThreadInitially?: boolean }) {
  const [reactions, setReactions] = useState(post.reactions);
  const [mine, setMine] = useState<ReactionKind | null>(post.myReactions[0] ?? null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [openThread, setOpenThread] = useState(openThreadInitially);
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [count, setCount] = useState(post.commentCount);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [busy, setBusy] = useState(false);
  /* the ±N moment: delta float + seal pulse when realness actually moves on
     this card. A verdict no longer qualifies — verdicts are provisional until
     the deadline — so PledgeBlock only fires this for a real settlement. */
  const [delta, setDelta] = useState<number | null>(null);
  const [pulse, setPulse] = useState(false);

  function onScoreEvent(d: number) {
    setDelta(d); setPulse(true);
    setTimeout(() => setDelta(null), 1500);
    setTimeout(() => setPulse(false), 520);
  }

  async function onReact(kind: ReactionKind) {
    if (!canInteract) return;
    const prev = mine;
    const next = prev === kind ? null : kind;
    setMine(next);
    setReactions((r) => {
      const out = { ...r };
      if (prev) out[prev] = Math.max(0, out[prev] - 1);
      if (next) out[next] = out[next] + 1;
      return out;
    });
    if (next) toast('Logged, not counted — reactions move nothing.');
    try {
      await setReaction(post.id, kind, prev);
    } catch (e) {
      setMine(prev);
      setReactions(post.reactions);
      toast.error(e instanceof Error ? e.message : 'Reaction did not land.');
    }
  }

  async function openComments() {
    setOpenThread((o) => !o);
    if (!comments) setComments(await getComments(post.id));
  }

  useEffect(() => {
    if (openThreadInitially && comments === null) {
      void getComments(post.id).then(setComments);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const total = REACTION_KINDS.reduce((a, k) => a + reactions[k], 0);
  const present = REACTION_KINDS.filter((k) => reactions[k] > 0).sort((a, b) => reactions[b] - reactions[a]);
  const tier = tierOf((post.author.realness ?? 0) + (delta ?? 0));

  return (
    <article className="post">
      {delta !== null && (
        <span className={`delta-float ${delta > 0 ? 'pos' : 'neg'}`}>{delta > 0 ? `+${delta}` : delta}</span>
      )}
      <div className="post-head">
        <Link href={`/u/${post.author.handle}`} aria-label={post.author.name}>
          <Seal realness={post.author.realness ?? 0} size={40} pulse={pulse} src={post.author.avatar_url || null} name={post.author.name} />
        </Link>
        <div className="post-who">
          <div className="post-topline">
            <span className="post-name"><Link href={`/u/${post.author.handle}`}>{post.author.name}</Link></span>
            <span className="post-headline">{post.author.headline}</span>
            {post.whyRanked === 'verdict' && <span className="why-chip w-verdict">needs your verdict</span>}
            {post.whyRanked === 'closing' && <span className="why-chip w-closing">closing soon</span>}
            {post.whyRanked === 'unanswered' && <span className="why-chip w-silent">nobody has answered</span>}
            {post.whyRanked === 'unvoted' && <span className="why-chip w-unvoted">needs your vote</span>}
          </div>
          <div className="post-meta">
            <span className="seat">seat {String(post.author.seat_no).padStart(3, '0')}</span>
            <span className="dot-sep">·</span>
            <span className="tier-tok" style={{ '--tier-c': tier.color } as React.CSSProperties}>{tier.name}</span>
            <span className="dot-sep">·</span>
            <span className="post-time">{timeAgo(post.created_at)}</span>
          </div>
        </div>
      </div>

      {post.kind === 'pledge' && (
        <PledgeBlock post={post} meId={meId} onChanged={onChanged || (() => undefined)} onScoreEvent={onScoreEvent} />
      )}

      {/* Mentions are live in the body: MentionText walks the string and returns
          nodes, so a handle becomes a link without ever touching innerHTML. */}
      <div className="post-body"><MentionText text={post.body} meHandle={meHandle} /></div>

      {/* The ballot goes BELOW the body, unlike the pledge strip above it.
          A pledge strip is status — the clock, the checks — so it reads
          before the post. A poll's question IS the body, and nobody can
          answer a question they have not read yet. */}
      {post.kind === 'poll' && (
        <PollBlock post={post} meId={meId} onChanged={onChanged || (() => undefined)} />
      )}

      {post.image_url && (
        <Lightbox src={post.image_url} alt="Post image, full size">
          <button className="post-image" aria-label="View image full size">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={post.image_url} alt="" loading="lazy" />
          </button>
        </Lightbox>
      )}

      <div className="post-foot">
        {total > 0 && (
          <Pop align="start" trigger={
            <button className="rxn-summary" aria-label="See who reacted">
              <span className="rxn-cluster">
                {present.map((k) => <i key={k} className={`rxn-glyph k-${k}`}><ReactionIcon kind={k} size={11} /></i>)}
              </span>
              <b>{total}</b>
            </button>
          }>
            <ReactorsPanel postId={post.id} />
          </Pop>
        )}

        {canInteract && (
          <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
            <PopoverTrigger asChild>
              <button className={`react-launcher${mine ? ' on' : ''}`} aria-label="React to this post">
                {mine ? <ReactionIcon kind={mine} /> : <IconReact />}
                {mine ? REACTION_LABELS[mine] : 'React'}
              </button>
            </PopoverTrigger>
            <PopoverContent side="top" align="start" collisionPadding={12} className="w-auto p-0">
              <div className="rxn-picker" role="group" aria-label="Pick a reaction">
                <div className="rxn-picker-kicker">friends don&rsquo;t only clap</div>
                <div className="rxn-picker-grid">
                  {REACTION_KINDS.map((k) => (
                    <button key={k} title={REACTION_HINTS[k]}
                      className={`rxn-opt k-${k}${mine === k ? ' on' : ''}`}
                      onClick={() => { void onReact(k); setPickerOpen(false); }}
                      aria-pressed={mine === k}>
                      <ReactionIcon kind={k} size={17} />
                      <span>{REACTION_LABELS[k]}</span>
                    </button>
                  ))}
                </div>
              </div>
            </PopoverContent>
          </Popover>
        )}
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
              <CommentRow c={c} meHandle={meHandle} onReply={canInteract ? () => setReplyTo(c) : undefined} />
              {childrenOf(c.id).map((r) => <CommentRow key={r.id} c={r} meHandle={meHandle} reply />)}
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

/* Comments carry mentions too — the @ lands wherever it was typed, and a reply
   is where most of them get typed. */
function CommentRow({ c, reply, meHandle = null, onReply }: { c: Comment; reply?: boolean; meHandle?: string | null; onReply?: () => void }) {
  return (
    <div className={`comment${reply ? ' reply' : ''}`}>
      <Seal realness={c.author.realness ?? 0} size={26} src={c.author.avatar_url || null} name={c.author.name} />
      <div className="comment-main">
        <div className="comment-head">
          <span className="comment-name">{c.author.name}</span>
          <span className="comment-time">seat {String(c.author.seat_no).padStart(3, '0')} · {timeAgo(c.created_at)}</span>
        </div>
        <div className="comment-body"><MentionText text={c.body} meHandle={meHandle} /></div>
        {onReply && <div className="comment-actions"><button className="btn-ghost" onClick={onReply}>reply</button></div>}
      </div>
    </div>
  );
}
