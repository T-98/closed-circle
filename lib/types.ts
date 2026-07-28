export type ReactionKind = 'respect' | 'real' | 'felt' | 'ship';
export const REACTION_KINDS: ReactionKind[] = ['respect', 'real', 'felt', 'ship'];
export const REACTION_LABELS: Record<ReactionKind, string> = {
  respect: 'Respect',
  real: 'Real',
  felt: 'Felt this',
  ship: 'Ship it',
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
  whyRanked?: 'verdict' | 'closing' | null;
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
