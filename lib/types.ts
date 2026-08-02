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

export type PostKind = 'post' | 'pledge' | 'poll';

/* A pledge's four states. The middle one is the whole point:
   proof is in, but the clock is still running, so NOTHING is final.
   Verdicts cast while `delivered` are recorded as signal and move zero
   realness. Only `concluded` and `lapsed` touch the score. */
export type PledgeStatus = 'open' | 'delivered' | 'concluded' | 'lapsed';

/** Realness lost when a pledge expires with no proof. */
export const LAPSE_PENALTY = 5;

/* ---------- polls ---------- */
export const POLL_MIN_OPTIONS = 2;
export const POLL_MAX_OPTIONS = 6;
export const POLL_OPTION_MAX = 120;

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

/* ---------- proof: one entry per upload ----------
   A pledge used to hold exactly one proof, inline on the post row. A
   pledge about doing the thing EVERY DAY needs a log, not a single
   receipt — so proof is now an append-only list, each entry stamped by
   the server with the day of the pledge window it landed on. The legacy
   inline columns are still read, and back-filled into this list, so
   pledges posted before the change keep their receipts. */
export interface ProofEntry {
  id: string;
  body: string | null;
  image_url: string | null;
  /** 1-based day of the pledge window. Day 1 is the day it was pledged. */
  day_index: number;
  /** Calendar day the entry landed, YYYY-MM-DD. Server-stamped. */
  day_date: string;
  created_at: string;
}

/** One day of a pledge's proof log — several images can share a day. */
export interface ProofDay {
  day_index: number;
  day_date: string;
  entries: ProofEntry[];
}

