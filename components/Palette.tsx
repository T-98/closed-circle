'use client';
/* ⌘K — built on cmdk, the same primitive behind Vercel and Linear's palettes. */
import { Command } from 'cmdk';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { signOut } from '@/lib/data';

export default function Palette({ myHandle }: { myHandle?: string | null }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  const onKey = useCallback((e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); }
    else if (e.key === '/' && tag !== 'input' && tag !== 'textarea' && !open) { e.preventDefault(); setOpen(true); }
  }, [open]);

  useEffect(() => {
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onKey]);

  function go(fn: () => void) { setOpen(false); fn(); }

  if (!open) return null;
  return (
    <div className="pal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <Command className="pal" label="Command palette" loop>
        <div className="pal-head">
          <span className="pal-caret">▍</span>
          <Command.Input className="pal-input" placeholder="Type a command…" autoFocus />
          <kbd>esc</kbd>
        </div>
        <Command.List className="pal-list">
          <Command.Empty className="pal-empty">Nothing matches. The circle is small on purpose.</Command.Empty>
          <Command.Group heading="Go" className="pal-group">
            <Command.Item className="pal-item" onSelect={() => go(() => router.push('/feed'))}>
              <span className="pal-kind">go</span>Feed
            </Command.Item>
            <Command.Item className="pal-item" onSelect={() => go(() => router.push('/checks'))}>
              <span className="pal-kind">go</span>Realness checks
            </Command.Item>
            <Command.Item className="pal-item" onSelect={() => go(() => router.push('/notifications'))}>
              <span className="pal-kind">go</span>Notifications
            </Command.Item>
            <Command.Item className="pal-item" onSelect={() => go(() => router.push('/circle'))}>
              <span className="pal-kind">go</span>The circle — leaderboard &amp; your invite
            </Command.Item>
            {myHandle && (
              <Command.Item className="pal-item" onSelect={() => go(() => router.push(`/u/${myHandle}`))}>
                <span className="pal-kind">go</span>My profile
              </Command.Item>
            )}
            <Command.Item className="pal-item" onSelect={() => go(() => router.push('/'))}>
              <span className="pal-kind">go</span>Landing page
            </Command.Item>
          </Command.Group>
          <Command.Group heading="Do" className="pal-group">
            <Command.Item className="pal-item" onSelect={() => go(() => {
              router.push('/feed');
              setTimeout(() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(), 350);
            })}>
              <span className="pal-kind">do</span>New post
            </Command.Item>
            <Command.Item className="pal-item" onSelect={() => go(() => { void signOut(); })}>
              <span className="pal-kind">do</span>Sign out
            </Command.Item>
          </Command.Group>
        </Command.List>
        <div className="pal-foot"><span><kbd>↑↓</kbd> navigate</span><span><kbd>↵</kbd> select</span><span><kbd>esc</kbd> close</span></div>
      </Command>
    </div>
  );
}
