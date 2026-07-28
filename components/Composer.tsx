'use client';
import { useRef, useState } from 'react';
import { createPost } from '@/lib/data';
import { POST_MAX, Profile } from '@/lib/types';
import { IconImage, IconRealness, IconSend, IconX } from './Icon';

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
      setBody(''); setFile(null); setPreview(null); setDeadline(''); setMode('post');
      onPosted();
    } finally { setBusy(false); }
  }

  return (
    <div className="composer">
      <div className="composer-tabs" role="tablist" aria-label="Post type">
        <button role="tab" aria-selected={mode === 'post'} className={`composer-tab${mode === 'post' ? ' on' : ''}`} onClick={() => setMode('post')}>
          Post
        </button>
        <button role="tab" aria-selected={mode === 'pledge'} className={`composer-tab${mode === 'pledge' ? ' on' : ''}`} onClick={() => setMode('pledge')}>
          <IconRealness /> Pledge
        </button>
        {mode === 'pledge' && <span className="composer-tab-hint">say it in public. deliver proof before it expires. the circle keeps score.</span>}
      </div>
      <div className="composer-body">
        <div className="avatar">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={me.avatar_url || '/assets/avatar-a1.svg'} alt="" />
        </div>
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
          <span className="pd-label">expires</span>
          {QUICK.map((q) => (
            <button key={q.label} className={`pd-chip${deadline && Math.abs(new Date(deadline).getTime() - Date.now() - q.hours * 3600_000) < 90_000 ? ' on' : ''}`} onClick={() => quick(q.hours)}>
              {q.label}
            </button>
          ))}
          <input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} aria-label="Pledge deadline" />
          {!deadlineValid && deadline && <span className="pd-bad">must be in the future</span>}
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
