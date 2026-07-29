'use client';
/* The accountability surface of a pledge:
   status strip (with the elapsed bar) → receipts (the trophy) or the
   lapse block → verdicts. One vote per member per proof; the record
   is the record — no un-voting. */
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { realnessCheck, setVerdict, submitProof } from '@/lib/data';
import { Lightbox } from './primitives';
import { LAPSE_PENALTY, Post, pledgeStatus, timeAgo, timeLeft } from '@/lib/types';
import { IconEye, IconImage, IconRealness, IconX } from './Icon';

/* elapsed fraction of the pledge clock, 0..1 */
function elapsedPct(p: Post): number {
  if (!p.deadline) return 0;
  const start = new Date(p.created_at).getTime();
  const end = new Date(p.deadline).getTime();
  if (end <= start) return 1;
  return Math.max(0.02, Math.min(1, (Date.now() - start) / (end - start)));
}

/* "delivered 3 days early" */
function deliveredEarly(p: Post): string {
  if (!p.proof_at || !p.deadline) return 'proof delivered';
  const ms = new Date(p.deadline).getTime() - new Date(p.proof_at).getTime();
  if (ms <= 0) return 'delivered on the clock';
  const h = Math.floor(ms / 3.6e6);
  if (h < 1) return 'delivered under the wire';
  if (h < 24) return `delivered ${h}h early`;
  const d = Math.floor(h / 24);
  return `delivered ${d} day${d === 1 ? '' : 's'} early`;
}

