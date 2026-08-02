'use client';
/* Demo mode: the full experience with seeded data, no backend.

   This store is the mirror of the database. Everything Postgres does for a
   real member — stamping proof entries with their day, holding a pledge's
   realness until the clock stops, one vote per member per poll — has to
   happen here too, or the app quietly means something different for anyone
   without env vars. */
import {
  CheckEntry, Comment, EVERYONE_COOLDOWN_HOURS, LAPSE_PENALTY, MyInvite, Notification,
  POLL_MAX_OPTIONS, PollOption, Post, Profile, ReactionKind, Reactor, SeatStats,
  canAddProof, dayIndexOf, dayKeyOf, parseMentions, pollStatus, verdictsOpen,
} from './types';

/* v4: DemoState gained the @everyone blast record, and the seeded bodies now
   carry the @handles the mention styling exists to show. A v3 blob would
   deserialise into a state with no blasts array — survivable — but also with
   mention-free posts and no mention notifications, so the whole feature would
   read as broken for anyone who opened the demo before today. Same call as v3:
   move the key and let the browser reseed rather than migrate.

   v3: the stored post shape gained proofs / options / votes and the two
   settlement columns. A v2 blob would deserialise into posts with no proof
   log and no options array and take the renderer down on the first map(). */
const LS_KEY = 'closed-circle-demo-v4';

interface StoredPost {
  id: string; authorId: string; kind: 'post' | 'pledge' | 'poll'; body: string; image_url: string | null;
  created_at: string; reactions: Record<string, ReactionKind[]>;
  deadline: string | null; proof_body: string | null; proof_image_url: string | null; proof_at: string | null;
  lapsed: boolean; drained: boolean;
  /** When the pledge concluded and its realness landed. Null while running. */
  settled_at: string | null;
  /** The realness that settlement moved. Zero until then. */
  settled_delta: number;
  checks: string[];                       // userIds demanding proof
  verdicts: Record<string, 1 | -1>;       // userId -> verdict on the proof
  proofs: StoredProof[];                  // the append-only proof log
  options: StoredOption[];                // poll options, empty on everything else
  votes: Record<string, string>;          // userId -> optionId, one vote each
}
/** One row of the proof log. `day_index`/`day_date` are stamped on write —
    the store is the server here, so they never get recomputed on read. */
interface StoredProof {
  id: string; body: string | null; image_url: string | null;
  day_index: number; day_date: string; created_at: string;
}
interface StoredOption { id: string; idx: number; label: string }
interface StoredComment {
  id: string; post_id: string; parent_id: string | null; authorId: string; body: string; created_at: string;
}
interface StoredNotif {
  id: string; actorId: string; kind: Notification['kind']; meta: string;
  post_id: string | null; excerpt: string; seen: boolean; created_at: string;
}
interface DemoState {
  me: Profile | null; seated: boolean; claimed: number;
  invite?: MyInvite | null;
  posts: StoredPost[]; comments: StoredComment[];
  realness: Record<string, number>;
  notifs?: StoredNotif[];
  /** Every @everyone that actually went out — the demo mirror of the
      mention_blasts table. One row per broadcast is all the cooldown needs:
      the newest one per member decides whether the next is allowed. */
  blasts?: { authorId: string; at: string }[];
}

const av = (n: number) => `/assets/avatar-a${n}.svg`;
const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
const ahead = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
/* Seeded proof entries have to land on distinct CALENDAR days whenever the
   demo is first opened, because day tags are counted from midnight and not
   from elapsed hours. Anchoring to "N days from today at hh:00 local" keeps
   the Day 1 / Day 2 / Day 3 log stable; the clamp stops "today at 08:00"
   from being in the future for someone opening the app over breakfast. */
const dayAt = (offsetDays: number, hour: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(hour, 0, 0, 0);
  return new Date(Math.min(d.getTime(), Date.now() - 60_000)).toISOString();
};

/* Current realness, so it already contains the deltas the settled pledges
   below hard-code (Ana +3 on p2, JT −5 on p3). The three Real verdicts
   sitting on Devon's still-running pledge are deliberately NOT in here —
   that is the whole point of Feature C: logged, not counted. */
const BASE_REALNESS: Record<string, number> = { 'u-mara': 12, 'u-dev': 7, 'u-ana': 23, 'u-sam': 31, 'u-jt': -6, 'u-me': 0 };

