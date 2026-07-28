'use client';
/* Unified data layer. Every page talks to this API; underneath it is either
   the demo store (no env vars) or Supabase (env vars present). */
import { DEMO_MODE, supabase } from './supabase/client';
import { demo } from './demo';
import { rankFeed } from './rank';
import { Comment, Post, Profile, ReactionKind, SeatStats } from './types';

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
  const path = `${user.id}/${kind}-${Date.now()}.${ext}`;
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

/* ---------------- posts ---------------- */

/* NOTE the !author_id hint: posts↔profiles have several relationship paths
   (direct FK + the reaction/check/verdict junction tables), so the embed
   must name its column or PostgREST refuses to guess. */
const POST_SELECT = '*, author:profiles!author_id(*), comments(count), post_reactions(kind, user_id), pledge_checks(user_id), pledge_verdicts(user_id, value)';

function shapePost(row: any, myId: string | null): Post {
  const counts: Record<ReactionKind, number> = { respect: 0, real: 0, felt: 0, ship: 0 };
  const mine: ReactionKind[] = [];
  (row.post_reactions || []).forEach((r: any) => {
    counts[r.kind as ReactionKind]++;
    if (myId && r.user_id === myId) mine.push(r.kind as ReactionKind);
  });
  const checks = row.pledge_checks || [];
  const verdicts = row.pledge_verdicts || [];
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
  };
}

export async function getFeed(): Promise<Post[]> {
  if (DEMO_MODE) {
    const u = await demo.getUser();
    return rankFeed(await demo.feed(), u?.id ?? null);
  }
  await supabase().rpc('settle_pledges').then(() => undefined, () => undefined); // lapse overdue pledges + drain realness
  const user = await getUser();
  const { data, error } = await supabase()
    .from('posts').select(POST_SELECT)
    .order('created_at', { ascending: false }).limit(100);
  if (error) fail('loading the feed', error);
  const myId = user?.id ?? null;
  return rankFeed((data || []).map((r) => shapePost(r, myId)), myId);
}

export async function postsByAuthor(handle: string): Promise<Post[]> {
  if (DEMO_MODE) return demo.postsByAuthor(handle);
  const prof = await profileByHandle(handle);
  if (!prof) return [];
  const user = await getUser();
  const { data } = await supabase()
    .from('posts').select(POST_SELECT)
    .eq('author_id', prof.id).order('created_at', { ascending: false }).limit(100);
  return (data || []).map((r) => shapePost(r, user?.id ?? null));
}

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

/* ---------------- realness ---------------- */

export async function realnessCheck(postId: string): Promise<void> {
  if (DEMO_MODE) { demo.realnessCheck(postId); return; }
  const user = await getUser();
  if (!user) throw new Error('not signed in');
  const { error } = await supabase().from('pledge_checks').insert({ post_id: postId, user_id: user.id });
  if (error) fail('realness check', error);
}

export async function submitProof(postId: string, body: string, imageFile: File | null): Promise<void> {
  if (DEMO_MODE) {
    let dataUrl: string | null = null;
    if (imageFile) dataUrl = await uploadImage(imageFile, 'post');
    demo.submitProof(postId, body, dataUrl);
    return;
  }
  let proof_image_url: string | null = null;
  if (imageFile) proof_image_url = await uploadImage(imageFile, 'post');
  const { error } = await supabase().from('posts')
    .update({ proof_body: body, proof_image_url, proof_at: new Date().toISOString() })
    .eq('id', postId);
  if (error) fail('delivering proof', error);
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

export async function toggleReaction(postId: string, kind: ReactionKind, on: boolean): Promise<void> {
  if (DEMO_MODE) { demo.toggleReaction(postId, kind); return; }
  const user = await getUser();
  if (!user) throw new Error('not signed in');
  if (on) {
    await supabase().from('post_reactions').insert({ post_id: postId, user_id: user.id, kind });
  } else {
    await supabase().from('post_reactions').delete().match({ post_id: postId, user_id: user.id, kind });
  }
}
