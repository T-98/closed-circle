'use client';
/* Demo mode: the full experience with seeded data, no backend. */
import { CheckEntry, Comment, LAPSE_PENALTY, MyInvite, Notification, Post, Profile, ReactionKind, Reactor, SeatStats, pledgeStatus } from './types';

const LS_KEY = 'closed-circle-demo-v2';

interface StoredPost {
  id: string; authorId: string; kind: 'post' | 'pledge'; body: string; image_url: string | null;
  created_at: string; reactions: Record<string, ReactionKind[]>;
  deadline: string | null; proof_body: string | null; proof_image_url: string | null; proof_at: string | null;
  lapsed: boolean; drained: boolean;
  checks: string[];                       // userIds demanding proof
  verdicts: Record<string, 1 | -1>;       // userId -> verdict on the proof
}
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
}

const av = (n: number) => `/assets/avatar-a${n}.svg`;
const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
const ahead = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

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

const basePost = { kind: 'post' as const, deadline: null, proof_body: null, proof_image_url: null, proof_at: null, lapsed: false, drained: false, checks: [], verdicts: {} };

function seedPosts(): StoredPost[] {
  return [
    { ...basePost, id: 'p0', authorId: 'u-mara', kind: 'pledge', created_at: ago(5), deadline: ahead(38),
      body: 'PLEDGE: pilot batch of 60 units ships Friday. Photos of the pallet or it didn’t happen.',
      image_url: null, reactions: { 'u-dev': ['ship'], 'u-sam': ['respect'] },
      checks: ['u-dev', 'u-ana'], verdicts: {} },
    { ...basePost, id: 'p1', authorId: 'u-dev', created_at: ago(2),
      body: 'Real talk: I told everyone we crossed $10k MRR last month. What I didn’t say is that churn ate half of it back in three weeks. Rebuilding the onboarding flow before I spend another dollar on acquisition. If you’ve fixed early churn without burning the roadmap, I want to hear how.',
      image_url: null, reactions: { 'u-mara': ['real'], 'u-ana': ['real'], 'u-sam': ['respect'] } },
    { ...basePost, id: 'p2', authorId: 'u-ana', kind: 'pledge', created_at: ago(80), deadline: ago(10),
      body: 'PLEDGE: FDA pre-sub letter out the door by Friday. Holding myself to it here.',
      image_url: null, reactions: { 'u-sam': ['ship'], 'u-dev': ['respect'] },
      checks: ['u-sam'], proof_body: 'Sent Tuesday, three days early. Confirmation attached; the circle works.', proof_image_url: '/assets/default-cover.svg', proof_at: ago(58),
      verdicts: { 'u-sam': 1, 'u-dev': 1, 'u-mara': 1 } },
    { ...basePost, id: 'p3', authorId: 'u-jt', kind: 'pledge', created_at: ago(120), deadline: ago(24),
      body: 'PLEDGE: landing page and waitlist live by Sunday. For real this time.',
      image_url: null, reactions: { 'u-dev': ['cap'], 'u-sam': ['cooked'], 'u-mara': ['cope'] }, checks: ['u-mara', 'u-dev', 'u-ana'], lapsed: true, drained: true },
    { ...basePost, id: 'p4', authorId: 'u-sam', created_at: ago(26),
      body: 'Something I wish someone had told me before the exit: the loneliness doesn’t come from working alone. It comes from editing yourself in every room. Investors get the confident cut. Team gets the calm cut. Family gets the fine-I-promise cut. Find one room where you post the raw footage. That’s what this one is for.',
      image_url: null, reactions: { 'u-mara': ['felt'], 'u-dev': ['felt'], 'u-ana': ['felt'] } },
  ];
}

function seedComments(): StoredComment[] {
  return [
    { id: 'c1', post_id: 'p1', parent_id: null, authorId: 'u-ana', created_at: ago(1.5), body: 'Cohort your churn before you touch onboarding. Ours looked like a product problem; it was actually two bad-fit customer segments we should never have sold to.' },
    { id: 'c2', post_id: 'p1', parent_id: 'c1', authorId: 'u-dev', created_at: ago(1.2), body: 'That maps. The churned accounts almost all came from one campaign. Killing it today.' },
    { id: 'c3', post_id: 'p0', parent_id: null, authorId: 'u-dev', created_at: ago(3), body: 'Checking you on this one. Friday, pallet photos.' },
    { id: 'c4', post_id: 'p3', parent_id: null, authorId: 'u-mara', created_at: ago(30), body: 'Third week running. We see you, JT.' },
  ];
}