export const DEMO_MEMBERS: Profile[] = [
  { id: 'u-mara', handle: 'mara', name: 'Mara Osei', headline: 'Founder · Relay Robotics', bio: 'Second-time founder. Hardware is hard; pretending it isn’t is harder.', avatar_url: av(2), cover_url: '/assets/default-cover.svg', seat_no: 7, realness: 12 },
  { id: 'u-dev', handle: 'devon', name: 'Devon Park', headline: 'Solo founder · Ledgerline', bio: 'Bootstrapping a fintech tool. Ex-Stripe. Allergic to vanity metrics.', avatar_url: av(3), cover_url: '/assets/default-cover.svg', seat_no: 19, realness: 7 },
  { id: 'u-ana', handle: 'ana', name: 'Ana Reyes', headline: 'CTO · Cardinal Health AI', bio: 'Shipping clinical ML under HIPAA. Mentor to two of the people here.', avatar_url: av(5), cover_url: '/assets/default-cover.svg', seat_no: 3, realness: 23 },
  { id: 'u-sam', handle: 'sam', name: 'Sam Idowu', headline: 'Founder · exited 2024', bio: 'Sold my last company. Here to give back what the quiet rooms gave me.', avatar_url: av(6), cover_url: '/assets/default-cover.svg', seat_no: 1, realness: 31 },
  { id: 'u-jt', handle: 'jt', name: 'JT Moreau', headline: 'Founder · Stealth (still)', bio: 'Big plans. The circle is watching.', avatar_url: av(4), cover_url: '/assets/default-cover.svg', seat_no: 24, realness: -6 },
];

const DEMO_ME: Profile = {
  id: 'u-me', handle: 'you', name: 'You', headline: 'Founder · your next thing',
  bio: 'This is your demo seat. Configure Supabase to make it real.',
  avatar_url: av(1), cover_url: '/assets/default-cover.svg', seat_no: 42, realness: 0,
};

/* A function, not a shared const: every post needs its OWN checks / verdicts
   / proofs / votes containers. Spreading one object literal handed every
   post the same array, so a check pushed onto one post turned up on another
   until the next reload flattened it back through JSON. */
function basePost() {
  return {
    kind: 'post' as const, deadline: null as string | null,
    proof_body: null as string | null, proof_image_url: null as string | null, proof_at: null as string | null,
    lapsed: false, drained: false, settled_at: null as string | null, settled_delta: 0,
    checks: [] as string[], verdicts: {} as Record<string, 1 | -1>,
    proofs: [] as StoredProof[], options: [] as StoredOption[], votes: {} as Record<string, string>,
  };
}

/* FEATURE B + C in one post: a pledge about doing the thing EVERY DAY, with
   its clock still running. Three days of receipts are already in the log and
   three members have already ruled Real — and none of that has touched
   Devon's score, because nothing is final until the clock stops. */
function seedDailyPledge(): StoredPost {
  const created_at = dayAt(-2, 8);
  const entry = (n: number, at: string, body: string | null, image_url: string | null): StoredProof => ({
    id: `pf5-${n}`, body, image_url,
    day_index: dayIndexOf(created_at, at), day_date: dayKeyOf(at), created_at: at,
  });
  const d2 = dayAt(-1, 8);   // two shots share this timestamp: one upload, two images
  const proofs: StoredProof[] = [
    entry(1, dayAt(-2, 19), 'day one. the four-field signup is gone. one email box, sixty lines deleted, nothing else touched.', '/assets/default-cover.svg'),
    entry(2, d2, 'day two. welcome email rewritten — it says what to do next instead of who we are. two shots because the mobile one is the one that mattered.', '/assets/hero-circle.svg'),
    entry(3, d2, null, '/assets/icon-ledger.svg'),
    entry(4, dayAt(0, 8), 'day three. instrumented the drop-off properly. it is step two. it was always step two. tomorrow it dies.', null),
  ];
  return {
    ...basePost(), id: 'p5', authorId: 'u-dev', kind: 'pledge', created_at, deadline: ahead(80),
    body: 'PLEDGE: one shipped fix to the onboarding flow every day this week, and every day I post the screen next to the number it moved. no “worked on it” days.',
    image_url: null, reactions: { 'u-mara': ['ship'], 'u-ana': ['respect'], 'u-sam': ['real'] },
    checks: ['u-me', 'u-sam'], proofs, proof_at: proofs[0].created_at,
    verdicts: { 'u-sam': 1, 'u-ana': 1, 'u-mara': 1 },
  };
}

/* FEATURE A: a live poll the viewer hasn't answered yet, so the feed has
   something to actually ask them. `deadline` doubles as the close time. */
