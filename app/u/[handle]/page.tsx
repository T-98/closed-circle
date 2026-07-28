'use client';
import { use, useEffect, useRef, useState } from 'react';
import AppNav from '@/components/AppNav';
import Shell from '@/components/Shell';
import PostCard from '@/components/PostCard';
import { IconEdit, IconImage } from '@/components/Icon';
import { myProfile, postsByAuthor, profileByHandle, updateProfile, uploadImage } from '@/lib/data';
import { Post, Profile, realnessLabel } from '@/lib/types';
import { IconRealness } from '@/components/Icon';

export default function ProfilePage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = use(params);
  const [prof, setProf] = useState<Profile | null>(null);
  const [me, setMe] = useState<Profile | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [editing, setEditing] = useState(false);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    void profileByHandle(handle).then((p) => { setProf(p); if (!p) setMissing(true); });
    void myProfile().then(setMe);
    void postsByAuthor(handle).then(setPosts);
  }, [handle]);

  const isMe = !!me && !!prof && me.id === prof.id;

  return (
    <>
      <AppNav />
      {missing && (
        <main className="app-main">
          <div className="empty"><h3>No such seat.</h3><p>This handle isn&rsquo;t in the circle.</p></div>
        </main>
      )}
      {prof && (
        <>
          <div className="profile-cover">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={prof.cover_url || '/assets/default-cover.svg'} alt="" />
          </div>
          <div className="profile-head">
            <div className="profile-avatar">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={prof.avatar_url || '/assets/avatar-a1.svg'} alt={prof.name} />
            </div>
            <div className="profile-name-row">
              <div>
                <div className="profile-name">{prof.name}</div>
                <div className="profile-headline">{prof.headline}</div>
              </div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <span className={`profile-seat realness${(prof.realness ?? 0) < 0 ? ' neg' : ''}`} title="Realness: verified follow-through, awarded by the circle">
                  <IconRealness /> <b>{prof.realness ?? 0}</b> realness{realnessLabel(prof.realness ?? 0) ? <em> · {realnessLabel(prof.realness ?? 0)}</em> : null}
                </span>
                <span className="profile-seat">seat <b>{String(prof.seat_no).padStart(3, '0')}</b>/500</span>
                {isMe && (
                  <button className="btn btn-secondary" style={{ padding: '7px 16px', fontSize: 13 }} onClick={() => setEditing((e) => !e)}>
                    <IconEdit /> {editing ? 'Close' : 'Edit'}
                  </button>
                )}
              </div>
            </div>
            {!editing && <p className="profile-bio">{prof.bio}</p>}
            {editing && isMe && (
              <EditForm prof={prof} onSaved={(p) => { setProf(p); setMe(p); setEditing(false); }} />
            )}
            <div className="profile-posts-label">Posts · {posts.length}</div>
          </div>
          <main className="app-main" style={{ paddingTop: 0 }}>
            <div className="feed-surface">
            {posts.map((p) => <PostCard key={p.id} post={p} canInteract={!!me} meId={me?.id ?? null} onChanged={() => void postsByAuthor(handle).then(setPosts)} />)}
            {posts.length === 0 && (
              <div className="empty">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/assets/empty-feed.svg" alt="" />
                <h3>Nothing posted yet.</h3>
                <p>{isMe ? 'Your seat, your story. Start with today.' : 'They&rsquo;re listening for now.'}</p>
              </div>
            )}
            </div>
          </main>
        </>
      )}
    </>
  );
}

function EditForm({ prof, onSaved }: { prof: Profile; onSaved: (p: Profile) => void }) {
  const [name, setName] = useState(prof.name);
  const [headline, setHeadline] = useState(prof.headline);
  const [bio, setBio] = useState(prof.bio);
  const [avatarUrl, setAvatarUrl] = useState(prof.avatar_url);
  const [coverUrl, setCoverUrl] = useState(prof.cover_url);
  const [busy, setBusy] = useState(false);
  const avatarRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);

  async function onFile(f: File | undefined, kind: 'avatar' | 'cover') {
    if (!f || !f.type.startsWith('image/')) return;
    const url = await uploadImage(f, kind);
    if (kind === 'avatar') setAvatarUrl(url); else setCoverUrl(url);
  }

  async function save() {
    setBusy(true);
    try {
      const p = await updateProfile({
        name: name.trim() || prof.name,
        headline: headline.trim(),
        bio: bio.trim(),
        avatar_url: avatarUrl,
        cover_url: coverUrl,
      });
      if (p) onSaved(p);
    } finally { setBusy(false); }
  }

  return (
    <div className="edit-grid" style={{ maxWidth: 560 }}>
      <div className="field">
        <label htmlFor="pf-name">Name</label>
        <input id="pf-name" type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
      </div>
      <div className="field">
        <label htmlFor="pf-headline">Headline</label>
        <input id="pf-headline" type="text" value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={80} placeholder="Founder · what you're building" />
      </div>
      <div className="field">
        <label htmlFor="pf-bio">Description</label>
        <textarea id="pf-bio" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={400} placeholder="The honest version." />
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <input ref={avatarRef} type="file" accept="image/*" hidden onChange={(e) => void onFile(e.target.files?.[0], 'avatar')} />
        <input ref={coverRef} type="file" accept="image/*" hidden onChange={(e) => void onFile(e.target.files?.[0], 'cover')} />
        <button className="btn btn-secondary" style={{ fontSize: 13 }} onClick={() => avatarRef.current?.click()}><IconImage /> Change photo</button>
        <button className="btn btn-secondary" style={{ fontSize: 13 }} onClick={() => coverRef.current?.click()}><IconImage /> Change cover</button>
        <button className="btn btn-primary" style={{ marginLeft: 'auto' }} disabled={busy} onClick={() => void save()}>
          {busy ? 'Saving…' : 'Save profile'}
        </button>
      </div>
    </div>
  );
}
