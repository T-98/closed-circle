/* components/Seal.tsx — the realness seal.
   Replaces <Avatar /> everywhere. Identity is the score.
   Spec: design handoff REALNESS.md */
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
  if (t.min === -Infinity) return Math.min(1, Math.abs(r) / 10); // deeper red, deeper debt
  return Math.max(0.06, (r - t.min + 1) / (t.max - t.min + 1));  // never fully empty
}

export function Seal({ realness, size = 40, pulse = false }: { realness: number; size?: number; pulse?: boolean }) {
  const r = realness ?? 0;
  const t = tierOf(r);
  const deg = Math.round(fill(r) * 360);
  const glowing = r >= 20;

  return (
    <span
      className={`seal${glowing ? ' is-real' : ''}${pulse ? ' is-pulsing' : ''}`}
      data-tier={t.name}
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
      <span className="seal-num">{r}</span>
    </span>
  );
}
