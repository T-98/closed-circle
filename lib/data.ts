'use client';
/* Unified data layer. Every page talks to this API; underneath it is either
   the demo store (no env vars) or Supabase (env vars present). */
import { DEMO_MODE, supabase } from './supabase/client';
import { demo } from './demo';
import { rankFeed } from './rank';
import { CheckEntry, Comment, MyInvite, Notification, PollOption, Post, Profile, ProofEntry, ReactionKind, Reactor, SeatStats, dayIndexOf, dayKeyOf } from './types';

export { DEMO_MODE };

/* Supabase/PostgREST errors are plain objects — thrown raw they render as
   "[object Object]" in the Next.js overlay. Always convert to a real Error
   with a readable message (and a fix hint for schema drift). */
function fail(ctx: string, error: { message?: string; code?: string; details?: string } | null): never {
  const msg = error?.message || 'unknown error';
  const schemaDrift = error?.code === 'PGRST204' || /schema cache|column .* does not exist|relation .* does not exist|function .* does not exist/i.test(msg);
  const hint = schemaDrift ? ' — your database schema is behind the app. Run `supabase db push` from the project folder, then reload.' : '';
  throw new Error(`${ctx} failed: ${msg}${hint}`);
}

export type Provider = 'google' | 'apple' | 'twitter' | 'linkedin_oidc';

/* ---------------- auth ---------------- */

export async function getUser(): Promise<{ id: string } | null> {
  if (DEMO_MODE) return demo.getUser();
  const { data } = await supabase().auth.getUser();
  return data.user ? { id: data.user.id } : null;
}

export async function signIn(provider: Provider): Promise<void> {
  if (DEMO_MODE) { demo.signIn(); window.location.href = '/onboarding'; return; }
  await supabase().auth.signInWithOAuth({
    provider,
    options: { redirectTo: `${window.location.origin}/onboarding` },
  });
}

export async function signOut(): Promise<void> {
  if (DEMO_MODE) { demo.signOut(); window.location.href = '/'; return; }
  await supabase().auth.signOut();
  window.location.href = '/';
}

/* ---------------- seats & profiles ---------------- */

export async function seatStats(): Promise<SeatStats> {
  if (DEMO_MODE) return demo.seatStats();
  const { data } = await supabase().rpc('seat_stats');
  return { claimed: data?.claimed ?? 0, total: data?.total ?? 500 };
}

export async function myProfile(): Promise<Profile | null> {
  if (DEMO_MODE) return demo.myProfile();
  const user = await getUser();
  if (!user) return null;
  const { data } = await supabase().from('profiles').select('*').eq('id', user.id).maybeSingle();
  return (data as Profile) || null;
}

