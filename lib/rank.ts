/* ============================================================
   The table's order — Closed Circle's feed ranking.

   THE MISTAKE WE ARE NOT MAKING
   Every other feed balances freshness against engagement, and
   engagement always wins, because engagement compounds and freshness
   only decays. That is how you get a timeline of week-old dunks.

   So we do not balance those two at all. We balance freshness against
   OBLIGATION — what this item still asks of you — and we treat
   engagement as evidence an item needs you LESS, not more.

   Two kinds of debt get you to the top:

     1. OBLIGATION DEBT — a proof nobody has judged, a clock about to
        run out. Time-sensitive, and it expires when it's discharged.
     2. SILENCE DEBT — someone said the true thing forty minutes ago
        and the room hasn't answered. In a room built for honesty,
        silence after a confession is the worst outcome there is.
        This boost is strongest at zero replies and dies as the room
        responds. It is the exact inverse of engagement ranking.

   Everything else — the pledge bonus included — DECAYS. Nothing earns
   permanent seniority. A settled pledge is the record, not the room:
   it keeps no bonus at all and sinks like any other old post.

   Every term is additive, bounded and documented, so a member can ask
   "why is this here?" and get a straight answer.
   ============================================================ */
import { Post, pledgeStatus } from './types';

export type RankReason = 'verdict' | 'closing' | 'unanswered' | null;

/* ---- tuning knobs (points / hours) ---- */
const FRESH_MAX = 100;      // score of a brand-new item
const FRESH_TAU_H = 22;     // recency decay — a day-scale table

const PLEDGE_LIVE = 28;     // a LIVE pledge outranks a post of equal age…
const PLEDGE_TAU_H = 30;    // …but the bonus decays. No permanent seniority.

const JURY_MAX = 62;        // proof is in and you haven't ruled — the top debt
const JURY_TAU_H = 30;

const URGENCY_MAX = 70;     // open pledge, deadline closing in
const URGENCY_TAU_H = 16;   // bites hard inside the last day

const SILENCE_MAX = 34;     // fresh and unanswered — the anti-engagement term
const SILENCE_TAU_H = 8;    // a post is "new" for about a working day's morning
const SILENCE_KILL = 4;     // this many responses and the debt is fully paid

const LAPSE_MAX = 16;       // a fresh lapse is public information, briefly
const LAPSE_TAU_H = 20;

const ENGAGE_CAP = 16;      // the clout ceiling — below every truth signal
const ENGAGE_K = 6;

const CLOSING_SOON_H = 24;  // "closing soon" chip threshold
const SILENT_CHIP_H = 6;    // "nobody has answered" chip window

const hoursFrom = (later: number, earlier: number) => Math.max(0, (later - earlier) / 3.6e6);

/** Responses that count as the room answering. Reactions are the weakest
    signal by design — a Cooked is not an answer. */
function responses(p: Post): number {
  const reactions = Object.values(p.reactions).reduce((a, b) => a + b, 0);
  return p.commentCount * 2 + p.checkCount * 2 + reactions * 0.5;
}

export function rankScore(p: Post, meId: string | null, now: number): number {
  const age = hoursFrom(now, new Date(p.created_at).getTime());
  let s = FRESH_MAX * Math.exp(-age / FRESH_TAU_H);

  /* ---- silence debt: fresh, and nobody has answered ---- */
  const unanswered = Math.max(0, 1 - responses(p) / SILENCE_KILL);
  s += SILENCE_MAX * Math.exp(-age / SILENCE_TAU_H) * unanswered;

  if (p.kind === 'pledge') {
    const status = pledgeStatus(p);
    const mine = !!meId && meId === p.author.id;
    const owesVerdict = status === 'delivered' && !mine && p.myVerdict === 0;
    /* a pledge is LIVE while the clock runs, or while it still wants a
       ruling from you. Once it's settled it is the record — no bonus. */
    const live = status === 'open' || owesVerdict;

    if (live) s += PLEDGE_LIVE * Math.exp(-age / PLEDGE_TAU_H);

    if (status === 'open' && p.deadline) {
      const left = hoursFrom(new Date(p.deadline).getTime(), now);
      s += URGENCY_MAX * Math.exp(-left / URGENCY_TAU_H);
    }

    if (owesVerdict && p.proof_at) {
      const since = hoursFrom(now, new Date(p.proof_at).getTime());
      s += JURY_MAX * Math.exp(-since / JURY_TAU_H);
    }

    if (status === 'lapsed' && p.deadline) {
      const since = hoursFrom(now, new Date(p.deadline).getTime());
      s += LAPSE_MAX * Math.exp(-since / LAPSE_TAU_H);
    }
  }

  /* ---- engagement: log-damped, hard-capped, always the smallest voice ---- */
  const raw = p.commentCount * 2 + p.checkCount * 3 + Object.values(p.reactions).reduce((a, b) => a + b, 0);
  s += Math.min(ENGAGE_CAP, ENGAGE_K * Math.log1p(raw));

  return s;
}

/** Why this item ranked where it did — surfaced to the member as a chip. */
export function rankReason(p: Post, meId: string | null, now: number): RankReason {
  const age = hoursFrom(now, new Date(p.created_at).getTime());
  if (p.kind === 'pledge') {
    const status = pledgeStatus(p);
    if (status === 'delivered' && !!meId && meId !== p.author.id && p.myVerdict === 0) return 'verdict';
    if (status === 'open' && p.deadline && hoursFrom(new Date(p.deadline).getTime(), now) <= CLOSING_SOON_H) return 'closing';
  }
  /* the quiet emergency: recent, and the room hasn't said anything */
  if (age <= SILENT_CHIP_H && responses(p) === 0 && (!meId || meId !== p.author.id)) return 'unanswered';
  return null;
}

/** Rank a candidate pool. Stable: score desc, then newest first. */
export function rankFeed(posts: Post[], meId: string | null, now: number = Date.now()): Post[] {
  return posts
    .map((p) => ({ post: { ...p, whyRanked: rankReason(p, meId, now) }, score: rankScore(p, meId, now) }))
    .sort((a, b) => b.score - a.score
      || new Date(b.post.created_at).getTime() - new Date(a.post.created_at).getTime())
    .map((x) => x.post);
}