function seedPoll(): StoredPost {
  const labels = ['raise now, cut nothing', 'cut 30%, buy 14 months', 'ship the paid tier', 'talk to 50 customers, then decide'];
  return {
    ...basePost(), id: 'p6', authorId: 'u-sam', kind: 'poll', created_at: ago(9), deadline: ahead(30),
    body: 'Seven months of runway and exactly one thing you can do properly this quarter. Not the answer you’d give a board. The one you’d give at 1am.',
    image_url: null, reactions: { 'u-mara': ['real'], 'u-dev': ['felt'] },
    options: labels.map((label, idx) => ({ id: `p6-o${idx}`, idx, label })),
    /* a spread, not a landslide — and nobody in this room votes to raise
       without cutting, which is the thing the poll is really testing */
    votes: { 'u-jt': 'p6-o1', 'u-mara': 'p6-o2', 'u-dev': 'p6-o2', 'u-ana': 'p6-o3', 'u-sam': 'p6-o3' },
  };
}

function seedPosts(): StoredPost[] {
  return [
    { ...basePost(), id: 'p0', authorId: 'u-mara', kind: 'pledge', created_at: ago(5), deadline: ahead(38),
      body: 'PLEDGE: pilot batch of 60 units ships Friday. Photos of the pallet or it didn’t happen.',
      image_url: null, reactions: { 'u-dev': ['ship'], 'u-sam': ['respect'] },
      checks: ['u-dev', 'u-ana'], verdicts: {} },
    /* the @handle mention, where it was always going to be: a post that ends
       by asking one specific person, and @ana answers it in c1. */
    { ...basePost(), id: 'p1', authorId: 'u-dev', created_at: ago(2),
      body: 'Real talk: I told everyone we crossed $10k MRR last month. What I didn’t say is that churn ate half of it back in three weeks. Rebuilding the onboarding flow before I spend another dollar on acquisition. @ana you did this under HIPAA without stopping the roadmap — what would you cut first?',
      image_url: null, reactions: { 'u-mara': ['real'], 'u-ana': ['real'], 'u-sam': ['respect'] } },
    /* delivered AND expired: the correct end state — concluded, the tally
       became the score, +3 already sitting in Ana's realness. */
    { ...basePost(), id: 'p2', authorId: 'u-ana', kind: 'pledge', created_at: ago(80), deadline: ago(10),
      body: 'PLEDGE: FDA pre-sub letter out the door by Friday. Holding myself to it here.',
      image_url: null, reactions: { 'u-sam': ['ship'], 'u-dev': ['respect'] },
      checks: ['u-sam'], proof_body: 'Sent Tuesday, three days early. Confirmation attached; the circle works.', proof_image_url: '/assets/default-cover.svg', proof_at: ago(58),
      verdicts: { 'u-sam': 1, 'u-dev': 1, 'u-mara': 1 },
      settled_at: ago(10), settled_delta: 3 },
    /* the other ending. Nothing shown, clock ran out, −5 taken once. */
    { ...basePost(), id: 'p3', authorId: 'u-jt', kind: 'pledge', created_at: ago(120), deadline: ago(24),
      body: 'PLEDGE: landing page and waitlist live by Sunday. For real this time.',
      image_url: null, reactions: { 'u-dev': ['cap'], 'u-sam': ['cooked'], 'u-mara': ['cope'] }, checks: ['u-mara', 'u-dev', 'u-ana'],
      lapsed: true, drained: true, settled_at: ago(24), settled_delta: -LAPSE_PENALTY },
    /* the @everyone, on the one post in the seed that earns a broadcast —
       Sam is not selling anything, he is telling the room what it is for. */
    { ...basePost(), id: 'p4', authorId: 'u-sam', created_at: ago(26),
      body: 'Something I wish someone had told me before the exit: the loneliness doesn’t come from working alone. It comes from editing yourself in every room. Investors get the confident cut. Team gets the calm cut. Family gets the fine-I-promise cut. @everyone find one room where you post the raw footage. That’s what this one is for.',
      image_url: null, reactions: { 'u-mara': ['felt'], 'u-dev': ['felt'], 'u-ana': ['felt'] } },
    seedDailyPledge(),
    seedPoll(),
  ];
}

function seedComments(): StoredComment[] {
  return [
    { id: 'c1', post_id: 'p1', parent_id: null, authorId: 'u-ana', created_at: ago(1.5), body: 'Cohort your churn before you touch onboarding. Ours looked like a product problem; it was actually two bad-fit customer segments we should never have sold to.' },
    { id: 'c2', post_id: 'p1', parent_id: 'c1', authorId: 'u-dev', created_at: ago(1.2), body: 'That maps. The churned accounts almost all came from one campaign. Killing it today.' },
    { id: 'c3', post_id: 'p0', parent_id: null, authorId: 'u-dev', created_at: ago(3), body: 'Checking you on this one. Friday, pallet photos.' },
    { id: 'c4', post_id: 'p3', parent_id: null, authorId: 'u-mara', created_at: ago(30), body: 'Third week running. We see you, JT.' },
    /* a mention inside a comment, so the rendered @ is visible on both
       surfaces from the first load, not only in the feed */
    { id: 'c5', post_id: 'p5', parent_id: null, authorId: 'u-ana', created_at: dayAt(-1, 12), body: '@devon three days in a row is the whole thesis. None of our Reals count yet and you should keep the streak anyway — that is the point of the clock.' },
    { id: 'c6', post_id: 'p6', parent_id: null, authorId: 'u-mara', created_at: ago(7), body: 'Voted. Talking to 50 people is not a strategy, but not talking to them is how I burned a year of runway building the wrong arm.' },
  ];
}