export async function claimSeat(inviteCode: string, handle: string, name: string): Promise<{ ok: boolean; seat?: number; error?: string }> {
  if (DEMO_MODE) {
    const r = demo.claimSeat(inviteCode);
    if (r.ok) demo.updateProfile({ handle: handle || 'you', name: name || 'You' });
    return r;
  }
  const { data, error } = await supabase().rpc('claim_seat', {
    invite_code: inviteCode.trim(),
    wanted_handle: handle.trim().toLowerCase(),
    wanted_name: name.trim(),
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, seat: data as number };
}

export async function updateProfile(fields: Partial<Profile>): Promise<Profile | null> {
  if (DEMO_MODE) return demo.updateProfile(fields);
  const user = await getUser();
  if (!user) return null;
  const { data, error } = await supabase().from('profiles').update(fields).eq('id', user.id).select().single();
  if (error) fail('saving your profile', error);
  return data as Profile;
}

export async function profileByHandle(handle: string): Promise<Profile | null> {
  if (DEMO_MODE) return demo.profileByHandle(handle);
  const { data } = await supabase().from('profiles').select('*').eq('handle', handle).maybeSingle();
  return (data as Profile) || null;
}

export async function uploadImage(file: File, kind: 'post' | 'avatar' | 'cover'): Promise<string> {
  if (DEMO_MODE) {
    return new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.readAsDataURL(file);
    });
  }
  const user = await getUser();
  if (!user) throw new Error('not signed in');
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
  /* A proof day can carry several images, uploaded in parallel — the
     millisecond alone is not unique, and `upsert: true` would then quietly
     overwrite the first shot with the second. The random token makes every
     object its own path. */
  const path = `${user.id}/${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase().storage.from('images').upload(path, file, { upsert: true });
  if (error) fail('uploading the image', error);
  return supabase().storage.from('images').getPublicUrl(path).data.publicUrl;
}

export async function topRealness(): Promise<Profile[]> {
  if (DEMO_MODE) return demo.topRealness();
  const { data } = await supabase()
    .from('profiles').select('*').not('seat_no', 'is', null)
    .order('realness', { ascending: false }).limit(5);
  return (data || []) as Profile[];
}

/** The whole room, by name — the roster the @ autocomplete searches.
    Seated members only: an unclaimed seat has no handle to mention.
    Capped at the seat cap so this can never become an unbounded read —
    500 IS the room, and the limit is a floor under a schema surprise
    rather than pagination we would ever need. */
/* Memoised for the page's lifetime. Every open comment box wants this list to
   drive its @ autocomplete, and a feed of twenty posts asking twenty times for
   the same 500 rows is the kind of thing that only shows up as a bill. The
   promise is cached, not the result, so concurrent callers share one request.
   Demo mode reads localStorage and is cheap, so it is left alone. */
let membersCache: Promise<Profile[]> | null = null;

export async function members(): Promise<Profile[]> {
  if (DEMO_MODE) return demo.members();
  if (!membersCache) {
    membersCache = (async () => {
      const { data, error } = await supabase()
        .from('profiles').select('*').not('seat_no', 'is', null)
        .order('name', { ascending: true }).limit(500);
      if (error) fail('loading the member list', error);
      return (data || []) as Profile[];
    })().catch((e) => {
      /* Never cache a failure — a member who was offline for one keystroke
         should get the list on the next one. */
      membersCache = null;
      throw e;
    });
  }
  return membersCache;
}

/* ---------------- the one invite ---------------- */

/** My invite, if I've minted it. One per member, enforced in the database. */
export async function myInvite(): Promise<MyInvite | null> {
  if (DEMO_MODE) return demo.myInvite();
  const { data, error } = await supabase().rpc('my_invite');
  if (error) fail('loading your invite', error);
  const row = Array.isArray(data) ? data[0] : data;
  return row ? (row as MyInvite) : null;
}

/** Mint it. Idempotent — calling twice returns the same code, never a second one. */
export async function mintInvite(): Promise<string> {
  if (DEMO_MODE) return demo.mintInvite();
  const { data, error } = await supabase().rpc('mint_invite');
  if (error) fail('minting your invite', error);
  return data as string;
}

/* ---------------- mentions ----------------
   Note what is NOT here: no mention list, no recipient ids, no fan-out call.
   Triggers on posts and comments parse `@handle` / `@everyone` out of the
   stored body themselves — see the note above createPost. The only thing the
   client needs from the database is whether a broadcast is currently allowed,
   so the composer can say so before someone writes three paragraphs. */

/** When I'm next allowed to @everyone — an ISO timestamp, or null if right now.
    One broadcast per member per EVERYONE_COOLDOWN_HOURS; the database is what
    actually holds that line. */
export async function canBlastEveryone(): Promise<string | null> {
  if (DEMO_MODE) return demo.canBlastEveryone();
  const { data, error } = await supabase().rpc('can_blast_everyone');
  /* No fail() on purpose. This read only drives a warning label — the real
     limit lives in fan_mentions(), which silently skips a throttled blast
     whatever this call returned. Throwing here would turn a cosmetic hiccup
     into a member losing their writing, so a failure reads as "allowed" and
     the worst case is an unannounced skip instead of a rejected post. */
  if (error) return null;
  return (data as string | null) ?? null;
}

/* ---------------- posts ---------------- */

/* NOTE the !author_id hint: posts↔profiles have several relationship paths
   (direct FK + the reaction/check/verdict junction tables), so the embed
   must name its column or PostgREST refuses to guess. */
const POST_SELECT = '*, author:profiles!author_id(*), comments(count), post_reactions(kind, user_id), pledge_checks(user_id), pledge_verdicts(user_id, value), pledge_proofs(id, body, image_url, day_index, day_date, created_at), poll_options(id, idx, label), poll_votes(user_id, option_id)';

function shapePost(row: any, myId: string | null): Post {
  const counts: Record<ReactionKind, number> = { respect: 0, real: 0, felt: 0, ship: 0, cap: 0, cope: 0, cooked: 0 };
  const mine: ReactionKind[] = [];
  (row.post_reactions || []).forEach((r: any) => {
    counts[r.kind as ReactionKind]++;
    if (myId && r.user_id === myId) mine.push(r.kind as ReactionKind);
  });
  const checks = row.pledge_checks || [];
  const verdicts = row.pledge_verdicts || [];

  /* The proof log, oldest first — a daily pledge is read top to bottom.
     day_date arrives as a plain 'YYYY-MM-DD' string and stays one: turning it
     into a Date would drag it through the browser's timezone and slide the day
     tag by one for anyone west of the server. */
  let proofs: ProofEntry[] = (row.pledge_proofs || [])
    .map((p: any): ProofEntry => ({
      id: p.id, body: p.body ?? null, image_url: p.image_url ?? null,
      day_index: p.day_index, day_date: p.day_date, created_at: p.created_at,
    }))
    .sort((a: ProofEntry, b: ProofEntry) => a.created_at.localeCompare(b.created_at));

  /* Old pledges kept their single proof inline on this row. The migration
     back-fills those into pledge_proofs, but a client running against a
     database that has not been pushed yet must still render the receipt it
     has — so synthesise the one entry and stamp its day the way the server
     would. Legacy proof always lands on the day it was delivered. */
  if (proofs.length === 0 && row.proof_at) {
    proofs = [{
      id: `legacy-${row.id}`,
      body: row.proof_body ?? null,
      image_url: row.proof_image_url ?? null,
      day_index: dayIndexOf(row.created_at, row.proof_at),
      day_date: dayKeyOf(row.proof_at),
      created_at: row.proof_at,
    }];
  }

  /* Poll options in the author's order, each carrying its own tally. */
  const pollVotes = row.poll_votes || [];
  const poll: PollOption[] = (row.poll_options || [])
    .map((o: any): PollOption => ({
      id: o.id, idx: o.idx, label: o.label,
      votes: pollVotes.filter((v: any) => v.option_id === o.id).length,
    }))
    .sort((a: PollOption, b: PollOption) => a.idx - b.idx);

  return {
    id: row.id, kind: row.kind || 'post', body: row.body, image_url: row.image_url, created_at: row.created_at,
    author: row.author as Profile, reactions: counts, myReactions: mine,
    commentCount: row.comments?.[0]?.count ?? 0,
    deadline: row.deadline, proof_body: row.proof_body, proof_image_url: row.proof_image_url,
    proof_at: row.proof_at, lapsed: !!row.lapsed,
    checkCount: checks.length, iChecked: !!myId && checks.some((c: any) => c.user_id === myId),
    verdictUp: verdicts.filter((v: any) => v.value === 1).length,
    verdictDown: verdicts.filter((v: any) => v.value === -1).length,
    myVerdict: (myId && (verdicts.find((v: any) => v.user_id === myId)?.value ?? 0)) as 1 | -1 | 0,
    /* null while the clock runs: the verdicts above are a tally, not a score */
    settled_at: row.settled_at ?? null, settled_delta: row.settled_delta ?? 0,
    proofs,
    poll,
    myVote: (myId && (pollVotes.find((v: any) => v.user_id === myId)?.option_id ?? null)) || null,
    voteTotal: pollVotes.length,
  };
}

export async function getFeed(): Promise<Post[]> {
  if (DEMO_MODE) {
    const u = await demo.getUser();
    return rankFeed(await demo.feed(), u?.id ?? null);
  }
  /* The single write path for pledge realness: this concludes every pledge
     whose clock ran out — applying the verdict tally, or the lapse penalty —
     before we read the rows back. Errors are swallowed on purpose: a member
     with no permission to settle still gets a feed. */
  await supabase().rpc('settle_pledges').then(() => undefined, () => undefined);
  const user = await getUser();
  const { data, error } = await supabase()
    .from('posts').select(POST_SELECT)
    .order('created_at', { ascending: false }).limit(100);
  if (error) fail('loading the feed', error);
  const myId = user?.id ?? null;
  return rankFeed((data || []).map((r) => shapePost(r, myId)), myId);
}

/** One post by id — the permalink behind notifications. */
export async function getPost(id: string): Promise<Post | null> {
  if (DEMO_MODE) return demo.post(id);
  /* Settle before reading here too, not only in getFeed. A permalink is a
     legitimate first entry point, and without this a pledge whose clock ran
     out one minute ago renders its conclusion — stamp, and a ledger line
     claiming the realness was counted — while settled_at is still null and
     nothing has moved. Same swallow-on-error rule as the feed. */
  await supabase().rpc('settle_pledges').then(() => undefined, () => undefined);
  const user = await getUser();
  const { data, error } = await supabase()
    .from('posts').select(POST_SELECT).eq('id', id).maybeSingle();
  if (error) fail('loading the post', error);
  return data ? shapePost(data, user?.id ?? null) : null;
}

export async function postsByAuthor(handle: string): Promise<Post[]> {
  if (DEMO_MODE) return demo.postsByAuthor(handle);
  const prof = await profileByHandle(handle);
  if (!prof) return [];
  /* The profile shows pledge cards and the realness ledger side by side, so
     an unsettled pledge here reads as a score the number does not agree with. */
  await supabase().rpc('settle_pledges').then(() => undefined, () => undefined);
  const user = await getUser();
  const { data } = await supabase()
    .from('posts').select(POST_SELECT)
    .eq('author_id', prof.id).order('created_at', { ascending: false }).limit(100);
  return (data || []).map((r) => shapePost(r, user?.id ?? null));
}

/* Mentions ride along in `body` and nowhere else — do not go looking for the
   client-side plumbing, there isn't any. An after-insert trigger on posts
   (and one on comments, behind addComment) parses the stored body and fans the
   notifications out from inside the database. That is deliberate: if this call
   sent the recipient list, anyone could POST a payload naming all 500 members
   without ever typing an @, and the composer's cooldown warning would be the
   only thing standing in their way. */
export async function createPost(body: string, imageFile: File | null, deadline: string | null = null): Promise<void> {
  if (DEMO_MODE) {
    let dataUrl: string | null = null;
    if (imageFile) dataUrl = await uploadImage(imageFile, 'post');
    demo.createPost(body, dataUrl, deadline);
    return;
  }
  const user = await getUser();
  if (!user) throw new Error('not signed in');
  let image_url: string | null = null;
  if (imageFile) image_url = await uploadImage(imageFile, 'post');
  const { error } = await supabase().from('posts').insert({
    author_id: user.id, body, image_url,
    kind: deadline ? 'pledge' : 'post', deadline,
  });
  if (error) fail(deadline ? 'creating the pledge' : 'creating the post', error);
}

/* ---------------- polls ---------------- */

/** Ask the room. The post row and its options are written by one RPC, in one
    transaction, so a poll can never exist with nothing to vote on. The close
    time is stored in `deadline` — same column the pledge clock uses. */
export async function createPoll(body: string, options: string[], closesAt: string | null): Promise<void> {
  if (DEMO_MODE) { demo.createPoll(body, options, closesAt); return; }
  const { error } = await supabase().rpc('create_poll', {
    p_body: body, p_image_url: null, p_options: options, p_closes_at: closesAt,
  });
  if (error) fail('creating the poll', error);
}

/** One vote per member per poll. The primary key is (post_id, user_id), so
    changing your mind is a delete then an insert — same shape as setVerdict.
    A null option withdraws the vote and leaves no row behind. */
export async function castVote(postId: string, optionId: string | null): Promise<void> {
  if (DEMO_MODE) { demo.castVote(postId, optionId); return; }
  const user = await getUser();
  if (!user) throw new Error('not signed in');
  const { error: undo } = await supabase().from('poll_votes').delete().match({ post_id: postId, user_id: user.id });
  if (undo) fail('withdrawing your vote', undo);
  if (optionId) {
    const { error } = await supabase().from('poll_votes').insert({ post_id: postId, user_id: user.id, option_id: optionId });
    if (error) fail('casting your vote', error);
  }
}

/* ---------------- realness ---------------- */

export async function realnessCheck(postId: string): Promise<void> {
  if (DEMO_MODE) { demo.realnessCheck(postId); return; }
  const user = await getUser();
  if (!user) throw new Error('not signed in');
  const { error } = await supabase().from('pledge_checks').insert({ post_id: postId, user_id: user.id });
  if (error) fail('realness check', error);
}

/** Append one entry to a pledge's proof log — a day's worth of receipts.
    Every image becomes its own row sharing the day; the note rides the first
    one. Which day of the pledge window it is is decided SERVER-side, so
    nobody can back-date a day they missed. */
export async function addProofEntry(postId: string, body: string, files: File[]): Promise<void> {
  if (DEMO_MODE) {
    /* in demo mode uploadImage just reads the file into a data URL */
    const dataUrls = await Promise.all(files.map((f) => uploadImage(f, 'post')));
    demo.addProofEntry(postId, body, dataUrls);
    return;
  }
  /* Upload in parallel: a five-image day should cost one round trip's
     latency, not five in a row. Promise.all keeps the order the author
     picked, which is the order the day renders in. */
  const urls = await Promise.all(files.map((f) => uploadImage(f, 'post')));
  const { error } = await supabase().rpc('add_proof_entry', {
    p_post_id: postId, p_body: body, p_image_urls: urls,
  });
  if (error) fail('adding your proof', error);
}

/** The old one-shot proof call, kept so nothing that still uses it breaks.
    The direct posts-row update is gone: proof is an append-only log now, and
    only the RPC can stamp an entry with its day of the window. */
export async function submitProof(postId: string, body: string, imageFile: File | null): Promise<void> {
  return addProofEntry(postId, body, imageFile ? [imageFile] : []);
}

export async function setVerdict(postId: string, value: 1 | -1, prev: 1 | -1 | 0): Promise<void> {
  if (DEMO_MODE) { demo.setVerdict(postId, value); return; }
  const user = await getUser();
  if (!user) throw new Error('not signed in');
  if (prev !== 0) {
    const { error } = await supabase().from('pledge_verdicts').delete().match({ post_id: postId, user_id: user.id });
    if (error) fail('withdrawing your verdict', error);
  }
  if (prev !== value) {
    const { error } = await supabase().from('pledge_verdicts').insert({ post_id: postId, user_id: user.id, value });
    if (error) fail('recording your verdict', error);
  }
}

/* ---------------- the checks center ---------------- */

const CHECK_PLEDGE = 'id, body, kind, deadline, proof_at, lapsed, settled_at, settled_delta, author:profiles!author_id(*), pledge_verdicts(user_id, value)';

/** Every check I've placed, and every check placed on me. */
export async function myChecks(): Promise<{ byMe: CheckEntry[]; onMe: CheckEntry[] }> {
  if (DEMO_MODE) return demo.myChecks();
  const user = await getUser();
  if (!user) return { byMe: [], onMe: [] };
  await supabase().rpc('settle_pledges').then(() => undefined, () => undefined);

  const [mine, theirs] = await Promise.all([
    supabase().from('pledge_checks')
      .select(`created_at, post:posts!post_id!inner(${CHECK_PLEDGE})`)
      .eq('user_id', user.id).order('created_at', { ascending: false }),
    supabase().from('pledge_checks')
      .select(`created_at, checker:profiles!user_id(*), post:posts!post_id!inner(${CHECK_PLEDGE})`)
      .eq('post.author_id', user.id).order('created_at', { ascending: false }),
  ]);
  if (mine.error) fail('loading your checks', mine.error);
  if (theirs.error) fail('loading checks on you', theirs.error);

  const shape = (row: any, other: Profile): CheckEntry => {
    const verdicts = row.post.pledge_verdicts || [];
    return {
      other, checked_at: row.created_at,
      pledge: {
        id: row.post.id, body: row.post.body, kind: row.post.kind, deadline: row.post.deadline,
        proof_at: row.post.proof_at, lapsed: row.post.lapsed, author: row.post.author,
        /* the checks center shows the same distinction the card does: a tally
           while the clock runs, a settled delta once it stopped */
        settled_at: row.post.settled_at ?? null, settled_delta: row.post.settled_delta ?? 0,
        verdictUp: verdicts.filter((v: any) => v.value === 1).length,
        verdictDown: verdicts.filter((v: any) => v.value === -1).length,
        myVerdict: (verdicts.find((v: any) => v.user_id === user.id)?.value ?? 0) as 1 | -1 | 0,
      },
    };
  };
  return {
    byMe: (mine.data || []).map((r: any) => shape(r, r.post.author)),
    onMe: (theirs.data || []).map((r: any) => shape(r, r.checker)),
  };
}

/* ---------------- notifications ---------------- */

function shapeNotif(row: any): Notification {
  return {
    id: row.id, kind: row.kind, meta: row.meta, post_id: row.post_id,
    excerpt: (row.post?.body || '').slice(0, 90), seen: row.seen,
    created_at: row.created_at, actor: row.actor as Profile,
  };
}

export async function getNotifications(): Promise<Notification[]> {
  if (DEMO_MODE) return demo.notifications();
  const { data, error } = await supabase()
    .from('notifications')
    .select('*, actor:profiles!actor_id(*), post:posts(body)')
    .order('created_at', { ascending: false }).limit(50);
  if (error) fail('loading notifications', error);
  return (data || []).map(shapeNotif);
}

export async function unseenCount(): Promise<number> {
  if (DEMO_MODE) return demo.unseenCount();
  const { count } = await supabase()
    .from('notifications').select('id', { count: 'exact', head: true }).eq('seen', false);
  return count ?? 0;
}

export async function markAllSeen(): Promise<void> {
  if (DEMO_MODE) { demo.markAllSeen(); return; }
  await supabase().from('notifications').update({ seen: true }).eq('seen', false);
}

/** Live wire: fires on every new notification for me. Returns unsubscribe.
    Websockets (Supabase Realtime), not webhooks — the browser holds a socket
    and the database pushes inserts down it the moment they commit. */
export function onNewNotification(meId: string, cb: () => void): () => void {
  if (DEMO_MODE) return () => undefined;
  const ch = supabase()
    .channel(`notif-${meId}`)
    .on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${meId}` },
      () => cb())
    .subscribe();
  return () => { void supabase().removeChannel(ch); };
}

