'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { signOut } from '@/lib/data';

interface Item { kind: string; label: string; act: () => void; }

export default function Palette({ myHandle }: { myHandle?: string | null }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const items: Item[] = [
    { kind: 'go', label: 'Feed — the table', act: () => router.push('/feed') },
    ...(myHandle ? [{ kind: 'go', label: 'My profile', act: () => router.push(`/u/${myHandle}`) }] : []),
    { kind: 'do', label: 'New post', act: () => { router.push('/feed'); setTimeout(() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(), 350); } },
    { kind: 'go', label: 'Landing page', act: () => router.push('/') },
    { kind: 'do', label: 'Sign out', act: () => { void signOut(); } },
  ];
  const filtered = items.filter((i) => i.label.toLowerCase().includes(q.trim().toLowerCase()));

  const onKey = useCallback((e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); setQ(''); setSel(0); }
    else if (e.key === 'Escape') setOpen(false);
    else if (e.key === '/' && tag !== 'input' && tag !== 'textarea') { e.preventDefault(); setOpen(true); setQ(''); setSel(0); }
  }, []);

  useEffect(() => {
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onKey]);

  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 20); }, [open]);

  if (!open) return null;
  return (
    <div className="pal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="pal" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="pal-head">
          <input
            ref={inputRef} className="pal-input" placeholder="Type a command…" value={q}
            onChange={(e) => { setQ(e.target.value); setSel(0); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => (s + 1) % Math.max(1, filtered.length)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => (s - 1 + filtered.length) % Math.max(1, filtered.length)); }
              else if (e.key === 'Enter' && filtered[sel]) { setOpen(false); filtered[sel].act(); }
            }}
          />
          <kbd>esc</kbd>
        </div>
        <ul className="pal-list" role="listbox">
          {filtered.map((it, i) => (
            <li key={it.label} className={`pal-item${i === sel ? ' sel' : ''}`} role="option" aria-selected={i === sel}
              onMouseMove={() => setSel(i)} onClick={() => { setOpen(false); it.act(); }}>
              <span className="pal-kind">{it.kind}</span>
              <span className="pal-label">{it.label}</span>
            </li>
          ))}
        </ul>
        <div className="pal-foot"><span><kbd>↑↓</kbd> navigate</span><span><kbd>↵</kbd> select</span><span><kbd>esc</kbd> close</span></div>
      </div>
    </div>
  );
}