function seedNotifs(): StoredNotif[] {
  return [
    { id: 'n1', actorId: 'u-sam', kind: 'reaction', meta: 'respect', post_id: null, excerpt: 'How did today actually go?', seen: false, created_at: ago(2) },
    { id: 'n2', actorId: 'u-mara', kind: 'check', meta: '', post_id: null, excerpt: 'Your open pledge — the circle is watching the clock', seen: false, created_at: ago(6) },
    { id: 'n3', actorId: 'u-ana', kind: 'proof', meta: '', post_id: 'p2', excerpt: 'PLEDGE: FDA pre-sub letter out the door by Friday.', seen: false, created_at: ago(58) },
    /* the settlement notice: the one moment realness actually moves */
    { id: 'n4', actorId: 'u-ana', kind: 'settled', meta: '3', post_id: 'p2', excerpt: 'PLEDGE: FDA pre-sub letter out the door by Friday.', seen: false, created_at: ago(10) },
    /* Both mention kinds, seeded, so the notifications page shows the shoulder
       tap and the all-hands before the viewer has typed a single @. `meta` is
       where the @ was typed — 'post' or 'comment' — which is exactly what
       notifText() switches on. */
    { id: 'n5', actorId: 'u-dev', kind: 'mention', meta: 'comment', post_id: 'p5', excerpt: 'day three is up — you are one of the two holding me to this', seen: false, created_at: ago(4) },
    { id: 'n6', actorId: 'u-sam', kind: 'everyone', meta: 'post', post_id: 'p4', excerpt: 'find one room where you post the raw footage', seen: false, created_at: ago(26) },
  ];
}