export default function PledgeBlock({ post, meId, onChanged, onScoreEvent }: {
  post: Post; meId: string | null; onChanged: () => void;
  onScoreEvent?: (delta: number) => void;
}) {
  const status = pledgeStatus(post);
  const isAuthor = !!meId && meId === post.author.id;
  const [checked, setChecked] = useState(post.iChecked);
  const [checkCount, setCheckCount] = useState(post.checkCount);
  const [verdict, setVerdictState] = useState<1 | -1 | 0>(post.myVerdict);
  const [justStamped, setJustStamped] = useState(false);
  const [up, setUp] = useState(post.verdictUp);
  const [down, setDown] = useState(post.verdictDown);
  const [proofOpen, setProofOpen] = useState(false);
  const [proofBody, setProofBody] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const hoursLeft = post.deadline ? (new Date(post.deadline).getTime() - Date.now()) / 3.6e6 : 99;

  async function onCheck() {
    if (checked || isAuthor || !meId) return;
    setChecked(true); setCheckCount((n) => n + 1);
    toast(`Checking ${post.author.name}. The circle is watching the clock with you.`);
    try { await realnessCheck(post.id); } catch (e) {
      setChecked(false); setCheckCount((n) => n - 1);
      toast.error(e instanceof Error ? e.message : 'Check did not land.');
    }
  }

  async function onVerdict(v: 1 | -1) {
    if (isAuthor || !meId || !post.proof_at) return;
    if (verdict !== 0) return; /* the record is the record */
    setVerdictState(v);
    if (v === 1) { setUp((n) => n + 1); setJustStamped(true); }
    else setDown((n) => n + 1);
    onScoreEvent?.(v);
    toast(v === 1
      ? `Verdict cast: Real. +1 realness to ${post.author.name}.`
      : 'Verdict cast: Not it. −1. Say why in the thread.');
    try { await setVerdict(post.id, v, 0); } catch (e) {
      setVerdictState(0);
      if (v === 1) setUp((n) => n - 1); else setDown((n) => n - 1);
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

  const net = up - down;

  return (
    <>
      {/* ---------- status strip ---------- */}
      <div className={`pledge-strip s-${status}${status === 'open' && hoursLeft < 6 ? ' urgent' : ''}`}>
        <span className="ps-dot" />
        <span className="ps-kind">pledge</span>
        {status === 'open' && post.deadline && <span className="ps-time">{timeLeft(post.deadline)}</span>}
        {status === 'delivered' && <span className="ps-time">proof delivered {post.proof_at ? timeAgo(post.proof_at) : ''} ago</span>}
        {status === 'lapsed' && <span className="ps-time">clock ran out · −{LAPSE_PENALTY} realness</span>}
        <span className="ps-checks">
          {checkCount > 0 ? (status === 'lapsed' ? `${checkCount} watched` : `${checkCount} checking`) : ''}
        </span>
        <span className="ps-bar"><i style={{ width: `${Math.round(elapsedPct(post) * 100)}%` }} /></span>
      </div>

      {/* ---------- the lapse block ---------- */}
      {status === 'lapsed' && (
        <div className="lapse-block">
          <span className="lapse-num">−{LAPSE_PENALTY}</span>
          <span className="lapse-copy">
            <b>the clock ran out with nothing in the box</b>
            <i>no verdict needed. the record wrote itself.</i>
          </span>
        </div>
      )}

      {/* ---------- the receipts (the trophy) ---------- */}
      {status === 'delivered' && (
        <div className="proof">
          {/* the stamp is the circle's ruling, not just your vote */}
          {up + down > 0 && (
            <span className={`proof-stamp${up >= down ? '' : ' neg'}`}
              style={justStamped ? undefined : { animation: 'none' }}>
              judged {up >= down ? 'real' : 'not it'}
            </span>
          )}
          <div className="proof-top">
            <span className="proof-label"><IconRealness size={14} /> the receipts</span>
            <span className="proof-when">{deliveredEarly(post)}</span>
          </div>
          {post.proof_body && <p className="proof-body">{post.proof_body}</p>}
          {post.proof_image_url && (
            <Lightbox src={post.proof_image_url} alt="Proof of delivery, full size">
              <button className="proof-image" aria-label="View proof full size">
                <span className="proof-file"><IconImage size={14} /> receipts · raw footage only</span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={post.proof_image_url} alt="Proof of delivery" loading="lazy" />
              </button>
            </Lightbox>
          )}
          <div className="proof-divider" />
          <div className="proof-verdicts">
            {!isAuthor && meId ? (
              <>
                <span className="pv-label">your verdict</span>
                <button className={`pv-chip v-real${verdict === 1 ? ' on' : ''}`} disabled={verdict !== 0}
                  onClick={() => void onVerdict(1)} aria-pressed={verdict === 1}>
                  <IconRealness /> Real {up > 0 ? up : ''}
                </button>
                <button className={`pv-chip v-notit${verdict === -1 ? ' on' : ''}`} disabled={verdict !== 0}
                  onClick={() => void onVerdict(-1)} aria-pressed={verdict === -1}>
                  <IconX size={12} /> Not it {down > 0 ? down : ''}
                </button>
              </>
            ) : (
              <span className="pv-label">the circle&rsquo;s verdict · +{up} real · −{down} not it</span>
            )}
            <span className={`proof-net${net < 0 ? ' neg' : ''}`}>net {net >= 0 ? `+${net}` : net}</span>
          </div>
        </div>
      )}

      {/* ---------- author: deliver proof while open ---------- */}
      {status === 'open' && isAuthor && (
        <div className="proof proof-form">
          {!proofOpen ? (
            <button className="btn btn-green btn-sm" onClick={() => setProofOpen(true)}>
              <IconImage size={15} /> Post the proof
            </button>
          ) : (
            <>
              <div className="proof-top">
                <span className="proof-label" style={{ color: 'var(--fg-muted)' }}><IconRealness size={14} /> show the circle</span>
              </div>
              <textarea value={proofBody} onChange={(e) => setProofBody(e.target.value)} placeholder="What got done. Receipts welcome." maxLength={2000} aria-label="Proof text" />
              {proofPreview && (
                <div className="proof-image" style={{ cursor: 'default', marginBottom: 10 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={proofPreview} alt="proof attachment" />
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pickProofImage(e.target.files?.[0])} />
                <button className="icon-btn" aria-label="Attach proof image" onClick={() => fileRef.current?.click()}><IconImage /></button>
                <button className="btn btn-primary btn-sm" style={{ marginLeft: 'auto' }} disabled={busy || (!proofBody.trim() && !proofFile)} onClick={() => void sendProof()}>
                  {busy ? 'Delivering…' : 'Deliver proof'}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* ---------- member: the realness check ---------- */}
      {(status === 'open' || status === 'delivered') && !isAuthor && meId && (
        <button className={`check-btn${checked ? ' on' : ''}`} onClick={() => void onCheck()} disabled={checked} aria-pressed={checked}>
          <IconEye size={15} />
          {checked ? 'you are checking — the clock is yours too' : 'Realness check — show us'}
        </button>
      )}
    </>
  );
}
