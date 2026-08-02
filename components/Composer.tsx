'use client';
import * as Tabs from '@radix-ui/react-tabs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { canBlastEveryone, createPoll, createPost, members } from '@/lib/data';
import {
  EVERYONE_HANDLE, MENTION_MAX_USERS, POLL_MAX_OPTIONS, POLL_MIN_OPTIONS, POLL_OPTION_MAX,
  POST_MAX, Profile, parseMentions, timeLeft,
} from '@/lib/types';
import { IconComment, IconImage, IconRealness, IconX } from './Icon';
import { Seal } from './Seal';
import DeadlinePicker from './DeadlinePicker';
import MentionMenu, { MentionTarget, mentionQueryAt } from './MentionMenu';

type Mode = 'post' | 'pledge' | 'poll';

/* An option row carries its own id. Keying the inputs by array index makes
   React reuse the wrong DOM node when a middle row is deleted, and the text
   visibly jumps up a row. */
type OptionRow = { id: number; text: string };

/* The menu never shows the whole seat list. Eight rows is about what fits
   without scrolling, which is what lets ArrowDown stay a blind gesture — and
   500 rows re-rendered on every keystroke is work nobody asked for. Typing one
   more letter is a better filter than a scrollbar. */
const MENU_ROWS = 8;

export default function Composer({ me, onPosted }: { me: Profile; onPosted: () => void }) {
  const [mode, setMode] = useState<Mode>('post');
  const [body, setBody] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [deadline, setDeadline] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  /* mention state. `mq` is the @token the caret is currently sitting in — null
     means no menu. It is the single source of truth for open/filter/splice, so
     the three can never disagree. */
  const [seated, setSeated] = useState<Profile[]>([]);
  const [everyoneAgainAt, setEveryoneAgainAt] = useState<string | null>(null);
  const [mq, setMq] = useState<{ query: string; start: number } | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  /* poll state, kept entirely separate from the pledge clock */
  const optionId = useRef(0);
  const [options, setOptions] = useState<OptionRow[]>(() => freshOptions());
  const [closesAt, setClosesAt] = useState<string | null>(null);

  /* two blank rows — the floor a poll is allowed to have */
  function freshOptions(): OptionRow[] {
    return Array.from({ length: POLL_MIN_OPTIONS }, () => ({ id: optionId.current++, text: '' }));
  }

  /* Both reads happen once, on mount. The seat list is capped at 500 rows and
     the cooldown only moves when YOU blast, so re-fetching per keystroke would
     buy nothing. Neither failure gets a toast: without the list the menu still
     offers @everyone, and without the cooldown the warning line simply says
     less. A composer must never scold you about a mention you have not typed. */
  useEffect(() => {
    void members().then(setSeated).catch(() => undefined);
    void canBlastEveryone().then(setEveryoneAgainAt).catch(() => undefined);
  }, []);

  /* Same parse the trigger will run, on the same string — the composer only
     ever PREVIEWS the outcome. The database re-parses the stored body and has
     the last word on who is actually notified. */
  const parsed = useMemo(() => parseMentions(body), [body]);
  /* Non-null only while the broadcast is genuinely still shut. A stale past
     timestamp is not a block. */
  const blastBlockedUntil = everyoneAgainAt && new Date(everyoneAgainAt).getTime() > Date.now()
    ? everyoneAgainAt : null;

  /* @everyone leads the list. It is the one target that is not a person, and
     burying the loudest action under 500 names makes it the hardest to find on
     purpose — which is dishonest, not careful. `me` is left out: notify() drops
     self-mentions, so offering your own name is offering a no-op.

     Leading the list is not the same as being PRESELECTED, though — see
     safeIndex below. Typing "@" and pressing Enter must not be the cheapest
     way to wake 500 phones. */
  const targets: MentionTarget[] = useMemo(() => {
    if (!mq) return [];
    const q = mq.query.toLowerCase();
    const rows: MentionTarget[] = [];
    if (EVERYONE_HANDLE.startsWith(q)) {
      rows.push({ handle: EVERYONE_HANDLE, name: 'the whole room', everyone: true });
    }
    /* Matched on name as well as handle — you remember who you mean long before
       you remember what they called themselves — but in two passes, prefix
       before substring. With eight rows on offer, `ana` must not lose her slot
       to `diana`: the person you have started typing is the person you meant. */
    const starts: Profile[] = [];
    const inside: Profile[] = [];
    for (const p of seated) {
      if (p.id === me.id) continue;
      const h = p.handle.toLowerCase();
      const n = p.name.toLowerCase();
      if (!q || h.startsWith(q) || n.startsWith(q)) starts.push(p);
      else if (h.includes(q) || n.includes(q)) inside.push(p);
    }
    for (const p of [...starts, ...inside]) {
      if (rows.length >= MENU_ROWS) break;
      rows.push({ handle: p.handle, name: p.name, headline: p.headline });
    }
    return rows;
  }, [mq, seated, me.id]);

  /* Skip a leading @everyone only when nothing has been typed after the "@".
     Once the query is a real prefix of "everyone" the member is clearly asking
     for it, so it becomes selectable normally. In a room of one there is no
     person to fall back to, and @everyone there reaches nobody anyway. */
  const safeIndex =
    activeIndex === 0 && targets.length > 1 && targets[0]?.everyone && (mq?.query ?? '') === ''
      ? 1
      : activeIndex;

  const menuOpen = mq !== null && targets.length > 0;

  /* With aria-activedescendant the highlighted row is not really focused, so the
     browser will not bring it into view — and the menu scrolls after a few rows.
     MentionMenu publishes stable row ids for exactly this kind of cross-talk;
     without it ArrowDown walks the selection somewhere you cannot see. */
  useEffect(() => {
    if (!menuOpen) return;
    document.getElementById(`mention-opt-${safeIndex}`)?.scrollIntoView({ block: 'nearest' });
  }, [menuOpen, safeIndex]);

  /* Re-read the caret's @token from the element itself rather than from state:
     selectionStart is only truthful on the DOM node, and it is what decides
     whether the menu is open at all. */
  function syncMention(el: HTMLTextAreaElement) {
    setMq(mentionQueryAt(el.value, el.selectionStart ?? el.value.length));
    setActiveIndex(0);
  }

  function pick(t: MentionTarget) {
    const el = bodyRef.current;
    if (!el || !mq) return;
    const handle = t.everyone ? EVERYONE_HANDLE : t.handle;
    /* Swallow the rest of the token, not just the part left of the caret:
       picking from inside `@an|a` must not leave a stray `a` behind. */
    let end = el.selectionStart ?? mq.start + 1 + mq.query.length;
    while (end < body.length && /[A-Za-z0-9-]/.test(body[end])) end++;
    const next = `${body.slice(0, mq.start)}@${handle} ${body.slice(end)}`;
    /* '@' + handle + the trailing space — you keep typing, not repositioning. */
    const caret = mq.start + handle.length + 2;
    setBody(next);
    setMq(null);
    setActiveIndex(0);
    /* After React commits the new value the browser parks the caret at the end
       of the textarea, so it has to be put back on the next frame. */
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  }

  /* Returns true when the menu consumed the key. Enter is the whole reason this
     is a separate function: with the menu open Enter picks a member and must
     NOT reach submit, or naming somebody publishes the post mid-sentence.
     Cmd/Ctrl+Enter is left alone — that is a deliberate two-hand "post it now"
     gesture, and nobody holds a modifier to choose a name from a list. */
  function mentionKey(e: React.KeyboardEvent<HTMLTextAreaElement>): boolean {
    if (!menuOpen) return false;
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) return false;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIndex((i) => (i + 1) % targets.length); return true; }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIndex((i) => (i - 1 + targets.length) % targets.length); return true; }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      /* The list can shrink between renders; never index past its end. */
      pick(targets[Math.min(safeIndex, targets.length - 1)]);
      return true;
    }
    if (e.key === 'Escape') { e.preventDefault(); setMq(null); return true; }
    return false;
  }

  function pickImage(f: File | undefined) {
    if (!f || !f.type.startsWith('image/')) return;
    setFile(f);
    const r = new FileReader();
    r.onload = () => setPreview(String(r.result));
    r.readAsDataURL(f);
  }

  /* The tabs are three different objects, not three views of one draft. Only
     the words survive a switch: a clock set on a pledge must never become a
     poll's close time, and a poll's options must not haunt a post. */
  function switchMode(next: Mode) {
    if (next === mode) return;
    setMode(next);
    /* The words survive the switch, but a menu left hanging over a field that
       just changed shape does not. */
    setMq(null);
    setDeadline(null);
    setClosesAt(null);
    setOptions(freshOptions());
    /* polls carry no image in this design — create_poll is passed null */
    if (next === 'poll') { setFile(null); setPreview(null); }
  }

  function resetAll() {
    setBody(''); setFile(null); setPreview(null);
    setDeadline(null); setClosesAt(null); setOptions(freshOptions());
    setMode('post'); setMq(null); setActiveIndex(0);
  }

  const deadlineIso = deadline;
  const deadlineValid = mode !== 'pledge' || (!!deadlineIso && new Date(deadlineIso).getTime() > Date.now());
  const over = body.length > POST_MAX;

  const pollOptions = options.map((o) => o.text.trim()).filter(Boolean);
  /* two options that say the same thing are not two options */
  const pollDupes = new Set(pollOptions.map((s) => s.toLowerCase())).size !== pollOptions.length;
  /* Say out loud why the button is dead. A disabled button with no reason is
     the app keeping a secret. */
  const pollReason =
    !body.trim() ? 'a poll needs a question' :
    over ? 'the question is over the limit' :
    pollOptions.length < POLL_MIN_OPTIONS ? `${POLL_MIN_OPTIONS} options, minimum — fill them in` :
    pollDupes ? 'two options say the same thing' :
    null;

  const canSubmit = !busy && (mode === 'poll'
    ? !pollReason
    : (body.trim().length > 0 || !!file) && !over && deadlineValid);

  async function submit() {
    if (!canSubmit) return;
    /* Read before resetAll() wipes the body: a blast that just went out changes
       the answer to canBlastEveryone(), and the NEXT post typed in this same
       session has to be warned about it. */
    const spentBlast = parsed.everyone && !blastBlockedUntil;
    setBusy(true);
    try {
      if (mode === 'poll') {
        await createPoll(body.trim(), pollOptions, closesAt);
        toast('Poll is open. One vote each, and the count is in the open.');
      } else {
        await createPost(body.trim(), file, mode === 'pledge' ? deadlineIso : null);
        toast(mode === 'pledge' ? 'Pledged. The circle is watching the clock with you.' : 'Posted. Nothing at stake, and that is fine.');
      }
      resetAll();
      if (spentBlast) void canBlastEveryone().then(setEveryoneAgainAt).catch(() => undefined);
      onPosted();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : mode === 'poll' ? 'Could not open the poll. Try again.' : 'Could not post. Try again.');
    } finally { setBusy(false); }
  }

  return (
    <div className="composer">
      <Tabs.Root value={mode} onValueChange={(v) => switchMode(v as Mode)}>
        <Tabs.List className="composer-tabs" aria-label="Post type">
          <Tabs.Trigger value="post" className="composer-tab">Post</Tabs.Trigger>
          <Tabs.Trigger value="pledge" className="composer-tab t-pledge"><IconRealness /> Pledge</Tabs.Trigger>
          <Tabs.Trigger value="poll" className="composer-tab t-poll"><IconComment /> Poll</Tabs.Trigger>
          <span className="composer-tab-hint">
            {mode === 'pledge' ? 'a clock starts when you post'
              : mode === 'poll' ? 'one vote each, and it shows'
                : 'no clock, no score'}
          </span>
        </Tabs.List>
      </Tabs.Root>
      <div className="composer-body">
        <Seal realness={me.realness ?? 0} size={40} src={me.avatar_url || null} name={me.name} />
        {/* The @ menu hangs off the caret, so the textarea gets its own
            positioned box. Column flex so the field keeps the `flex: 1` stretch
            it had as a direct child of .composer-body. */}
        <div style={{ position: 'relative', flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <textarea
            ref={bodyRef}
            value={body}
            onChange={(e) => { setBody(e.target.value); syncMention(e.currentTarget); }}
            /* Caret moves without a keystroke too — click, arrow, undo. onSelect
               is what keeps the menu honest about where the caret actually is. */
            onSelect={(e) => syncMention(e.currentTarget)}
            /* Safe because the rows pick on mousedown with default prevented, so
               focus never leaves the field to reach here. */
            onBlur={() => setMq(null)}
            placeholder={mode === 'post' ? 'How did today actually go?'
              : mode === 'poll' ? 'What are you actually asking the circle?'
                : 'What will you have done — and shown — before this expires?'}
            aria-label={mode === 'post' ? 'Write a post' : mode === 'poll' ? 'Write a poll question' : 'Write a pledge'}
            aria-autocomplete="list"
            aria-expanded={menuOpen}
            aria-activedescendant={menuOpen ? `mention-opt-${safeIndex}` : undefined}
            onKeyDown={(e) => {
              /* Mention keys first, and they either consume the key or hand it
                 back untouched. Enter with the menu open picks a name; it must
                 never fall through to submit. */
              if (mentionKey(e)) return;
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') void submit();
            }}
          />
          {menuOpen && <MentionMenu items={targets} activeIndex={safeIndex} onPick={pick} />}
        </div>
      </div>
      {mode === 'pledge' && (
        <div className="pledge-deadline">
          <DeadlinePicker value={deadline} onChange={setDeadline} />
        </div>
      )}
      {mode === 'poll' && (
        <>
          <div className="poll-build">
            {options.map((o, i) => (
              <div className="poll-build-row" key={o.id}>
                <input
                  value={o.text}
                  onChange={(e) => setOptions((rows) => rows.map((r) => (r.id === o.id ? { ...r, text: e.target.value } : r)))}
                  placeholder={i === 0 ? 'one answer' : i === 1 ? 'the other answer' : `answer ${i + 1}`}
                  maxLength={POLL_OPTION_MAX}
                  aria-label={`Poll option ${i + 1}`}
                  onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') void submit(); }}
                />
                <button className="poll-build-del" aria-label={`Remove option ${i + 1}`}
                  disabled={options.length <= POLL_MIN_OPTIONS}
                  onClick={() => setOptions((rows) => rows.filter((r) => r.id !== o.id))}>
                  <IconX size={12} />
                </button>
              </div>
            ))}
            {options.length < POLL_MAX_OPTIONS && (
              <button className="poll-build-add"
                onClick={() => { const id = optionId.current++; setOptions((rows) => [...rows, { id, text: '' }]); }}>
                + another option
              </button>
            )}
          </div>
          {/* the close time is optional for a poll; the picker's copy about a
              clock starting reads the same either way, so it is not forked */}
          <div className="pledge-deadline">
            <DeadlinePicker value={closesAt} onChange={setClosesAt} />
          </div>
        </>
      )}
      {preview && (
        <div className="composer-img-preview">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="attached" />
          <button aria-label="Remove image" onClick={() => { setFile(null); setPreview(null); }}><IconX /></button>
        </div>
      )}
      {/* Mentions never gate the button — they are a side effect of posting, and
          a post held hostage over an @ is a post the member loses. These lines
          exist so nothing about the outcome is a surprise AFTER publishing: a
          throttled blast is skipped silently in the database on purpose (raising
          would throw away everything they wrote), so saying so here is the only
          warning there is. */}
      {parsed.everyone && (blastBlockedUntil
        ? (
          <div className="mention-warn">
            <b>@everyone will not go out.</b> you already called the room —
            {' '}{timeLeft(blastBlockedUntil)} on the cooldown. the post publishes as
            normal; the room just stays asleep.
          </div>
        ) : (
          <div className="mention-warn">
            @everyone wakes all 500 phones. once a day, logged under your name —
            make it worth the interruption.
          </div>
        ))}
      {parsed.overflow.length > 0 && (
        <div className="mention-warn">
          {MENTION_MAX_USERS} names is the ceiling on one post, so{' '}
          {parsed.overflow.map((h) => `@${h}`).join(', ')}{' '}
          {parsed.overflow.length === 1 ? 'does not get' : 'do not get'} a notification.
          naming the room one at a time is still calling the room.
        </div>
      )}
      <div className="composer-foot">
        <div className="composer-tools">
          {/* hidden in poll mode: a poll is a question and a list of answers,
              and create_poll takes no image */}
          {mode !== 'poll' && (
            <>
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pickImage(e.target.files?.[0])} />
              <button className="icon-btn" aria-label="Attach image" title="Attach image" onClick={() => fileRef.current?.click()}>
                <IconImage />
              </button>
            </>
          )}
          <span className={`char-count${over ? ' over' : ''}`} style={{ marginLeft: 6 }}>{body.length}/{POST_MAX}</span>
          {mode === 'poll' && pollReason && (
            <span className={`char-count${over || pollDupes ? ' over' : ''}`}>· {pollReason}</span>
          )}
        </div>
        <button className="btn btn-primary btn-sm" disabled={!canSubmit} onClick={() => void submit()}>
          {busy ? (mode === 'poll' ? 'Asking…' : 'Posting…') : mode === 'poll' ? 'Ask it' : mode === 'pledge' ? 'Pledge it' : 'Post'}
        </button>
      </div>
    </div>
  );
}
