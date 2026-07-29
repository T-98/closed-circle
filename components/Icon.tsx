/* Iconography — the existing hand-drawn set, normalised.
   Every icon: 20x20 box, 1.6 stroke, round caps and joins, secondary
   detail carried by strokeOpacity rather than a thinner stroke.
   The seven reaction glyphs were text characters in the redesign
   prototype; here they are the real set at the same optical weight
   as the interface icons. Drop-in replacement for components/Icon.tsx —
   the exports and signatures are unchanged, so no call sites move.
   NEW exports at the bottom: IconSeal (the realness mark used in the
   receipts header and the Real verdict) and IconClock. */
import { ReactionKind } from '@/lib/types';

const P = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

type S = { size?: number };

export function IconComment({ size = 16 }: S) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" {...P}>
      <path d="M3 4.5 h14 v9 h-8 l-3.5 3 v-3 H3 Z" />
      <line x1="6.5" y1="8" x2="13.5" y2="8" strokeOpacity="0.6" />
      <line x1="6.5" y1="10.8" x2="11" y2="10.8" strokeOpacity="0.6" />
    </svg>
  );
}

export function IconImage({ size = 17 }: S) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" {...P}>
      <rect x="3" y="3.5" width="14" height="13" rx="2.5" />
      <circle cx="7.2" cy="7.8" r="1.4" />
      <path d="M3.5 14 l4.3 -3.8 l3.4 3 l2.6 -2.2 l2.7 2.6" />
    </svg>
  );
}

export function IconSend({ size = 15 }: S) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" {...P}>
      <path d="M3 10 L17 3.5 L13 16.5 L10.2 11 L3 10 Z" />
      <line x1="10.2" y1="11" x2="17" y2="3.5" strokeOpacity="0.6" />
    </svg>
  );
}

export function IconSignOut({ size = 16 }: S) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" {...P}>
      <path d="M8 3.5 H4.5 v13 H8" />
      <path d="M12.5 6.5 L16 10 l-3.5 3.5" />
      <line x1="16" y1="10" x2="8" y2="10" />
    </svg>
  );
}

export function IconEdit({ size = 15 }: S) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" {...P}>
      <path d="M4 16 l1 -3.6 L13.6 3.8 a1.7 1.7 0 0 1 2.5 2.5 L7.5 15 Z" />
    </svg>
  );
}

export function IconX({ size = 14 }: S) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" {...P}>
      <line x1="5" y1="5" x2="15" y2="15" />
      <line x1="15" y1="5" x2="5" y2="15" />
    </svg>
  );
}

export function IconReact({ size = 15 }: S) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" {...P}>
      <circle cx="10" cy="10" r="7.2" />
      <line x1="7.2" y1="8" x2="7.2" y2="8.8" />
      <line x1="12.8" y1="8" x2="12.8" y2="8.8" />
      <path d="M6.8 12 a3.6 3.6 0 0 0 6.4 0" strokeOpacity="0.75" />
    </svg>
  );
}

export function IconBell({ size = 16 }: S) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" {...P}>
      <path d="M10 3 a4.6 4.6 0 0 1 4.6 4.6 v3.2 l1.6 2.7 H3.8 l1.6 -2.7 v-3.2 A4.6 4.6 0 0 1 10 3 Z" />
      <path d="M8.3 16.2 a1.8 1.8 0 0 0 3.4 0" strokeOpacity="0.6" />
    </svg>
  );
}

export function IconEye({ size = 16 }: S) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" {...P}>
      <path d="M2.5 10 C4.5 6.2 7 4.5 10 4.5 s5.5 1.7 7.5 5.5 c-2 3.8 -4.5 5.5 -7.5 5.5 s-5.5 -1.7 -7.5 -5.5 Z" />
      <circle cx="10" cy="10" r="2.3" strokeOpacity="0.7" />
    </svg>
  );
}

/* ---------- the realness mark ----------
   A notched seal around one honest heartbeat. Used three ways:
   the THE RECEIPTS header, the "Real" verdict chip, and anywhere the
   score needs a mark rather than the full <Seal /> component. */
export function IconRealness({ size = 15 }: S) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" {...P}>
      <circle cx="10" cy="10" r="7.6" strokeDasharray="3.2 2.2" />
      <path d="M5.5 10.5 h2.2 l1.2 -3.2 l1.9 6 l1.3 -2.8 h2.4" />
    </svg>
  );
}
export { IconRealness as IconSeal };

/* NEW — the pledge clock. Pairs with the pulsing dot on .s-open. */
export function IconClock({ size = 15 }: S) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" {...P}>
      <circle cx="10" cy="10" r="7.2" />
      <path d="M10 5.6 V10 l3 1.8" />
    </svg>
  );
}

/* ---------- reaction glyphs ----------
   respect: the nod — two raised chevrons
   real:    the level — a plumb line hitting center
   felt:    the pulse — one honest heartbeat
   ship:    the vector — up and to the right, grounded
   cap:     the hat itself
   cope:    the downward spiral
   cooked:  steam off the pan                                      */
