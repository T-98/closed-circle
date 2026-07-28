'use client';
/* The accountability surface of a pledge card:
   status strip → realness checks → proof → verdicts. */
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { realnessCheck, setVerdict, submitProof } from '@/lib/data';
import { Lightbox } from './primitives';
import { LAPSE_PENALTY, Post, pledgeStatus, timeAgo, timeLeft } from '@/lib/types';
import { IconImage, IconRealness, IconX } from './Icon';

export default function PledgeBlock({ post, meId, onChanged }: { post: Post; meId: string | null; onChanged: () => void }) {
  const status = pledgeStatus(post);
  const isAuthor = !!meId && meId === post.author.id;
  const [checked, setChecked] = useState(post.iChecked);
  const [checkCount, setCheckCount] = useState(post.checkCount);
  const [verdict, setVerdictState] = useState<1 | -1 | 0>(post.myVerdict);
  const [up, setUp] = useState(post.verdictUp);
  const [down, setDown] = useState(post.verdictDown);
  const [proofOpen, setProofOpen] = useState(false);
  const [proofBody, setProofBody] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function onCheck() {
    if (checked || isAuthor || !meId) return;
    setChecked(true); setCheckCount((n) => n + 1);
    toast(`You're checking ${post.author.name}. They'll see it.`);
    try { await realnessCheck(post.id); } catch (e) {
      setChecked(false); setCheckCount((n) => n - 1);
      toast.error(e instanceof Error ? e.message : 'Check did not land.');
    }
  }

  async function onVerdict(v: 1 | -1) {
    if (isAuthor || !meId || !post.proof_at) return;
    const prev = verdict;
    const next = prev === v ? 0 : v;
    setVerdictState(next);
    setUp((n) => n + (v === 1 ? (next === 1 ? 1 : -1) : prev === 1 ? -1 : 0));
    setDown((n) => n + (v === -1 ? (next === -1 ? 1 : -1) : prev === -1 ? -1 : 0));
    if (next !== 0) toast(next === 1 ? `+1 realness to ${post.author.name}.` : `−1. Receipts weren't it.`);
    try { await setVerdict(post.id, v, prev); } catch (e) {
      setVerdictState(prev);
      setUp(post.verdictUp); setDown(post.verdictDown);
      toast.error(e instanceof Error ? e.message : 'Verdict did not land.');
    }
  }

  function pickProofImage(f: File | undefined) {
    if (!f || !f.type.startsWith('image/')) return;
    setProofFile(f);
    const r = new FileReader();
    r.onload = () => setProofPreview(String(r.result));
    r.readAsDataURL(f);
  }

  async function sendProof() {
    if (busy || (!proofBody.trim() && !proofFile)) return;
    setBusy(true);
    try {
      await submitProof(post.id, proofBody.trim(), proofFile);
      toast('Receipts delivered. The circle will judge.');
      setProofOpen(false);
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not deliver proof. Try again.');
    } finally { setBusy(false); }
  }

  return (
    <>
      {/* status strip */}
      <div className={`pledge-strip s-${status}`}>
        <IconRealness />
        <span className="ps-kind">pledge</span>
        {status === 'open' && post.deadline && (
          <><span className="ps-dot">·</span><span className="ps-time">{timeLeft(post.deadline)}</span></>
        )}
        {status === 'delivered' && (
          <><span className="ps-dot">·</span><span className="ps-time">proof delivered {post.proof_at ? timeAgo(post.proof_at) : ''} ago</span></>
        )}
        {status === 'lapsed' && (
          <><span className="ps-dot">·</span><span className="ps-time">lapsed · no proof before expiry · −{LAPSE_PENALTY} realness</span></>
        )}
        <span className="ps-checks" title="Members holding this pledge to account">
          {checkCount > 0 ? `${checkCount} checking` : ''}
        </span>
      </div>

      {/* proof, once delivered */}
      {status === 'delivered' && (
        <div className="proof">
          <div className="proof-label">the receipts</div>
          {post.proof_body && <p className="proof-body">{post.proof_body}</p>}
          {post.proof_image_url && (
            <Lightbox src={post.proof_image_url} alt="Proof of delivery, full size">
              <button className="proof-image" aria-label="View proof full size">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={post.proof_image_url} alt="Proof of delivery" loading="lazy" />
              </button>
            </Lightbox>
          )}
          <div className="proof-verdicts">
            {!isAuthor && meId ? (
              <>
                <button className={`react-chip k-ship${verdict === 1 ? ' on' : ''}`} onClick={() => void onVerdict(1)} aria-pressed={verdict === 1}>
                  <IconRealness /> Real {up > 0 ? up : ''}
                </button>
                <button className={`react-chip k-felt${verdict === -1 ? ' on' : ''}`} onClick={() => void onVerdict(-1)} aria-pressed={verdict === -1}>
                  <IconX size={12} /> Not it {down > 0 ? down : ''}
                </button>
                <span className="proof-net">{up - down >= 0 ? '+' : ''}{up - down} realness</span>
              </>
            ) : (
              <span className="proof-net">verified by the circle: {up > 0 ? `+${up}` : up} real · {down} not it</span>
            )}
          </div>
        </div>
      )}

      {/* author: deliver proof while open */}
      {status === 'open' && isAuthor && (
        <div className="proof proof-form">
          {!proofOpen ? (
            <button className="btn btn-secondary" style={{ fontSize: 13 }} onClick={() => setProofOpen(true)}>
              <IconImage /> Post the proof
            </button>
          ) : (
            <>
              <div className="proof-label">show the circle</div>
              <textarea value={proofBody} onChange={(e) => setProofBody(e.target.value)} placeholder="What got done. Receipts welcome." maxLength={2000} aria-label="Proof text" />
              {proofPreview && (
                <div className="proof-image">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={proofPreview} alt="proof attachment" />
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pickProofImage(e.target.files?.[0])} />
                <button className="icon-btn" aria-label="Attach proof image" onClick={() => fileRef.current?.click()}><IconImage /></button>
                <button className="btn btn-primary" style={{ marginLeft: 'auto', fontSize: 13 }} disabled={busy || (!proofBody.trim() && !proofFile)} onClick={() => void sendProof()}>
                  {busy ? 'Delivering…' : 'Deliver proof'}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* member: realness check — while the clock runs AND after receipts land.
          Checking a delivered pledge says: I'm holding this proof to account. */}
      {(status === 'open' || status === 'delivered') && !isAuthor && meId && (
        <div className="proof proof-form">
          <button className={`react-chip${checked ? ' on' : ''}`} onClick={() => void onCheck()} disabled={checked} aria-pressed={checked}>
            <IconRealness /> {checked ? 'You’re checking this one' : 'Realness check — show us'}
          </button>
        </div>
      )}
    </>
  );
}