/* ---------------- comments & reactions ---------------- */

export async function getComments(postId: string): Promise<Comment[]> {
  if (DEMO_MODE) return demo.comments(postId);
  const { data } = await supabase()
    .from('comments').select('*, author:profiles!author_id(*)')
    .eq('post_id', postId).order('created_at', { ascending: true });
  return (data || []) as unknown as Comment[];
}

export async function addComment(postId: string, body: string, parentId: string | null): Promise<Comment> {
  if (DEMO_MODE) return demo.addComment(postId, body, parentId);
  const user = await getUser();
  if (!user) throw new Error('not signed in');
  const { data, error } = await supabase()
    .from('comments').insert({ post_id: postId, author_id: user.id, body, parent_id: parentId })
    .select('*, author:profiles!author_id(*)').single();
  if (error) fail('adding your comment', error);
  return data as unknown as Comment;
}

/** Who reacted, with what — the panel behind the glyph summary. */
export async function getReactors(postId: string): Promise<Reactor[]> {
  if (DEMO_MODE) return demo.reactors(postId);
  const { data, error } = await supabase()
    .from('post_reactions')
    .select('kind, reactor:profiles!user_id(*)')
    .eq('post_id', postId);
  if (error) fail('loading reactions', error);
  const by = new Map<string, Reactor>();
  (data || []).forEach((r: any) => {
    const p = r.reactor as Profile;
    if (!by.has(p.id)) by.set(p.id, { profile: p, kinds: [] });
    by.get(p.id)!.kinds.push(r.kind as ReactionKind);
  });
  return [...by.values()];
}

