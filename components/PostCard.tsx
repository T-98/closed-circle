'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { addComment, canBlastEveryone, getComments, getReactors, members, setReaction } from '@/lib/data';
import { Comment, Post, Profile, REACTION_HINTS, REACTION_KINDS, REACTION_LABELS, ReactionKind, Reactor, COMMENT_MAX, EVERYONE_HANDLE, parseMentions, timeAgo, timeLeft } from '@/lib/types';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { IconComment, IconReact, ReactionIcon } from './Icon';
import { Seal, tierOf } from './Seal';
import { Lightbox, Pop } from './primitives';
import PledgeBlock from './PledgeBlock';
import PollBlock from './PollBlock';
import MentionText from './MentionText';
import MentionMenu, { MentionTarget, mentionQueryAt, safeMentionIndex } from './MentionMenu';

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

  /* ---- mentions in the reply box ----
     A reply is where most mentions actually get typed, so the comment field
     needs the same autocomplete the composer has. members() is memoised in
     lib/data, so twenty open threads still cost one request; the list is
     fetched only once a thread is actually open. */
  const [roster, setRoster] = useState<Profile[]>([]);
  const [mq, setMq] = useState<{ query: string; start: number } | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [blastAt, setBlastAt] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!openThread || !canInteract || roster.length) return;
    void members().then(setRoster).catch(() => undefined);
    void canBlastEveryone().then(setBlastAt).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openThread, canInteract]);

  const targets: MentionTarget[] = useMemo(() => {
    if (!mq) return [];
    const q = mq.query.toLowerCase();
    const rows: MentionTarget[] = [];
    if (EVERYONE_HANDLE.startsWith(q)) {
      rows.push({ handle: EVERYONE_HANDLE, name: 'the whole room', everyone: true });
    }
    /* Prefix before substring, so `ana` cannot lose her slot to `diana`. */
    const starts: Profile[] = []; const inside: Profile[] = [];
    for (const m of roster) {
      if (m.id === meId) continue;
      const h = m.handle.toLowerCase(); const n = m.name.toLowerCase();
      if (h.startsWith(q) || n.startsWith(q)) starts.push(m);
      else if (q && (h.includes(q) || n.includes(q))) inside.push(m);
    }
    for (const m of [...starts, ...inside].slice(0, 8)) {
      rows.push({ handle: m.handle, name: m.name, headline: m.headline });
    }
    return rows;
  }, [mq, roster, meId]);

  const menuOpen = !!mq && targets.length > 0;
  const safeIndex = safeMentionIndex(targets, activeIndex, mq?.query ?? '');

  function syncMention(value: string, caret: number) {
    setMq(mentionQueryAt(value, caret));
    setActiveIndex(0);
  }

  function pickMention(t: MentionTarget | undefined) {
    if (!t || !mq) return;
    const before = draft.slice(0, mq.start);
    let end = mq.start + 1 + mq.query.length;
    while (end < draft.length && /[A-Za-z0-9-]/.test(draft[end])) end += 1;
    const next = `${before}@${t.handle} ${draft.slice(end)}`;
    setDraft(next);
    setMq(null);
    const caret = before.length + t.handle.length + 2;
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el) { el.focus(); el.setSelectionRange(caret, caret); }
    });
  }

  /* Returns true when the keystroke belonged to the menu. Enter with the menu
     open must pick a name and NEVER fall through to submitting the comment. */
  function mentionKey(e: React.KeyboardEvent<HTMLInputElement>): boolean {
    if (!menuOpen) return false;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIndex((i) => (i + 1) % targets.length); return true; }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIndex((i) => (i - 1 + targets.length) % targets.length); return true; }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      pickMention(targets[Math.min(safeIndex, targets.length - 1)]);
      return true;
    }
    if (e.key === 'Escape') { e.preventDefault(); setMq(null); return true; }
    return false;
  }

  const draftMentions = parseMentions(draft);
  const blastBlocked = !!blastAt && new Date(blastAt).getTime() > Date.now();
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
                ref={inputRef}
                value={draft}
                onChange={(e) => { setDraft(e.target.value); syncMention(e.target.value, e.target.selectionStart ?? e.target.value.length); }}
                onKeyUp={(e) => { const t = e.currentTarget; syncMention(t.value, t.selectionStart ?? t.value.length); }}
                onBlur={() => setMq(null)}
                onKeyDown={(e) => {
                  /* The menu gets first refusal. Enter with it open picks a
                     name; without this it would post the half-typed comment. */
                  if (mentionKey(e)) return;
                  if (e.key === 'Enter') void submitComment();
                }}
                placeholder={replyTo ? `Replying to ${replyTo.author.name}…` : 'Add to the thread… @ to name someone'}
                maxLength={COMMENT_MAX}
                aria-label="Write a comment"
                role="combobox"
                aria-expanded={menuOpen}
                aria-controls="comment-mention-menu"
                aria-autocomplete="list"
              />
              {menuOpen && (
                <div id="comment-mention-menu" className="mention-anchor">
                  <MentionMenu items={targets} activeIndex={safeIndex} onPick={pickMention} />
                </div>
              )}
              {replyTo && <button className="btn-ghost" onClick={() => setReplyTo(null)}>cancel</button>}
              <button className="btn btn-secondary btn-sm" disabled={!draft.trim() || busy} onClick={() => void submitComment()}>
                Reply
              </button>
            </div>
          )}

          {/* Same disclosure the composer gives. A reply that quietly wakes 500
              phones, or quietly fails to, is the version nobody forgives. */}
          {canInteract && draftMentions.everyone && (
            <div className={`mention-warn${blastBlocked ? ' muted' : ''}`}>
              {blastBlocked
                ? <>@everyone is spent for today — this reply still posts, but the room will not be called. clear in {timeLeft(blastAt!).replace(' left', '')}.</>
                : <>this will wake the whole room. once a day, and this is it.</>}
            </div>
          )}
          {canInteract && draftMentions.overflow.length > 0 && (
            <div className="mention-warn muted">
              only the first {draftMentions.handles.length} names get told — {draftMentions.overflow.map((h) => `@${h}`).join(', ')} will not.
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
