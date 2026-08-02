'use client';
/* Profile — a founder's track record. Cover, the 92px seal, tier pill,
   then three cards: realness history, the ledger, and what they're on
   the hook for right now. */
import { useCallback, useEffect, useState } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { useParams, useRouter } from 'next/navigation';
import AppNav from '@/components/AppNav';
import Shell from '@/components/Shell';
import PostCard from '@/components/PostCard';
import { Seal, tierOf } from '@/components/Seal';
import { IconEdit } from '@/components/Icon';
import LeaveCircle from '@/components/LeaveCircle';
import { getUser, myChecks, myProfile, postsByAuthor, profileByHandle, updateProfile, uploadImage } from '@/lib/data';
import { LAPSE_PENALTY, PledgeStatus, Post, Profile, canAddProof, pledgeStatus, timeLeft } from '@/lib/types';
import { toast } from 'sonner';

/* 14 weekly buckets of realness movement, derived from the record.
   Only movement that actually happened counts. A pledge sitting at
   `delivered` has receipts in but a running clock, so its verdict tally has
   moved nothing yet and must not appear here — that was the old bug, this
   chart used to pay out on day one. A settlement lands in the week its clock
   stopped, not the week the proof arrived. */
function history(posts: Post[]): { weeks: number[]; net: number } {
  const weeks = Array.from({ length: 14 }, () => 0);
  const now = Date.now();
  const bucket = (iso: string) => 13 - Math.floor((now - new Date(iso).getTime()) / (7 * 24 * 3.6e6));
  let net = 0;
  for (const p of posts) {
    if (p.kind !== 'pledge') continue;
    const st = pledgeStatus(p);
    /* settled_at is the truth; a concluded pledge awaiting the next sweep
       falls back to its deadline, which is the moment it stopped counting. */
    const settledOn = p.settled_at ?? p.deadline;
    if (st === 'concluded' && p.settled_at && settledOn) {
      const d = p.settled_delta;
      net += d;
      const b = bucket(settledOn);
      if (b >= 0 && b < 14) weeks[b] += d;
    }
    if (st === 'lapsed' && p.deadline) {
      net -= LAPSE_PENALTY;
      const b = bucket(p.deadline);
      if (b >= 0 && b < 14) weeks[b] -= LAPSE_PENALTY;
    }
  }
  return { weeks, net };
}

