/* ============================================================
   The table's order — Closed Circle's feed ranking.

   The vision: accountability first, clout never. The feed is not a
   popularity contest; it is the circle keeping score. So the ranking
   answers one question: "where is my attention owed right now?"

   Priorities, in order:
   1. JURY DUTY — a pledge whose proof is in and which *you* have not
      judged yet. The whole system runs on verdicts; a proof nobody
      judges is a promise nobody kept score on. Highest boost.
   2. THE CLOSING CLOCK — an open pledge nearing its deadline. Pressure
      is the product. The circle should be watching when the clock
      runs out, not finding out later.
   3. PLEDGES OVER POSTS — someone putting their word on the line
      outranks someone describing their day, at equal age.
   4. FRESH LAPSES — a lapse is information. It surfaces briefly
      (the receipt of failure is public), then decays like anything else.
   5. RECENCY — day-scale exponential decay. This is a table, not a
      firehose; yesterday's truth still matters this morning.
   6. ENGAGEMENT — log-damped and hard-capped. Reactions can nudge,
      never dominate. No amount of applause outranks an unjudged proof.

   Every term is additive and documented so the ranking is auditable —
   a member should be able to ask "why is this here?" and get an answer.
   ============================================================ */
import { Post, pledgeStatus } from './types';

export type RankReason = 'verdict' | 'closing' | null;

/* ---- tuning knobs (hours / points) ---- */
const FRESH_MAX = 100;     // score of a brand-new item
const FRESH_TAU_H = 22;    // recency decay constant — a day-scale table
const PLEDGE_BASE = 30;    // a pledge outranks a post of equal age
const JURY_MAX = 60;       // proof in, my verdict missing — top priority
const JURY_SEEN = 20;      // proof in, already judged by me — still notable
const JURY_TAU_H = 36;     // how long a delivered proof stays urgent
const URGENCY_MAX = 45;    // open pledge, deadline approaching
const URGENCY_TAU_H = 18;  // urgency ramps up inside ~2 days
const LAPSE_MAX = 18;      // fresh lapse — failure is public, briefly loud
const LAPSE_TAU_H = 24;
const ENGAGE_CAP = 24;     // the clout ceiling; < any single truth boost
const CLOSING_SOON_H = 24; // "closing soon" label threshold

const hoursFrom = (later: number, earlier: number) => Math.max(0, (later - earlier) / 3.6e6);

export function rankScore(p: Post, meId: string | null, now: number): number {
  let s = FRESH_MAX * Math.exp(-hoursFrom(now, new Date(p.created_at).getTime()) / FRESH_TAU_H);

  if (p.kind === 'pledge') {
    s += PLEDGE_BASE;
    const status = pledgeStatus(p);

    if (status === 'open' && p.deadline) {
      const left = hoursFrom(new Date(p.deadline).getTime(), now);
      s += URGENCY_MAX * Math.exp(-left / URGENCY_TAU_H);
    }

    if (status === 'delivered' && p.proof_at) {
      const since = hoursFrom(now, new Date(p.proof_at).getTime());
      const owesVerdict = !!meId && meId !== p.author.id && p.myVerdict === 0;
      s += (owesVerdict ? JURY_MAX : JURY_SEEN) * Math.exp(-since / JURY_TAU_H);
    }

    if (status === 'lapsed' && p.deadline) {
      const since = hoursFrom(now, new Date(p.deadline).getTime());
      s += LAPSE_MAX * Math.exp(-since / LAPSE_TAU_H);
    }
  }

  const reactions = Object.values(p.reactions).reduce((a, b) => a + b, 0);
  const raw = reactions + 2 * p.commentCount + 3 * p.checkCount;
  s += Math.min(ENGAGE_CAP, 7 * Math.log1p(raw));

  return s;
}

/** Why this item ranked where it did — surfaced to the member as a chip. */
export function rankReason(p: Post, meId: string | null, now: number): RankReason {
  if (p.kind !== 'pledge') return null;
  const status = pledgeStatus(p);
  if (status === 'delivered' && !!meId && meId !== p.author.id && p.myVerdict === 0) return 'verdict';
  if (status === 'open' && p.deadline && hoursFrom(new Date(p.deadline).getTime(), now) <= CLOSING_SOON_H) return 'closing';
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
