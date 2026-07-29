/* components/Seal.tsx — the realness seal.
   The ring is the public signal: tier color + fill give a vague read of
   standing at a glance. The exact score is deliberately NOT shown here —
   it lives on the profile page only. Inside the ring: the member's
   photo, or their initials.  showNum is for the profile header and the
   landing scoreboard demo, where the number is the point. */
'use client';

export type Tier = {
  name: 'pre-revenue' | 'unproven' | 'holding' | 'real' | 'load-bearing';
  color: string;
  min: number;
  max: number;
};

export const TIERS: Tier[] = [
  { name: 'pre-revenue',  color: 'var(--tier-pre)',    min: -Infinity, max: -1 },
  { name: 'unproven',     color: 'var(--tier-unprov)', min: 0,   max: 4 },
  { name: 'holding',      color: 'var(--tier-hold)',   min: 5,   max: 19 },
  { name: 'real',         color: 'var(--tier-real)',   min: 20,  max: 49 },
  { name: 'load-bearing', color: 'var(--tier-load)',   min: 50,  max: Infinity },
];

export function tierOf(r: number): Tier {
  return TIERS.find((t) => r >= t.min && r <= t.max) ?? TIERS[1];
}

/* how full the ring is WITHIN the current tier — it empties on the
   way down, which is the point. */
function fill(r: number): number {
  const t = tierOf(r);
  if (t.max === Infinity) return 1;
  if (t.min === -Infinity) return Math.min(1, Math.abs(r) / 10);
  return Math.max(0.06, (r - t.min + 1) / (t.max - t.min + 1));
}

export function Seal({ realness, size = 40, pulse = false, src = null, name = '', showNum = false }: {
  realness: number; size?: number; pulse?: boolean;
  src?: string | null; name?: string; showNum?: boolean;
}) {
  const r = realness ?? 0;
  const t = tierOf(r);
  const deg = Math.round(fill(r) * 360);
  const glowing = r >= 20;
  const initials = name.split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();

  return (
    <span
      className={`seal${glowing ? ' is-real' : ''}${pulse ? ' is-pulsing' : ''}`}
      data-tier={t.name}
      title={t.name}
      style={
        {
          '--s': `${size}px`,
          '--tier': t.color,
          '--fill-deg': `${deg}deg`,
          '--seal-dash': glowing
            ? `color-mix(in oklch, ${t.color} 35%, transparent)`
            : 'rgba(255,255,255,.09)',
          padding: size >= 44 ? 2.5 : 2,
        } as React.CSSProperties
      }
    >
      <span className="seal-num">
        {src
          /* eslint-disable-next-line @next/next/no-img-element */
          ? <img className="seal-img" src={src} alt="" />
          : showNum
            ? r
            : <span className="seal-init">{initials || '•'}</span>}
      </span>
    </span>
  );
}
