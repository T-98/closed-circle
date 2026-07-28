'use client';
import * as Tabs from '@radix-ui/react-tabs';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { createPost } from '@/lib/data';
import { POST_MAX, Profile, timeLeft } from '@/lib/types';
import { IconImage, IconRealness, IconSend, IconX } from './Icon';
import { Avatar, Pop } from './primitives';

type Mode = 'post' | 'pledge';
const QUICK: { label: string; hours: number }[] = [
  { label: '24h', hours: 24 },
  { label: '3 days', hours: 72 },
  { label: '1 week', hours: 168 },
];

export default function Composer({ me, onPosted }: { me: Profile; onPosted: () => void }) {
  const [mode, setMode] = useState<Mode>('post');
  const [body, setBody] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [deadline, setDeadline] = useState<string>('');   // datetime-local value
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function pickImage(f: File | undefined) {
    if (!f || !f.type.startsWith('image/')) return;
    setFile(f);
    const r = new FileReader();
    r.onload = () => setPreview(String(r.result));
    r.readAsDataURL(f);
  }

  function quick(hours: number) {
    const d = new Date(Date.now() + hours * 3600_000);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    setDeadline(d.toISOString().slice(0, 16));
  }

  const deadlineIso = deadline ? new Date(deadline).toISOString() : null;
  const deadlineValid = mode !== 'pledge' || (!!deadlineIso && new Date(deadlineIso).getTime() > Date.now());
  const over = body.length > POST_MAX;
  const canSubmit = (body.trim().length > 0 || !!file) && !over && deadlineValid && !busy;

  async function submit() {
    if (!canSubmit) return;
    setBusy(true);
    try {
      await createPost(body.trim(), file, mode === 'pledge' ? deadlineIso : null);
      toast(mode === 'pledge' ? 'Pledged. The circle is watching the clock with you.' : 'Posted to the table.');
      setBody(''); setFile(null); setPreview(null); setDeadline(''); setMode('post');
      onPosted();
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
          <Pop
            trigger={
              <button className={`pd-trigger${deadlineIso && deadlineValid ? ' set' : ''}`}>
                <IconRealness size={12} />
                {deadlineIso && deadlineValid ? `expires ${timeLeft(deadlineIso).replace(' left', '')} from now` : 'set the expiry'}
              </button>
            }
          >
            <div className="pd-pop">
              <div className="pd-label">the clock starts when you post</div>
              <div className="pd-chips">
                {QUICK.map((q) => (
                  <button key={q.label} className={`pd-chip${deadline && Math.abs(new Date(deadline).getTime() - Date.now() - q.hours * 3600_000) < 90_000 ? ' on' : ''}`} onClick={() => quick(q.hours)}>
                    {q.label}
                  </button>
                ))}
              </div>
              <input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} aria-label="Pledge deadline" />
              {!deadlineValid && deadline && <span className="pd-bad">must be in the future</span>}
            </div>
          </Pop>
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
