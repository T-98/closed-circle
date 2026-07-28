'use client';
import * as Tabs from '@radix-ui/react-tabs';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { createPost } from '@/lib/data';
import { POST_MAX, Profile, timeLeft } from '@/lib/types';
import { IconImage, IconRealness, IconSend, IconX } from './Icon';
import { Avatar } from './primitives';
import DeadlinePicker from './DeadlinePicker';

type Mode = 'post' | 'pledge';

export default function Composer({ me, onPosted }: { me: Profile; onPosted: () => void }) {
  const [mode, setMode] = useState<Mode>('post');
  const [body, setBody] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [deadline, setDeadline] = useState<string | null>(null);   // ISO string
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function pickImage(f: File | undefined) {
    if (!f || !f.type.startsWith('image/')) return;
    setFile(f);
    const r = new FileReader();
    r.onload = () => setPreview(String(r.result));
    r.readAsDataURL(f);
  }

  const deadlineIso = deadline;
  const deadlineValid = mode !== 'pledge' || (!!deadlineIso && new Date(deadlineIso).getTime() > Date.now());
  const over = body.length > POST_MAX;
  const canSubmit = (body.trim().length > 0 || !!file) && !over && deadlineValid && !busy;

  async function submit() {
    if (!canSubmit) return;
    setBusy(true);
    try {
      await createPost(body.trim(), file, mode === 'pledge' ? deadlineIso : null);
      toast(mode === 'pledge' ? 'Pledged. The circle is watching the clock with you.' : 'Posted to the table.');
      setBody(''); setFile(null); setPreview(null); setDeadline(null); setMode('post');
      onPosted();
    } catch (e) {
      /* keep the draft; tell the truth about what went wrong */
      toast.error(e instanceof Error ? e.message : 'Could not post. Try again.');
    } finally { setBusy(false); }
  }

  return (
    <div className="composer">
      <Tabs.Root value={mode} onValueChange={(v) => setMode(v as Mode)}>
        <Tabs.List className="composer-tabs" aria-label="Post type">
          <Tabs.Trigger value="post" className="composer-tab">Post</Tabs.Trigger>
          <Tabs.Trigger value="pledge" className="composer-tab"><IconRealness /> Pledge</Tabs.Trigger>
          {mode === 'pledge' && <span className="composer-tab-hint">deliver proof before it expires. the circle keeps score.</span>}
        </Tabs.List>
      </Tabs.Root>
      <div className="composer-body">
        <Avatar src={me.avatar_url} name={me.name} size={40} />
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={mode === 'post' ? 'How did today actually go?' : 'What will you have done — and shown — before this expires?'}
          aria-label={mode === 'post' ? 'Write a post' : 'Write a pledge'}
          onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') void submit(); }}
        />
      </div>
      {mode === 'pledge' && (
        <div className="pledge-deadline">
          <DeadlinePicker value={deadline} onChange={setDeadline} />
        </div>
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
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pickImage(e.target.files?.[0])} />
          <button className="icon-btn" aria-label="Attach image" title="Attach image" onClick={() => fileRef.current?.click()}>
            <IconImage />
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <span className={`char-count${over ? ' over' : ''}`}>{body.length}/{POST_MAX}</span>
          <button className="btn btn-primary" disabled={!canSubmit} onClick={() => void submit()}>
            <IconSend /> {busy ? 'Posting…' : mode === 'pledge' ? 'Pledge it' : 'Post'}
          </button>
        </div>
      </div>
    </div>
  );
}
