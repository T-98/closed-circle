'use client';
/* Radix primitives, skinned with the house design system.
   This is the shadcn approach — Radix behavior, our clothes. */
import * as RTooltip from '@radix-ui/react-tooltip';
import * as RDropdown from '@radix-ui/react-dropdown-menu';
import * as RDialog from '@radix-ui/react-dialog';
import * as RAvatar from '@radix-ui/react-avatar';
import * as RPopover from '@radix-ui/react-popover';
import { ReactNode } from 'react';

/* ---------- Tooltip ---------- */
export function TooltipProvider({ children }: { children: ReactNode }) {
  return <RTooltip.Provider delayDuration={350} skipDelayDuration={200}>{children}</RTooltip.Provider>;
}

export function Tip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <RTooltip.Root>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal>
        <RTooltip.Content className="tt" sideOffset={7}>
          {label}
          <RTooltip.Arrow className="tt-arrow" />
        </RTooltip.Content>
      </RTooltip.Portal>
    </RTooltip.Root>
  );
}

/* ---------- Avatar (with initials fallback) ---------- */
export function Avatar({ src, name, size = 40, ring = false, className = '' }:
  { src?: string | null; name: string; size?: number; ring?: boolean; className?: string }) {
  const initials = name.split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '•';
  const core = (
    <RAvatar.Root className={`avx ${className}`} style={{ width: size, height: size }}>
      {src ? <RAvatar.Image className="avx-img" src={src} alt="" /> : null}
      <RAvatar.Fallback className="avx-fb" delayMs={src ? 300 : 0} style={{ fontSize: Math.max(10, size * 0.34) }}>
        {initials}
      </RAvatar.Fallback>
    </RAvatar.Root>
  );
  /* the realness ring — earned at 20+, never bought */
  if (!ring) return core;
  return <span className="avx-ring" title="Realness 20+">{core}</span>;
}

/* ---------- Dropdown menu ---------- */
export function Menu({ trigger, items }: {
  trigger: ReactNode;
  items: { label: ReactNode; onSelect?: () => void; danger?: boolean; separatorAbove?: boolean }[];
}) {
  return (
    <RDropdown.Root>
      <RDropdown.Trigger asChild>{trigger}</RDropdown.Trigger>
      <RDropdown.Portal>
        <RDropdown.Content className="dd" sideOffset={9} align="end">
          {items.map((it, i) => (
            <div key={i}>
              {it.separatorAbove && <RDropdown.Separator className="dd-sep" />}
              <RDropdown.Item className={`dd-item${it.danger ? ' danger' : ''}`} onSelect={it.onSelect}>
                {it.label}
              </RDropdown.Item>
            </div>
          ))}
        </RDropdown.Content>
      </RDropdown.Portal>
    </RDropdown.Root>
  );
}

/* ---------- Image lightbox ---------- */
export function Lightbox({ src, alt, children }: { src: string; alt: string; children: ReactNode }) {
  return (
    <RDialog.Root>
      <RDialog.Trigger asChild>{children}</RDialog.Trigger>
      <RDialog.Portal>
        <RDialog.Overlay className="lb-overlay" />
        <RDialog.Content className="lb-content" aria-describedby={undefined}>
          <RDialog.Title className="sr-only">{alt || 'Image'}</RDialog.Title>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={alt} />
          <RDialog.Close className="lb-close" aria-label="Close">esc</RDialog.Close>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

/* ---------- Popover ---------- */
export function Pop({ trigger, children, align = 'start' }: { trigger: ReactNode; children: ReactNode; align?: 'start' | 'center' | 'end' }) {
  return (
    <RPopover.Root>
      <RPopover.Trigger asChild>{trigger}</RPopover.Trigger>
      <RPopover.Portal>
        <RPopover.Content className="pop" sideOffset={9} align={align}>
          {children}
        </RPopover.Content>
      </RPopover.Portal>
    </RPopover.Root>
  );
}

export { Root as PopRoot, Trigger as PopTrigger, Content as PopContent, Portal as PopPortal, Close as PopClose } from '@radix-ui/react-popover';
