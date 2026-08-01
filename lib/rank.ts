/* ============================================================
   The table's order — Closed Circle's feed ranking.

   THE MISTAKE WE ARE NOT MAKING
   Every other feed balances freshness against engagement, and
   engagement always wins, because engagement compounds and freshness
   only decays. That is how you get a timeline of week-old dunks.

   So we do not balance those two at all. We balance freshness against
   OBLIGATION — what this item still asks of you — and we treat
   engagement as evidence an item needs you LESS, not more.

   Three kinds of debt get you to the top:

     1. OBLIGATION DEBT — a proof nobody has judged, a clock about to
        run out. Time-sensitive, and it expires when it's discharged.
     2. SILENCE DEBT — someone said the true thing forty minutes ago
        and the room hasn't answered. In a room built for honesty,
        silence after a confession is the worst outcome there is.
        This boost is strongest at zero replies and dies as the room
        responds. It is the exact inverse of engagement ranking.
     3. BALLOT DEBT — a live poll you have not answered. Someone asked
        the room a straight question and the asking expires. Same shape
        as obligation debt, one size down: a vote is a smaller thing to
        owe than a ruling on somebody's proof.

   WHERE THE CLOCK SITS IN ALL OF THIS
   A pledge with proof in it is not a finished pledge. `delivered` means
   the receipts landed and the deadline is STILL RUNNING — which is peak
   obligation, because the room owes a ruling AND the clock still decides
   what that ruling is worth. So `delivered` keeps the live bonus, keeps
   the jury term, and keeps the urgency term.

   `concluded` is the state this file used to call delivered: the deadline
   passed, settle_pledges() moved the points, and the thing is now the
   record rather than the room. A concluded pledge keeps no bonus at all
   and sinks like any other old post.

   Everything else — the pledge bonus included — DECAYS. Nothing earns
   permanent seniority.

   Every term is additive, bounded and documented, so a member can ask
   "why is this here?" and get a straight answer.
   ============================================================ */
import { Post, isProvisional, pledgeStatus, pollStatus, verdictsOpen } from './types';

export type RankReason = 'verdict' | 'closing' | 'unanswered' | 'unvoted' | null;

/* ---- tuning knobs (points / hours) ---- */
const FRESH_MAX = 100;      // score of a brand-new item
const FRESH_TAU_H = 22;     // recency decay — a day-scale table

const PLEDGE_LIVE = 28;     // a LIVE pledge outranks a post of equal age…
const PLEDGE_TAU_H = 30;    // …but the bonus decays. No permanent seniority.

const JURY_MAX = 62;        // proof is in and you haven't ruled — the top debt
const JURY_TAU_H = 30;

const URGENCY_MAX = 70;     // a pledge whose deadline is closing in
const URGENCY_TAU_H = 16;   // bites hard inside the last day

const BALLOT_MAX = 40;      // live poll, no vote from you. Deliberately under
const BALLOT_TAU_H = 20;    // JURY_MAX — a vote is the smaller ask — and it fades.

const SILENCE_MAX = 34;     // fresh and unanswered — the anti-engagement term
const SILENCE_TAU_H = 8;    // a post is "new" for about a working day's morning
const SILENCE_KILL = 4;     // this many responses and the debt is fully paid
const VOTE_ANSWER_W = 0.5;  // a vote answers the question and says nothing else

const LAPSE_MAX = 16;       // a fresh lapse is public information, briefly
const LAPSE_TAU_H = 20;

const ENGAGE_CAP = 16;      // the clout ceiling — below every truth signal
const ENGAGE_K = 6;

const CLOSING_SOON_H = 24;  // "closing soon" chip threshold
const SILENT_CHIP_H = 6;    // "nobody has answered" chip window

const hoursFrom = (later: number, earlier: number) => Math.max(0, (later - earlier) / 3.6e6);

/** Responses that count as the room answering. Reactions are the weakest
    signal by design — a Cooked is not an answer. A poll vote sits at the
    same weight: it does answer the question that was asked, so a poll with
    votes is not a room that stayed silent, but it is one tap and it says
    nothing to the person, so it never pays the silence debt off on its own
    the way a comment or a check does. */
function responses(p: Post): number {
  const reactions = Object.values(p.reactions).reduce((a, b) => a + b, 0);
  const votes = p.voteTotal || 0;
  return p.commentCount * 2 + p.checkCount * 2 + reactions * 0.5 + votes * VOTE_ANSWER_W;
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
    /* "still takes verdicts" is a rule with one home, in lib/types, because
       the ranker and the card have to agree about it — if the window ever
       moves, both move together instead of quietly disagreeing. */
    const owesVerdict = verdictsOpen(p) && !mine && p.myVerdict === 0;

    /* LIVE means the clock still owns this: no proof yet, or proof in and
       provisional. Proof landing does not end a pledge, so `delivered` is
       live too — and it is the loudest kind of live there is. */
    const live = status === 'open' || isProvisional(p);

    if (live) s += PLEDGE_LIVE * Math.exp(-age / PLEDGE_TAU_H);

    /* Urgency runs off the deadline, not off the proof, so it applies to a
       provisional pledge as well: the deadline is the thing that is about to
       turn that running tally into a score. */
    if (live && p.deadline) {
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

  if (p.kind === 'poll') {
    /* ---- ballot debt: a live question with your name still missing ---- */
    const mine = !!meId && meId === p.author.id;
    const owesVote = pollStatus(p) === 'live' && !mine && !p.myVote;
    /* Decays on the poll's own age like every other bonus here. A closed
       poll and a poll you already answered both owe you nothing. */
    if (owesVote) s += BALLOT_MAX * Math.exp(-age / BALLOT_TAU_H);
  }

  /* ---- engagement: log-damped, hard-capped, always the smallest voice ---- */
  const raw = p.commentCount * 2 + p.checkCount * 3 + Object.values(p.reactions).reduce((a, b) => a + b, 0);
  s += Math.min(ENGAGE_CAP, ENGAGE_K * Math.log1p(raw));

  return s;
}

/** Why this item ranked where it did — surfaced to the member as a chip. */
export function rankReason(p: Post, meId: string | null, now: number): RankReason {
  const age = hoursFrom(now, new Date(p.created_at).getTime());
  const mine = !!meId && meId === p.author.id;

  if (p.kind === 'pledge') {
    /* proof is in, the pledge is still provisional, and you personally have
       not ruled. Same helper the card uses, on purpose. */
    if (verdictsOpen(p) && !!meId && !mine && p.myVerdict === 0) return 'verdict';
    /* "closing" belongs to any pledge the clock still owns, proof or no
       proof — the deadline is what concludes it, and on a provisional pledge
       the deadline is also the moment the tally becomes a score. */
    const status = pledgeStatus(p);
    const clockRuns = status === 'open' || isProvisional(p);
    if (clockRuns && p.deadline && hoursFrom(new Date(p.deadline).getTime(), now) <= CLOSING_SOON_H) return 'closing';
  }

  /* a live poll still missing your answer — the ask that expires */
  if (p.kind === 'poll' && pollStatus(p) === 'live' && !!meId && !mine && !p.myVote) return 'unvoted';

  /* the quiet emergency: recent, and the room hasn't said anything */
  if (age <= SILENT_CHIP_H && responses(p) === 0 && !mine) return 'unanswered';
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