function fresh(): DemoState {
  return { me: null, seated: false, claimed: 41, posts: seedPosts(), comments: seedComments(), realness: { ...BASE_REALNESS }, notifs: seedNotifs(), blasts: [] };
}
function load(): DemoState {
  if (typeof window === 'undefined') return fresh();
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    if (raw) return JSON.parse(raw) as DemoState;
  } catch { /* reseed */ }
  return fresh();
}
function save(s: DemoState) {
  try { window.localStorage.setItem(LS_KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

/** Lazily settle expired pledges — the demo mirror of settle_pledges().
    Two things end a pledge, and each of them happens exactly once:
      · nothing shown when the clock stopped → it lapsed, drain the penalty
      · proof shown and the clock stopped    → it concluded, apply the tally
    Realness moves HERE and nowhere else. A verdict cast while the clock ran
    was signal, not score, so the whole tally lands in one write at the end. */
function settle(s: DemoState): void {
  let dirty = false;
  const now = new Date().toISOString();
  for (const p of s.posts) {
    /* polls carry a deadline too — it closes voting, it never settles anything */
    if (p.kind !== 'pledge' || !p.deadline) continue;
    if (new Date(p.deadline).getTime() > Date.now()) continue;   // clock still running
    if (!p.proof_at) {
      /* `drained` is the original one-shot guard; keep honouring it so a
         pledge stored before settled_at existed is never drained twice. */
      if (p.drained) continue;
      p.lapsed = true; p.drained = true;
      p.settled_at = now; p.settled_delta = -LAPSE_PENALTY;
      s.realness[p.authorId] = (s.realness[p.authorId] ?? 0) - LAPSE_PENALTY;
      dirty = true;
    } else if (!p.settled_at) {
      const delta = Object.values(p.verdicts).reduce((n, v) => n + v, 0);
      p.settled_at = now; p.settled_delta = delta;
      s.realness[p.authorId] = (s.realness[p.authorId] ?? 0) + delta;
      dirty = true;
    }
  }
  if (dirty) save(s);
}

function member(id: string, s: DemoState): Profile {
  const base = id === 'u-me' ? (s.me || DEMO_ME) : (DEMO_MEMBERS.find((m) => m.id === id) || DEMO_ME);
  return { ...base, realness: s.realness[id] ?? base.realness };
}

/* ---------- mentions ----------
   On the real backend two triggers call fan_mentions(), which parses the
   STORED body and writes the notification rows. There are no triggers here,
   so this store has to be that function as well: same parser out of
   lib/types.ts, same cap, same cooldown, same silent skip. Anything this
   section gets wrong is a demo that quietly means something else. */

/** `@handle` -> member id, across the seeded room plus the viewer's own handle
    (which is editable in demo mode, so it is read live, never captured). Null
    when nobody owns it — a typo taps nobody on the shoulder. */
function resolveHandle(handle: string, s: DemoState): string | null {
  const h = handle.toLowerCase();
  const seeded = DEMO_MEMBERS.find((m) => m.handle.toLowerCase() === h);
  if (seeded) return seeded.id;
  return (s.me || DEMO_ME).handle.toLowerCase() === h ? 'u-me' : null;
}

/** When `who` may call the room in again, or null if right now — the demo
    mirror of can_blast_everyone(), reading the same authoritative record of
    broadcasts that actually went out rather than a counter. */
function blastLockedUntil(s: DemoState, who: string): string | null {
  const last = (s.blasts || [])
    .filter((b) => b.authorId === who)
    .reduce((max, b) => Math.max(max, new Date(b.at).getTime()), 0);
  if (!last) return null;
  const until = last + EVERYONE_COOLDOWN_HOURS * 3600_000;
  return until > Date.now() ? new Date(until).toISOString() : null;
}

/** What a notification row shows of the writing it came from: the first line
    only, clipped to the same 90 characters shapeNotif() takes off the joined
    post body on the Supabase side. */
function excerptOf(body: string): string {
  return body.split('\n')[0].trim().slice(0, 90);
}

/** The engine. Parses the body that was actually stored — never a list handed
    in by a caller — and writes one notification per person tapped. Mutates the
    state; the caller saves, so a post and its mentions land in one write. */
function fanMentions(
  s: DemoState,
  source: 'post' | 'comment',
  sourceId: string,
  postId: string | null,
  body: string,
  authorId: string,
): void {
  const { handles, everyone } = parseMentions(body);
  if (!everyone && handles.length === 0) return;
  /* Defensive, and the same guard notifications() uses: never start a fresh
     empty array here, or a state that still owes its seed would lose it. */
  if (!s.notifs) s.notifs = seedNotifs();

  const now = new Date().toISOString();
  const excerpt = excerptOf(body);
  /* This store keeps ONE inbox — there is no recipient column, because there
     is only ever one viewer. So what mirrors Postgres is the shape and the
     COUNT of rows: one per person who would have been notified. `meta` carries
     where the @ was typed, which is what notifText() switches on. */
  let seq = 0;
  const push = (kind: 'mention' | 'everyone') => {
    s.notifs!.push({
      id: `n-${source}-${sourceId}-${seq++}`, actorId: authorId, kind, meta: source,
      post_id: postId, excerpt, seen: false, created_at: now,
    });
  };

  /* @everyone, rate limited per member. When it is cooling down the broadcast
     is dropped SILENTLY — throwing here would reject the whole post and lose
     what the member wrote over a courtesy limit. The composer already asked
     canBlastEveryone() and warned them, so it is never a surprise. */
  if (everyone && !blastLockedUntil(s, authorId)) {
    DEMO_MEMBERS.filter((m) => m.id !== authorId).forEach(() => push('everyone'));
    (s.blasts ||= []).push({ authorId, at: now });
  }

  /* parseMentions already capped this at MENTION_MAX_USERS and handed the
     overflow back for the composer to warn about: naming people one at a time
     must not add up to an unthrottled @everyone. */
  for (const h of handles) {
    const target = resolveHandle(h, s);
    if (!target || target === authorId) continue;   // a typo, or yourself
    push('mention');
  }
}

/* Pledges written before the proof log kept their one receipt inline on the
   post row. Read it back as entry one rather than losing it — the same
   back-fill the migration does server-side, and what the seeded p2 relies on. */
function legacyProofEntry(p: StoredPost): StoredProof | null {
  if (!p.proof_at) return null;
  return {
    id: `${p.id}-legacy`, body: p.proof_body, image_url: p.proof_image_url,
    day_index: dayIndexOf(p.created_at, p.proof_at), day_date: dayKeyOf(p.proof_at),
    created_at: p.proof_at,
  };
}

/** The log as the UI should see it: the stored entries, or the back-filled
    legacy receipt if this pledge predates the log. Oldest first. */
function proofLog(p: StoredPost): StoredProof[] {
  if (p.proofs.length === 0) {
    const legacy = legacyProofEntry(p);
    return legacy ? [legacy] : [];
  }
  return [...p.proofs].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

function toPost(p: StoredPost, s: DemoState): Post {
  const counts: Record<ReactionKind, number> = { respect: 0, real: 0, felt: 0, ship: 0, cap: 0, cope: 0, cooked: 0 };
  Object.values(p.reactions).forEach((ks) => ks.forEach((k) => { counts[k]++; }));
  const up = Object.values(p.verdicts).filter((v) => v === 1).length;
  const down = Object.values(p.verdicts).filter((v) => v === -1).length;
  const tally = new Map<string, number>();
  Object.values(p.votes).forEach((oid) => tally.set(oid, (tally.get(oid) ?? 0) + 1));
  const poll: PollOption[] = [...p.options]
    .sort((a, b) => a.idx - b.idx)
    .map((o) => ({ id: o.id, idx: o.idx, label: o.label, votes: tally.get(o.id) ?? 0 }));
  return {
    id: p.id, kind: p.kind, body: p.body, image_url: p.image_url, created_at: p.created_at,
    author: member(p.authorId, s), reactions: counts,
    myReactions: (p.reactions['u-me'] || []) as ReactionKind[],
    commentCount: s.comments.filter((c) => c.post_id === p.id).length,
    deadline: p.deadline, proof_body: p.proof_body, proof_image_url: p.proof_image_url, proof_at: p.proof_at,
    lapsed: p.lapsed, checkCount: p.checks.length, iChecked: p.checks.includes('u-me'),
    verdictUp: up, verdictDown: down, myVerdict: p.verdicts['u-me'] ?? 0,
    settled_at: p.settled_at, settled_delta: p.settled_delta,
    proofs: proofLog(p),
    poll, myVote: p.votes['u-me'] ?? null, voteTotal: Object.keys(p.votes).length,
  };
}

export const demo = {
  getUser(): { id: string } | null { return load().me ? { id: 'u-me' } : null; },
  signIn(): void { const s = load(); if (!s.me) { s.me = { ...DEMO_ME }; save(s); } },
  signOut(): void { const s = load(); s.me = null; s.seated = false; save(s); },
  isSeated(): boolean { return load().seated; },
  claimSeat(code: string): { ok: boolean; seat?: number; error?: string } {
    const s = load();
    if (!code.trim()) return { ok: false, error: 'invite code required' };
    if (code.trim().toLowerCase() === 'expired') return { ok: false, error: 'invite already used' };
    s.seated = true; s.claimed = Math.min(500, s.claimed + 1); save(s);
    return { ok: true, seat: DEMO_ME.seat_no };
  },
  seatStats(): SeatStats { return { claimed: load().claimed, total: 500 }; },
  topRealness(): Profile[] {
    const s = load();
    const all = [...DEMO_MEMBERS.map((m) => member(m.id, s))];
    if (s.me && s.seated) all.push(member('u-me', s));
    return all.sort((a, b) => b.realness - a.realness).slice(0, 5);
  },
  /* Everyone with a seat, for the @ autocomplete. Through member() so the
     realness beside a handle is the current one and not the seeded constant. */
  members(): Profile[] {
    const s = load();
    const all = DEMO_MEMBERS.map((m) => member(m.id, s));
    if (s.me && s.seated) all.push(member('u-me', s));
    return all.sort((a, b) => a.name.localeCompare(b.name));
  },
  /** Null means go ahead. Otherwise the moment the room can be called in
      again, so the composer can say so BEFORE the writing happens — the
      broadcast itself is dropped without a word once the limit is hit. */
  canBlastEveryone(): string | null { return blastLockedUntil(load(), 'u-me'); },
  myProfile(): Profile | null { const s = load(); return s.seated && s.me ? member('u-me', s) : null; },
  updateProfile(fields: Partial<Profile>): Profile {
    const s = load();
    s.me = { ...(s.me || DEMO_ME), ...fields }; save(s);
    return member('u-me', s);
  },
  profileByHandle(handle: string): Profile | null {
    const s = load(); settle(s);
    if (s.me && handle === s.me.handle) return member('u-me', s);
    const m = DEMO_MEMBERS.find((x) => x.handle === handle);
    return m ? member(m.id, s) : null;
  },
  feed(): Post[] {
    const s = load(); settle(s);
    return [...s.posts].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((p) => toPost(p, s));
  },
  post(id: string): Post | null {
    const s = load(); settle(s);
    const p = s.posts.find((x) => x.id === id);
    return p ? toPost(p, s) : null;
  },
  postsByAuthor(handle: string): Post[] {
    const prof = this.profileByHandle(handle);
    if (!prof) return [];
    return this.feed().filter((p) => p.author.id === prof.id);
  },
  createPost(body: string, imageDataUrl: string | null, deadline: string | null): Post {
    const s = load();
    const p: StoredPost = {
      ...basePost(), id: 'p' + Date.now(), authorId: 'u-me',
      kind: deadline ? 'pledge' : 'post', deadline,
      body, image_url: imageDataUrl, created_at: new Date().toISOString(),
      reactions: {},
    };
    s.posts.push(p);
    /* After the row exists, exactly like the after-insert trigger: the body
       that was stored is the body that gets parsed. */
    fanMentions(s, 'post', p.id, p.id, p.body, p.authorId);
    save(s);
    return toPost(p, s);
  },
  /* A poll is a post with options, and `deadline` doubles as the close time
     so pollStatus reads the same column a pledge's clock lives in. */
  createPoll(body: string, options: string[], closesAt: string | null): void {
    const s = load();
    const id = 'p' + Date.now();
    const labels = options.map((o) => o.trim()).filter(Boolean).slice(0, POLL_MAX_OPTIONS);
    const p: StoredPost = {
      ...basePost(), id, authorId: 'u-me', kind: 'poll', deadline: closesAt,
      body, image_url: null, created_at: new Date().toISOString(),
      reactions: {},
      options: labels.map((label, idx) => ({ id: `${id}-o${idx}`, idx, label })),
    };
    s.posts.push(p);
    /* A poll is a row in `posts`, and the mention trigger hangs off that
       table — so asking the room a question mentions people just like any
       other post does. Same call, same rules. */
    fanMentions(s, 'post', p.id, p.id, p.body, p.authorId);
    save(s);
  },
  /* One vote per member, changeable while the poll is live — passing null
     withdraws it. Changing your mind is the reason polls stay open. */
  castVote(postId: string, optionId: string | null): void {
    const s = load();
    const p = s.posts.find((x) => x.id === postId);
    if (!p) return;
    if (pollStatus({ kind: p.kind, deadline: p.deadline }) !== 'live') return;   // not a poll, or closed
    if (optionId === null) delete p.votes['u-me'];
    else if (p.options.some((o) => o.id === optionId)) p.votes['u-me'] = optionId;
    else return;                                                                 // not an option on this poll
    save(s);
  },
  comments(postId: string): Comment[] {
    const s = load();
    return s.comments.filter((c) => c.post_id === postId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((c) => ({ id: c.id, post_id: c.post_id, parent_id: c.parent_id, body: c.body, created_at: c.created_at, author: member(c.authorId, s) }));
  },
  addComment(postId: string, body: string, parentId: string | null): Comment {
    const s = load();
    const c: StoredComment = { id: 'c' + Date.now(), post_id: postId, parent_id: parentId, authorId: 'u-me', body, created_at: new Date().toISOString() };
    s.comments.push(c);
    /* The @ counts wherever it was typed. `post_id` stays the thread the
       comment lives in, so the notification opens the post and not a profile. */
    fanMentions(s, 'comment', c.id, c.post_id, c.body, c.authorId);
    save(s);
    return { id: c.id, post_id: c.post_id, parent_id: c.parent_id, body: c.body, created_at: c.created_at, author: member('u-me', s) };
  },
  reactors(postId: string): Reactor[] {
    const s = load();
    const p = s.posts.find((x) => x.id === postId);
    if (!p) return [];
    return Object.entries(p.reactions)
      .filter(([, kinds]) => kinds.length > 0)
      .map(([uid, kinds]) => ({ profile: member(uid, s), kinds: kinds as ReactionKind[] }));
  },
  setReaction(postId: string, kind: ReactionKind): void {
    const s = load();
    const p = s.posts.find((x) => x.id === postId);
    if (!p) return;
    const mine = p.reactions['u-me'] || [];
    /* one reaction per post: same kind removes, new kind replaces */
    p.reactions['u-me'] = mine.includes(kind) ? [] : [kind];
    save(s);
  },
  myInvite(): MyInvite | null {
    return load().invite ?? null;
  },
  mintInvite(): string {
    const s = load();
    if (s.invite) return s.invite.code;
    const AB = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    const bytes = new Uint8Array(12);
    (globalThis.crypto || window.crypto).getRandomValues(bytes);
    const body = Array.from(bytes, (b) => AB[b % 32]).join('');
    const code = `CIRCLE-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
    s.invite = { code, used_at: null, used_by_name: null, used_by_handle: null };
    save(s);
    return code;
  },
  myChecks(): { byMe: CheckEntry[]; onMe: CheckEntry[] } {
    const s = load(); settle(s);
    const entry = (p: StoredPost, other: Profile): CheckEntry => ({
      other, checked_at: p.created_at,
      pledge: {
        id: p.id, body: p.body, kind: p.kind, deadline: p.deadline, proof_at: p.proof_at, lapsed: p.lapsed,
        settled_at: p.settled_at, settled_delta: p.settled_delta,
        author: member(p.authorId, s),
        verdictUp: Object.values(p.verdicts).filter((v) => v === 1).length,
        verdictDown: Object.values(p.verdicts).filter((v) => v === -1).length,
        myVerdict: p.verdicts['u-me'] ?? 0,
      },
    });
    const byMe = s.posts.filter((p) => p.checks.includes('u-me')).map((p) => entry(p, member(p.authorId, s)));
    const onMe = s.posts.filter((p) => p.authorId === 'u-me')
      .flatMap((p) => p.checks.map((uid) => entry(p, member(uid, s))));
    return { byMe, onMe };
  },
  notifications(): Notification[] {
    const s = load();
    if (!s.notifs) { s.notifs = seedNotifs(); save(s); }
    return s.notifs
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((n) => ({ id: n.id, kind: n.kind, meta: n.meta, post_id: n.post_id, excerpt: n.excerpt, seen: n.seen, created_at: n.created_at, actor: member(n.actorId, s) }));
  },
  unseenCount(): number {
    const s = load();
    if (!s.notifs) { s.notifs = seedNotifs(); save(s); }
    return s.notifs.filter((n) => !n.seen).length;
  },
  markAllSeen(): void {
    const s = load();
    (s.notifs || []).forEach((n) => { n.seen = true; });
    save(s);
  },
  realnessCheck(postId: string): void {
    const s = load();
    const p = s.posts.find((x) => x.id === postId);
    if (!p || p.authorId === 'u-me' || p.checks.includes('u-me')) return;
    p.checks.push('u-me'); save(s);
  },
  /* Feature B: proof is an append-only log, not one receipt. One row per
     image so a single day can hold several shots, and the body rides on the
     first row only — exactly how add_proof_entry() writes it in Postgres. */
  addProofEntry(postId: string, body: string, imageDataUrls: string[]): void {
    const s = load(); settle(s);
    const p = s.posts.find((x) => x.id === postId);
    if (!p || p.authorId !== 'u-me' || p.settled_at) return;
    /* canAddProof, not "is it open": a pledge that already showed something
       stays open to more proof right up to the clock. That is the feature. */
    if (!canAddProof({ kind: p.kind, deadline: p.deadline, proof_at: p.proof_at, lapsed: p.lapsed })) return;
    const now = new Date().toISOString();
    const text = body.trim();
    const urls = imageDataUrls.filter(Boolean);
    if (urls.length === 0 && !text) return;                 // nothing to log
    /* a pledge from before the log keeps its receipt: back-fill it as entry
       one now, or appending would make it vanish from the day list. */
    if (p.proofs.length === 0) {
      const legacy = legacyProofEntry(p);
      if (legacy) p.proofs.push(legacy);
    }
    /* Server-stamped on the Supabase side; here this store IS the server.
       Same helpers the UI renders the tag with, so demo and live agree on
       which day of the window an upload landed on. */
    const day_index = dayIndexOf(p.created_at, now);
    const day_date = dayKeyOf(now);
    const push = (image_url: string | null, withBody: boolean) => {
      p.proofs.push({
        id: `pf${Date.now()}-${p.proofs.length}`, body: withBody ? (text || null) : null,
        image_url, day_index, day_date, created_at: now,
      });
    };
    if (urls.length) urls.forEach((u, i) => push(u, i === 0));
    else push(null, true);
    /* proof_at marks the FIRST entry ever — it is what flips the pledge from
       'open' to 'delivered', so every later entry must leave it alone. */
    if (!p.proof_at) p.proof_at = now;
    save(s);
  },
  /* Kept for anything still calling the old single-proof path. The log is
     the only storage now, so this is a one-image append. */
  submitProof(postId: string, body: string, imageDataUrl: string | null): void {
    this.addProofEntry(postId, body, imageDataUrl ? [imageDataUrl] : []);
  },
  /* A verdict no longer touches realness. While the clock runs it is a
     running tally — signal for the author, nothing on the ledger. The whole
     tally lands in one write when settle() concludes the pledge. */
  setVerdict(postId: string, value: 1 | -1): void {
    const s = load(); settle(s);
    const p = s.posts.find((x) => x.id === postId);
    if (!p || p.authorId === 'u-me') return;
    if (p.settled_at) return;   // the record is closed; the tally became the score
    if (!verdictsOpen({ kind: p.kind, deadline: p.deadline, proof_at: p.proof_at, lapsed: p.lapsed })) return;
    const prev = p.verdicts['u-me'] ?? 0;
    if (prev === value) delete p.verdicts['u-me'];   // same kind again withdraws it
    else p.verdicts['u-me'] = value;                 // the other kind swaps it
    save(s);
  },
};