export function ReactionIcon({ kind, size = 15 }: { kind: ReactionKind; size?: number }) {
  switch (kind) {
    case 'respect':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" {...P}>
          <path d="M4.5 11.5 L10 6.5 l5.5 5" />
          <path d="M4.5 16 L10 11 l5.5 5" strokeOpacity="0.55" />
        </svg>
      );
    case 'real':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" {...P}>
          <circle cx="10" cy="10" r="6.7" />
          <line x1="10" y1="1.8" x2="10" y2="5.2" />
          <circle cx="10" cy="10" r="2.6" strokeOpacity="0.6" />
        </svg>
      );
    case 'felt':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" {...P}>
          <path d="M2.5 10.5 h4 l2 -5.5 l3 10 l2 -4.5 h4" />
        </svg>
      );
    case 'ship':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" {...P}>
          <path d="M4.5 12.5 L10 4.5 l5.5 8" />
          <line x1="5.5" y1="16" x2="14.5" y2="16" strokeOpacity="0.55" />
        </svg>
      );
    case 'cap':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" {...P}>
          <path d="M4 11.5 a6 6 0 0 1 12 0" />
          <path d="M16 11.5 h2.5 l-1 2 h-13.5 Z" strokeOpacity="0.85" />
          <line x1="10" y1="5.5" x2="10" y2="4" strokeOpacity="0.6" />
        </svg>
      );
    case 'cope':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" {...P}>
          <path d="M10 9.5 a1.8 1.8 0 0 1 1.8 1.8 a3 3 0 0 1 -3 3 a4.6 4.6 0 0 1 -4.6 -4.6 a6.2 6.2 0 0 1 6.2 -6.2 a7 7 0 0 1 6.6 4.7" />
        </svg>
      );
    case 'cooked':
      return (
        <svg width={size} height={size} viewBox="0 0 20 20" {...P}>
          <path d="M3.5 13 h10 a2 2 0 0 1 -2 2.6 h-6 a2 2 0 0 1 -2 -2.6 Z" />
          <line x1="13.5" y1="13.6" x2="17" y2="12.6" strokeOpacity="0.85" />
          <path d="M6.5 10.5 c-0.8 -1.4 0.8 -2 0 -3.4" strokeOpacity="0.6" />
          <path d="M10.5 10.5 c-0.8 -1.4 0.8 -2 0 -3.4" strokeOpacity="0.6" />
        </svg>
      );
  }
}

/* ---------- provider marks (mono, on-theme) — kept from v1 ---------- */
export function ProviderIcon({ provider }: { provider: 'google' | 'apple' | 'twitter' | 'linkedin_oidc' }) {
  const common = { width: 18, height: 18, viewBox: '0 0 24 24' };
  switch (provider) {
    case 'google':
      return (
        <svg {...common} fill="none" stroke="currentColor" strokeWidth={1.7}>
          <circle cx="12" cy="12" r="8.6" />
          <path d="M12 12 h8.4 M12 12 v-8.4" strokeOpacity="0.55" />
          <path d="M20.6 12 a8.6 8.6 0 0 1 -14.7 6.1" />
        </svg>
      );
    case 'apple':
      return (
        <svg {...common} fill="currentColor">
          <path d="M16.7 12.9c0-2.4 2-3.6 2.1-3.7-1.1-1.7-2.9-1.9-3.5-1.9-1.5-.2-2.9.9-3.7.9-.8 0-1.9-.9-3.2-.9-1.6 0-3.1 1-4 2.4-1.7 2.9-.4 7.3 1.2 9.7.8 1.2 1.8 2.5 3 2.4 1.2 0 1.7-.8 3.1-.8 1.4 0 1.9.8 3.2.8 1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8-.1 0-2.5-1-2.5-3.7zM14.4 5.6c.7-.8 1.1-1.9 1-3.1-1 .1-2.2.7-2.9 1.5-.6.7-1.2 1.9-1 3 1.1.1 2.2-.6 2.9-1.4z" />
        </svg>
      );
    case 'twitter':
      return (
        <svg {...common} fill="currentColor">
          <path d="M18.9 2h3.4l-7.4 8.5L23.6 22h-6.8l-5.3-7-6.1 7H2l7.9-9.1L1.6 2h7l4.8 6.3L18.9 2zm-1.2 18h1.9L7.6 3.9H5.6L17.7 20z" />
        </svg>
      );
    case 'linkedin_oidc':
      return (
        <svg {...common} fill="currentColor">
          <path d="M4.98 3.5C4.98 4.88 3.87 6 2.5 6S0 4.88 0 3.5 1.12 1 2.5 1s2.48 1.12 2.48 2.5zM.24 8.31h4.52V23H.24V8.31zM8.34 8.31h4.33v2h.06c.6-1.14 2.08-2.34 4.28-2.34 4.58 0 5.42 3.01 5.42 6.92V23h-4.51v-7.1c0-1.7-.03-3.88-2.37-3.88-2.37 0-2.73 1.85-2.73 3.76V23H8.34V8.31z" />
        </svg>
      );
  }
}