export default function ProfilePage() {
  const { handle } = useParams<{ handle: string }>();
  const [prof, setProf] = useState<Profile | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [meId, setMeId] = useState<string | null>(null);
  /* Only for highlighting a mention of the viewer inside a body. Held apart
     from meId because the gate below needs the session, not the profile row —
     a member mid-onboarding has the first and not yet the second. */
  const [meHandle, setMeHandle] = useState<string | null>(null);
  const [checksTaken, setChecksTaken] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: '', handle: '', headline: '', bio: '' });
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const router = useRouter();

  const load = useCallback(async () => {
    const p = await profileByHandle(String(handle));
    if (!p) { router.replace('/feed'); return; }
    setProf(p);
    setForm({ name: p.name, handle: p.handle, headline: p.headline, bio: p.bio });
    setPosts(await postsByAuthor(p.handle));
  }, [handle, router]);

  useEffect(() => {
    void getUser().then(async (u) => {
      if (!u) { router.replace('/'); return; }
      setMeId(u.id);
      /* Not awaited: the posts are the page, the self-highlight is a tint. */
      void myProfile().then((p) => setMeHandle(p?.handle ?? null));
      await load();
    });
  }, [router, load]);

  const isMe = !!prof && prof.id === meId;

  useEffect(() => {
    if (isMe) void myChecks().then((c) => setChecksTaken(c.byMe.length)).catch(() => undefined);
  }, [isMe]);

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      let avatar_url: string | undefined;
      if (avatarFile) avatar_url = await uploadImage(avatarFile, 'avatar');
      await updateProfile({ name: form.name.trim(), handle: form.handle.trim().toLowerCase(), headline: form.headline.trim(), bio: form.bio.trim(), ...(avatar_url ? { avatar_url } : {}) });
      toast('Saved. The record is updated.');
      setEditing(false);
      if (form.handle.trim().toLowerCase() !== prof?.handle) {
        router.replace(`/u/${form.handle.trim().toLowerCase()}`);
      } else {
        await load();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save.');
    } finally { setSaving(false); }
  }

  if (!prof) {
    return (
      <><AppNav /><Shell><div><div className="skel-line" /><div className="skel-line w60" /></div></Shell></>
    );
  }

  const tier = tierOf(prof.realness ?? 0);
  const pledges = posts.filter((p) => p.kind === 'pledge');
  /* "delivered" is about the receipts, not the ruling: proof landed before the
     clock ran out. True whether the pledge is still running or has concluded. */
  const deliveredStates: (PledgeStatus | null)[] = ['delivered', 'concluded'];
  const delivered = pledges.filter((p) => deliveredStates.includes(pledgeStatus(p))).length;
  const lapsed = pledges.filter((p) => pledgeStatus(p) === 'lapsed').length;
  const checksReceived = pledges.reduce((a, p) => a + p.checkCount, 0);
  /* Still on the hook means the clock is still running — a daily-proof pledge
     with day one delivered is very much still owed, so canAddProof is the test. */
  const hook = pledges.find((p) => canAddProof(p)) ?? null;
  const receipts = pledges.filter((p) => deliveredStates.includes(pledgeStatus(p)));
  const { weeks, net } = history(posts);
  const maxAbs = Math.max(1, ...weeks.map((w) => Math.abs(w)));
  const hookPct = hook && hook.deadline
    ? Math.round(Math.min(1, Math.max(0.02, (Date.now() - new Date(hook.created_at).getTime()) / (new Date(hook.deadline).getTime() - new Date(hook.created_at).getTime()))) * 100)
    : 0;

  return (
    <>
      <AppNav />
      <Shell>
        <div>
          <div className="profile-cover">
            {prof.cover_url && !prof.cover_url.includes('default-cover') && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={prof.cover_url} alt="" />
            )}
          </div>
          <div className="profile-headbox">
            <div className="profile-seal-row">
              <Seal realness={prof.realness ?? 0} size={92} src={avatarPreview || prof.avatar_url || null} name={prof.name} />
              {isMe && (
                <button className="btn btn-secondary btn-sm" onClick={() => setEditing((e) => !e)}>
                  <IconEdit /> {editing ? 'Close' : 'Edit'}
                </button>
              )}
            </div>
            <div className="profile-name-row">
              <span className="profile-name">{prof.name}</span>
              <span className="tier-pill" style={{ '--tier-c': tier.color } as React.CSSProperties}>{tier.name}</span>
              <span className="profile-score" style={{ '--tier-c': tier.color } as React.CSSProperties} title="Realness — verified follow-through, awarded by the circle">
                <b>{(prof.realness ?? 0) >= 0 ? prof.realness ?? 0 : prof.realness}</b> realness
              </span>
            </div>
            <div className="profile-meta">
              <b>{prof.headline || 'Founder'}</b> · seat {String(prof.seat_no).padStart(3, '0')}/500 · joined the pilot
            </div>
            {!editing && prof.bio && <p className="profile-bio">{prof.bio}</p>}

            {editing && (
              <div className="edit-grid">
                <div className="field"><label>profile picture</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <Seal realness={prof.realness ?? 0} size={48} src={avatarPreview || prof.avatar_url || null} name={prof.name} />
                    <input id="pf-avatar" type="file" accept="image/*" hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f || !f.type.startsWith('image/')) return;
                        setAvatarFile(f);
                        const r = new FileReader();
                        r.onload = () => setAvatarPreview(String(r.result));
                        r.readAsDataURL(f);
                      }} />
                    <button className="btn btn-secondary btn-sm" onClick={() => document.getElementById('pf-avatar')?.click()}>
                      {prof.avatar_url || avatarPreview ? 'Change photo' : 'Upload photo'}
                    </button>
                  </div>
                  <div className="sub">the ring around it is your standing. the photo is just your face.</div>
                </div>
                <div className="field"><label>name</label>
                  <input type="text" value={form.name} maxLength={60} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
                <div className="field"><label>handle</label>
                  <input type="text" value={form.handle} maxLength={30} onChange={(e) => setForm({ ...form, handle: e.target.value })} />
                  <div className="sub">lowercase letters, numbers, dashes.</div></div>
                <div className="field"><label>headline</label>
                  <input type="text" value={form.headline} maxLength={80} onChange={(e) => setForm({ ...form, headline: e.target.value })} /></div>
                <div className="field"><label>bio</label>
                  <textarea value={form.bio} maxLength={400} onChange={(e) => setForm({ ...form, bio: e.target.value })} /></div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button className="btn btn-primary btn-sm" disabled={saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save'}</button>
                  <button className="btn-ghost" onClick={() => setEditing(false)}>cancel</button>
                </div>
              </div>
            )}
          </div>

          {/* ---------- the track record ---------- */}
          <div className="track-grid">
            <div className="track-card">
              <div className="track-head">realness history</div>
              <div className="hist-bars" aria-label="realness movement, 14 weeks">
                {weeks.map((w, i) => (
                  <i key={i}
                    className={w > 0 ? 'up' : w < 0 ? 'down' : 'zero'}
                    style={{ height: `${w === 0 ? 6 : Math.max(14, Math.round((Math.abs(w) / maxAbs) * 100))}%` }} />
                ))}
              </div>
              <div className="hist-foot">
                <span>14 weeks</span>
                <b className={net < 0 ? 'neg' : 'pos'}>{net >= 0 ? `+${net}` : net} net</b>
              </div>
            </div>

            <div className="track-card">
              <div className="track-head">the ledger</div>
              <div className="ledger-row"><span className="ledger-num g">{delivered}</span><span className="ledger-label">pledges delivered on time</span></div>
              <div className="ledger-row"><span className="ledger-num r">{lapsed}</span><span className="ledger-label">lapsed — the clock won</span></div>
              {isMe && checksTaken !== null
                ? <div className="ledger-row"><span className="ledger-num b">{checksTaken}</span><span className="ledger-label">checks taken on other people</span></div>
                : <div className="ledger-row"><span className="ledger-num b">{checksReceived}</span><span className="ledger-label">checks received on pledges</span></div>}
            </div>

            <div className={`track-card${hook ? ' hook' : ''}`}>
              <div className="track-head">on the hook now</div>
              {hook ? (
                <>
                  <div className="hook-body">{hook.body.length > 90 ? hook.body.slice(0, 90) + '…' : hook.body}</div>
                  <div className="hook-line">
                    {hook.deadline ? timeLeft(hook.deadline) : ''} · {hook.checkCount} checking
                  </div>
                  <div className="hook-bar"><i style={{ width: `${hookPct}%` }} /></div>
                </>
              ) : (
                <p className="hook-none">Nothing on the clock. {isMe ? 'Suspicious. Pledge something.' : 'The record rests.'}</p>
              )}
            </div>
          </div>

          {/* ---------- their record, X-style ---------- */}
          <Tabs.Root defaultValue="all" className="profile-tabs">
            <Tabs.List className="page-tabs" aria-label="Their record">
              <Tabs.Trigger value="all" className="page-tab">
                Posts {posts.length > 0 && <span className="tab-n">{posts.length}</span>}
              </Tabs.Trigger>
              <Tabs.Trigger value="pledges" className="page-tab">
                Pledges {pledges.length > 0 && <span className="tab-n">{pledges.length}</span>}
              </Tabs.Trigger>
              <Tabs.Trigger value="receipts" className="page-tab">
                Receipts {receipts.length > 0 && <span className="tab-n">{receipts.length}</span>}
              </Tabs.Trigger>
            </Tabs.List>

            <Tabs.Content value="all">
              <div className="feed-surface">
                {posts.map((p) => <PostCard key={p.id} post={p} canInteract={!!meId} meId={meId} meHandle={meHandle} onChanged={() => void load()} />)}
                {posts.length === 0 && (
                  <p className="sec-empty">{isMe ? 'Nothing on the record yet. Say the true thing first.' : 'Nothing on the record yet.'}</p>
                )}
              </div>
            </Tabs.Content>

            <Tabs.Content value="pledges">
              <div className="feed-surface">
                {pledges.map((p) => <PostCard key={p.id} post={p} canInteract={!!meId} meId={meId} meHandle={meHandle} onChanged={() => void load()} />)}
                {pledges.length === 0 && (
                  <p className="sec-empty">
                    {isMe ? 'No pledges yet. Nothing is at stake, which is its own kind of answer.' : 'They have not put a clock on anything yet.'}
                  </p>
                )}
              </div>
            </Tabs.Content>

            <Tabs.Content value="receipts">
              <div className="feed-surface">
                {receipts.map((p) => <PostCard key={p.id} post={p} canInteract={!!meId} meId={meId} meHandle={meHandle} onChanged={() => void load()} />)}
                {receipts.length === 0 && (
                  <p className="sec-empty">
                    {isMe ? 'No delivered proof yet. This is the tab worth filling.' : 'Nothing delivered yet.'}
                  </p>
                )}
              </div>
            </Tabs.Content>
          </Tabs.Root>

          {isMe && prof && <LeaveCircle me={prof} />}
        </div>
      </Shell>
    </>
  );
}
