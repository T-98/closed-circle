/* Four for the heart, three for the roast. Friends don't only clap. */
export type ReactionKind = 'respect' | 'real' | 'felt' | 'ship' | 'cap' | 'cope' | 'cooked';
export const REACTION_KINDS: ReactionKind[] = ['respect', 'real', 'felt', 'ship', 'cap', 'cope', 'cooked'];
export const REACTION_LABELS: Record<ReactionKind, string> = {
  respect: 'Respect',
  real: 'Real',
  felt: 'Felt this',
  ship: 'Ship it',
  cap: 'Cap',
  cope: 'Cope',
  cooked: 'Cooked',
};
/** Tooltip copy — where the roast lives. */
export const REACTION_HINTS: Record<ReactionKind, string> = {
  respect: 'Respect',
  real: 'Real',
  felt: 'Felt this',
  ship: 'Ship it',
  cap: 'Cap — not buying it',
  cope: 'Cope — and you know it',
  cooked: 'Cooked — pack it up, founder',
};

export type PostKind = 'post' | 'pledge';
export type PledgeStatus = 'open' | 'delivered' | 'lapsed';

/** Realness lost when a pledge expires with no proof. */
export const LAPSE_PENALTY = 5;

export interface Profile {
  id: string;
  handle: string;
  name: string;
  headline: string;
  bio: string;
  avatar_url: string;
  cover_url: string;
  seat_no: number;
  realness: number;
}

export interface Comment {
  id: string;
  post_id: string;
  parent_id: string | null;
  body: string;
  created_at: string;
  author: Profile;
}

export interface Post {
  id: string;
  kind: PostKind;
  body: string;
  image_url: string | null;
  created_at: string;
  author: Profile;
  reactions: Record<ReactionKind, number>;
  myReactions: ReactionKind[];
  commentCount: number;
  /* pledge fields */
  deadline: string | null;
  proof_body: string | null;
  proof_image_url: string | null;
  proof_at: string | null;
  lapsed: boolean;
  checkCount: number;
  iChecked: boolean;
  verdictUp: number;
  verdictDown: number;
  myVerdict: 1 | -1 | 0;
  /** Set by the ranker: why this item is placed where it is. */
  whyRanked?: 'verdict' | 'closing' | 'unanswered' | null;
}

/** One member's reactions to one post — for the who-reacted panel. */
export interface Reactor { profile: Profile; kinds: ReactionKind[] }

/* ---------- realness checks center ---------- */
export interface CheckPledge {
  id: string;
  body: string;
  kind: PostKind;
  deadline: string | null;
  proof_at: string | null;
  lapsed: boolean;
  author: Profile;
  /* the conclusion: verdicts move points, lapses drain them */
  verdictUp: number;
  verdictDown: number;
  myVerdict: 1 | -1 | 0;
}
export interface CheckEntry {
  /** The person on the other side of the check. */
  other: Profile;
  pledge: CheckPledge;
  checked_at: string;
}

/* ---------- notifications ---------- */
export type NotifKind = 'reaction' | 'comment' | 'check' | 'verdict' | 'proof' | 'lapse';
export interface Notification {
  id: string;
  kind: NotifKind;
  meta: string;              // reaction kind, verdict value, etc.
  post_id: string | null;
  excerpt: string;           // first line of the post involved
  seen: boolean;
  created_at: string;
  actor: Profile;
}

/** One sentence per notification kind — the circle speaks plainly. */
export function notifText(n: Notification): string {
  switch (n.kind) {
    case 'reaction': {
      const label = REACTION_LABELS[n.meta as ReactionKind] || n.meta;
      return `${n.actor.name} reacted ${label ? `“${label}”` : ''} to your post`;
    }
    case 'comment': return `${n.actor.name} commented on your post`;
    case 'check': return `${n.actor.name} is checking your pledge — show us`;
    case 'verdict': return n.meta === '-1'
      ? `${n.actor.name} judged your proof: Not it (−1 realness)`
      : `${n.actor.name} judged your proof: Real (+1 realness)`;
    case 'proof': return `${n.actor.name} delivered proof on a pledge you’re checking — judge it`;
    case 'lapse': return `Your pledge lapsed with no proof — −${LAPSE_PENALTY} realness`;
  }
}

/** A member's one invite. Minted once, spent once. */
export interface MyInvite {
  code: string;
  used_at: string | null;
  used_by_name: string | null;
  used_by_handle: string | null;
}

export interface SeatStats { claimed: number; total: number; }
export interface SessionUser { id: string; email?: string; }

export const POST_MAX = 2000;
export const COMMENT_MAX = 600;

export function pledgeStatus(p: Pick<Post, 'kind' | 'deadline' | 'proof_at' | 'lapsed'>): PledgeStatus | null {
  if (p.kind !== 'pledge') return null;
  if (p.proof_at) return 'delivered';
  if (p.lapsed || (p.deadline && new Date(p.deadline).getTime() < Date.now())) return 'lapsed';
  return 'open';
}

/** Negative realness has a name. Founders understand. */
export function realnessLabel(n: number): string | null {
  return n < 0 ? 'pre-revenue' : null;
}

export function timeAgo(iso: string): string {
  const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function timeLeft(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'expired';
  const m = Math.floor(ms / 60000);
  if (m < 60) return `${m}m left`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m left`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h left`;
}