/* ---------- polls ---------- */
export interface PollOption {
  id: string;
  idx: number;
  label: string;
  votes: number;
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
  /** When the pledge concluded and its realness was actually applied.
      Null while the clock still runs — verdicts before this are signal only. */
  settled_at: string | null;
  /** The realness the settlement moved. Zero until settled. */
  settled_delta: number;
  /** The proof log, oldest first. Empty on a pledge with nothing shown yet. */
  proofs: ProofEntry[];
  /* poll fields — `deadline` doubles as the poll's close time */
  poll: PollOption[];
  myVote: string | null;
  voteTotal: number;
  /** Set by the ranker: why this item is placed where it is. */
  whyRanked?: 'verdict' | 'closing' | 'unanswered' | 'unvoted' | null;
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
  settled_at: string | null;
  settled_delta: number;
  author: Profile;
  /* the running tally. It only becomes the score at the deadline. */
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

/* ---------- mentions ----------
   `@handle` taps one member on the shoulder; `@everyone` taps all 500.
   The second one is a loaded gun in a room this size, so it is rate
   limited per member, and a post cannot smuggle a broadcast past that
   limit by naming twenty people individually either.

   Parsing happens in the DATABASE, from the stored body, not from a list
   the client hands over — otherwise anyone could POST a mention payload
   naming everybody without typing a single @. These helpers exist so the
   composer can preview and warn using the same rules the trigger will
   apply; the SQL is the authority. */
export const EVERYONE_HANDLE = 'everyone';
/** One broadcast per member per day. Tune or lift — see the migration. */
export const EVERYONE_COOLDOWN_HOURS = 24;
/** Naming people one by one must not become an unthrottled @everyone. */
export const MENTION_MAX_USERS = 10;

/* Mirrors the Postgres pattern. Leading boundary keeps `foo@bar.com` from
   reading as a mention of `bar`; handles match the profiles constraint
   `^[a-z0-9-]{2,30}$`. Postgres has no lookbehind, hence a captured
   boundary group rather than `(?<!...)`. */
/* `/` is in the excluded boundary set so a pasted URL does not mention anybody:
   `x.com/@ana` is a link, not a summons. MUST stay byte-identical to the
   pattern in fan_mentions() — if they drift, the composer previews one thing
   and the trigger fires another. */
export const MENTION_RE = /(^|[^A-Za-z0-9_/])@([A-Za-z0-9-]{2,30})/g;

export interface ParsedMentions {
  /** Distinct lowercased handles, in first-appearance order, capped. */
  handles: string[];
  everyone: boolean;
  /** Handles dropped by MENTION_MAX_USERS — surfaced, never silent. */
  overflow: string[];
}

export function parseMentions(body: string): ParsedMentions {
  const seen: string[] = [];
  let everyone = false;
  for (const m of body.matchAll(MENTION_RE)) {
    const h = m[2].toLowerCase();
    if (h === EVERYONE_HANDLE) { everyone = true; continue; }
    if (!seen.includes(h)) seen.push(h);
  }
  return {
    handles: seen.slice(0, MENTION_MAX_USERS),
    everyone,
    overflow: seen.slice(MENTION_MAX_USERS),
  };
}

/* ---------- notifications ---------- */
export type NotifKind =
  | 'reaction' | 'comment' | 'check' | 'verdict' | 'proof' | 'lapse' | 'settled'
  | 'mention' | 'everyone';
export interface Notification {
  id: string;
  kind: NotifKind;
  meta: string;              // reaction kind, verdict value, settled delta, etc.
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
    /* Deliberately not "+1 realness": nothing moves until the clock stops. */
    case 'verdict': return n.meta === '-1'
      ? `${n.actor.name} judged your proof: Not it — counted when the clock stops`
      : `${n.actor.name} judged your proof: Real — counted when the clock stops`;
    case 'proof': return `${n.actor.name} added proof to a pledge you’re checking — judge it`;
    case 'lapse': return `Your pledge lapsed with no proof — −${LAPSE_PENALTY} realness`;
    /* meta carries 'post' or 'comment' — where the @ was typed. */
    case 'mention': return n.meta === 'comment'
      ? `${n.actor.name} mentioned you in a comment`
      : `${n.actor.name} mentioned you in a post`;
    case 'everyone': return n.meta === 'comment'
      ? `${n.actor.name} called the room into a comment — @everyone`
      : `${n.actor.name} called the whole room in — @everyone`;
    case 'settled': {
      const d = Number(n.meta || 0);
      if (d === 0) return 'Your pledge concluded. The circle stayed quiet — no points either way.';
      return d > 0
        ? `Your pledge concluded: the circle ruled real — +${d} realness`
        : `Your pledge concluded: the circle ruled not it — ${d} realness`;
    }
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

/* ---------- pledge state ----------
   The deadline is the only thing that concludes a pledge. Proof landing
   early does NOT conclude it — that was the bug this replaces: one
   "Real" used to stamp the card and move the score while the pledge was
   still, in fact, running, so a daily-proof pledge read as finished on
   day one. */
type PledgeShape = { kind: PostKind; deadline: string | null; proof_at: string | null; lapsed: boolean };

export function pledgeStatus(p: PledgeShape): PledgeStatus | null {
  if (p.kind !== 'pledge') return null;
  const expired = !!p.deadline && new Date(p.deadline).getTime() <= Date.now();
  if (p.proof_at) return expired ? 'concluded' : 'delivered';
  if (p.lapsed || expired) return 'lapsed';
  return 'open';
}

/** True while the pledge is still running — verdicts are signal, not score. */
export function isProvisional(p: PledgeShape): boolean {
  return pledgeStatus(p) === 'delivered';
}

/** Can the author still add proof? Every day, right up to the clock. */
export function canAddProof(p: PledgeShape): boolean {
  const s = pledgeStatus(p);
  return s === 'open' || s === 'delivered';
}

/** Can a member still cast or change a verdict? Until it concludes, yes. */
export function verdictsOpen(p: PledgeShape): boolean {
  return pledgeStatus(p) === 'delivered';
}

/* ---------- poll state ---------- */
export type PollState = 'live' | 'closed';
export function pollStatus(p: { kind: PostKind; deadline: string | null }): PollState | null {
  if (p.kind !== 'poll') return null;
  if (p.deadline && new Date(p.deadline).getTime() <= Date.now()) return 'closed';
  return 'live';
}

/** Share of the vote, 0–100. Zero total reads as zero, not NaN. */
export function pollPct(votes: number, total: number): number {
  return total > 0 ? Math.round((votes / total) * 100) : 0;
}

/* ---------- proof day tagging ----------
   Day 1 is the calendar day the pledge was posted. Compared on calendar
   days, not elapsed hours, so a pledge made at 11pm and proven at 1am
   reads as Day 1 → Day 2, which is what the author actually lived. */
export function dayIndexOf(pledgeCreatedAt: string, at: string): number {
  const startOfDay = (iso: string) => {
    const d = new Date(iso);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const days = Math.round((startOfDay(at) - startOfDay(pledgeCreatedAt)) / 86_400_000);
  return Math.max(1, days + 1);
}

/** `2026-07-30` — the local calendar day, for the day tag. */
export function dayKeyOf(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** "Day 3 · Jul 30" — the tag on every image in the proof log. */
export function dayTag(entry: Pick<ProofEntry, 'day_index' | 'day_date'>): string {
  const [y, m, d] = entry.day_date.split('-').map(Number);
  const when = new Date(y, (m || 1) - 1, d || 1)
    .toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `Day ${entry.day_index} · ${when}`;
}

/** Collapse the proof log into days, oldest first. Several uploads share a day. */
export function groupProofsByDay(proofs: ProofEntry[]): ProofDay[] {
  const days = new Map<string, ProofDay>();
  [...proofs]
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .forEach((e) => {
      if (!days.has(e.day_date)) {
        days.set(e.day_date, { day_index: e.day_index, day_date: e.day_date, entries: [] });
      }
      days.get(e.day_date)!.entries.push(e);
    });
  return [...days.values()].sort((a, b) => a.day_index - b.day_index);
}

/** How many distinct days the author showed up. The daily-pledge stat. */
export function proofDayCount(proofs: ProofEntry[]): number {
  return new Set(proofs.map((p) => p.day_date)).size;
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