function seedNotifs(): StoredNotif[] {
  return [
    { id: 'n1', actorId: 'u-sam', kind: 'reaction', meta: 'respect', post_id: null, excerpt: 'How did today actually go?', seen: false, created_at: ago(2) },
    { id: 'n2', actorId: 'u-mara', kind: 'check', meta: '', post_id: null, excerpt: 'Your open pledge — the circle is watching the clock', seen: false, created_at: ago(6) },
    { id: 'n3', actorId: 'u-ana', kind: 'proof', meta: '', post_id: 'p2', excerpt: 'PLEDGE: FDA pre-sub letter out the door by Friday.', seen: false, created_at: ago(58) },
  ];
}

function fresh(): DemoState {
  return { me: null, seated: false, claimed: 41, posts: seedPosts(), comments: seedComments(), realness: { ...BASE_REALNESS }, notifs: seedNotifs() };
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

/** Lazily settle expired pledges: mark lapsed, drain realness once. */
function settle(s: DemoState): void {
  let dirty = false;
  for (const p of s.posts) {
    if (p.kind === 'pledge' && !p.proof_at && !p.drained && p.deadline && new Date(p.deadline).getTime() < Date.now()) {
      p.lapsed = true; p.drained = true;
      s.realness[p.authorId] = (s.realness[p.authorId] ?? 0) - LAPSE_PENALTY;
      dirty = true;
    }
  }
  if (dirty) save(s);
}

function member(id: string, s: DemoState): Profile {
  const base = id === 'u-me' ? (s.me || DEMO_ME) : (DEMO_MEMBERS.find((m) => m.id === id) || DEMO_ME);
  return { ...base, realness: s.realness[id] ?? base.realness };
}

function toPost(p: StoredPost, s: DemoState): Post {
  const counts: Record<ReactionKind, number> = { respect: 0, real: 0, felt: 0, ship: 0, cap: 0, cope: 0, cooked: 0 };
  Object.values(p.reactions).forEach((ks) => ks.forEach((k) => { counts[k]++; }));
  const up = Object.values(p.verdicts).filter((v) => v === 1).length;
  const down = Object.values(p.verdicts).filter((v) => v === -1).length;
  return {
    id: p.id, kind: p.kind, body: p.body, image_url: p.image_url, created_at: p.created_at,
    author: member(p.authorId, s), reactions: counts,
    myReactions: (p.reactions['u-me'] || []) as ReactionKind[],
    commentCount: s.comments.filter((c) => c.post_id === p.id).length,
    deadline: p.deadline, proof_body: p.proof_body, proof_image_url: p.proof_image_url, proof_at: p.proof_at,
    lapsed: p.lapsed, checkCount: p.checks.length, iChecked: p.checks.includes('u-me'),
    verdictUp: up, verdictDown: down, myVerdict: p.verdicts['u-me'] ?? 0,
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
      ...basePost, id: 'p' + Date.now(), authorId: 'u-me',
      kind: deadline ? 'pledge' : 'post', deadline,
      body, image_url: imageDataUrl, created_at: new Date().toISOString(),
      reactions: {}, checks: [], verdicts: {},
    };
    s.posts.push(p); save(s);
    return toPost(p, s);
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
    s.comments.push(c); save(s);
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
  submitProof(postId: string, body: string, imageDataUrl: string | null): void {
    const s = load();
    const p = s.posts.find((x) => x.id === postId);
    if (!p || p.authorId !== 'u-me' || p.proof_at) return;
    if (pledgeStatus({ kind: p.kind, deadline: p.deadline, proof_at: p.proof_at, lapsed: p.lapsed }) !== 'open') return;
    p.proof_body = body; p.proof_image_url = imageDataUrl; p.proof_at = new Date().toISOString();
    save(s);
  },
  setVerdict(postId: string, value: 1 | -1): void {
    const s = load();
    const p = s.posts.find((x) => x.id === postId);
    if (!p || p.authorId === 'u-me' || !p.proof_at) return;
    const prev = p.verdicts['u-me'] ?? 0;
    if (prev === value) {
      delete p.verdicts['u-me'];
      s.realness[p.authorId] = (s.realness[p.authorId] ?? 0) - value;
    } else {
      p.verdicts['u-me'] = value;
      s.realness[p.authorId] = (s.realness[p.authorId] ?? 0) - prev + value;
    }
    save(s);
  },
};
