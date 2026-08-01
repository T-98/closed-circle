'use client';
import * as Tabs from '@radix-ui/react-tabs';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { createPoll, createPost } from '@/lib/data';
import { POLL_MAX_OPTIONS, POLL_MIN_OPTIONS, POLL_OPTION_MAX, POST_MAX, Profile } from '@/lib/types';
import { IconComment, IconImage, IconRealness, IconX } from './Icon';
import { Seal } from './Seal';
import DeadlinePicker from './DeadlinePicker';

type Mode = 'post' | 'pledge' | 'poll';

/* An option row carries its own id. Keying the inputs by array index makes
   React reuse the wrong DOM node when a middle row is deleted, and the text
   visibly jumps up a row. */
type OptionRow = { id: number; text: string };

export default function Composer({ me, onPosted }: { me: Profile; onPosted: () => void }) {
  const [mode, setMode] = useState<Mode>('post');
  const [body, setBody] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [deadline, setDeadline] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  /* poll state, kept entirely separate from the pledge clock */
  const optionId = useRef(0);
  const [options, setOptions] = useState<OptionRow[]>(() => freshOptions());
  const [closesAt, setClosesAt] = useState<string | null>(null);

  /* two blank rows — the floor a poll is allowed to have */
  function freshOptions(): OptionRow[] {
    return Array.from({ length: POLL_MIN_OPTIONS }, () => ({ id: optionId.current++, text: '' }));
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
    setDeadline(null);
    setClosesAt(null);
    setOptions(freshOptions());
    /* polls carry no image in this design — create_poll is passed null */
    if (next === 'poll') { setFile(null); setPreview(null); }
  }

  function resetAll() {
    setBody(''); setFile(null); setPreview(null);
    setDeadline(null); setClosesAt(null); setOptions(freshOptions());
    setMode('post');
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
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={mode === 'post' ? 'How did today actually go?'
            : mode === 'poll' ? 'What are you actually asking the circle?'
              : 'What will you have done — and shown — before this expires?'}
          aria-label={mode === 'post' ? 'Write a post' : mode === 'poll' ? 'Write a poll question' : 'Write a pledge'}
          onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') void submit(); }}
        />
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