/** One reaction per member per post. Same kind again = remove; new kind = swap. */
export async function setReaction(postId: string, kind: ReactionKind, prev: ReactionKind | null): Promise<void> {
  if (DEMO_MODE) { demo.setReaction(postId, kind); return; }
  const user = await getUser();
  if (!user) throw new Error('not signed in');
  if (prev) {
    await supabase().from('post_reactions').delete().match({ post_id: postId, user_id: user.id });
  }
  if (prev !== kind) {
    const { error } = await supabase().from('post_reactions').insert({ post_id: postId, user_id: user.id, kind });
    if (error) fail('reacting', error);
  }
}

/* ---------------- push subscriptions ---------------- */

/** Attach this device so the room can reach it when the tab is closed. */
export async function savePushSub(sub: PushSubscriptionJSON): Promise<void> {
  if (DEMO_MODE) return;
  const { endpoint, keys } = sub;
  if (!endpoint || !keys?.p256dh || !keys?.auth) throw new Error('the browser handed us an incomplete subscription');
  const { error } = await supabase().rpc('save_push_subscription', {
    p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth,
    p_ua: typeof navigator === 'undefined' ? null : navigator.userAgent.slice(0, 200),
  });
  if (error) fail('attaching this device', error);
}

/** Detach it again. */
export async function dropPushSub(endpoint: string): Promise<void> {
  if (DEMO_MODE) return;
  const { error } = await supabase().rpc('drop_push_subscription', { p_endpoint: endpoint });
  if (error) fail('detaching this device', error);
}

/* ---------------- leaving ---------------- */

/** Full erase. Everything they wrote is removed and the seat returns to the
    pool. Irreversible by design — see supabase/migrations for what goes. */
export async function deleteAccount(): Promise<void> {
  if (DEMO_MODE) { demo.signOut(); window.location.href = '/'; return; }
  const { error } = await supabase().rpc('delete_account');
  if (error) fail('closing your seat', error);
  await supabase().auth.signOut();
  window.location.href = '/';
}
