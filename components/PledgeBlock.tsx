'use client';
/* The accountability surface of a pledge:
   status strip (with the elapsed bar) → the proof log (the trophy) or the
   lapse block → verdicts.

   The deadline is the only thing that concludes a pledge. While the clock
   runs, proof is a running log and verdicts are a running tally: recorded,
   shown, and worth exactly zero realness. Realness moves once, at the
   deadline, in settle_pledges(). Nothing in this file moves a score. */
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { addProofEntry, realnessCheck, setVerdict } from '@/lib/data';
import { Lightbox } from './primitives';
import {
  LAPSE_PENALTY, Post, canAddProof, pledgeStatus, proofDayCount, timeAgo, timeLeft, verdictsOpen,
} from '@/lib/types';
import { IconEye, IconImage, IconRealness, IconX } from './Icon';
import ProofLog from './ProofLog';

/* elapsed fraction of the pledge clock, 0..1 */
function elapsedPct(p: Post): number {
  if (!p.deadline) return 0;
  const start = new Date(p.created_at).getTime();
  const end = new Date(p.deadline).getTime();
  if (end <= start) return 1;
  return Math.max(0.02, Math.min(1, (Date.now() - start) / (end - start)));
}

/* "delivered 3 days early" — about the FIRST receipt, which is the one that
   took the pledge out of danger. Later entries are the daily log. */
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

/** A picked image plus its data-URL preview, so a shot can be dropped again. */
type Shot = { file: File; preview: string };

export default function PledgeBlock({ post, meId, onChanged }: {
  post: Post; meId: string | null; onChanged: () => void;
  /* Still accepted, deliberately never called. The ±N float and the seal pulse
     announce realness changing hands; the only thing that moves a pledge's
     realness is settle_pledges() at the deadline, and this component never
     witnesses that moment. A provisional verdict firing it was the lie. */
  onScoreEvent?: (delta: number) => void;
}) {
  const status = pledgeStatus(post);
  const isAuthor = !!meId && meId === post.author.id;
  const [checked, setChecked] = useState(post.iChecked);
  const [checkCount, setCheckCount] = useState(post.checkCount);
  const [verdict, setVerdictState] = useState<1 | -1 | 0>(post.myVerdict);
  const [up, setUp] = useState(post.verdictUp);
  const [down, setDown] = useState(post.verdictDown);
  const [proofOpen, setProofOpen] = useState(false);
  const [proofBody, setProofBody] = useState('');
  const [shots, setShots] = useState<Shot[]>([]);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const hoursLeft = post.deadline ? (new Date(post.deadline).getTime() - Date.now()) / 3.6e6 : 99;
  /* proof is in but the clock has not stopped: everything here is provisional */
  const provisional = status === 'delivered';
  const proofs = post.proofs ?? [];
  const dayCount = proofDayCount(proofs);
  /* past tense once the pledge is over, either way */
  const over = status === 'concluded' || status === 'lapsed';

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
    /* A verdict used to be irreversible because it moved the score the instant
       it landed. It no longer moves anything until the deadline, so it stays
       changeable for exactly as long as the pledge is unsettled — and locks
       the moment it concludes. */
    if (!verdictsOpen(post)) return;
    const prev = verdict;
    const next = prev === v ? 0 : v; /* the same chip again withdraws it */
    setVerdictState(next);
    setUp((n) => n + (next === 1 ? 1 : 0) - (prev === 1 ? 1 : 0));
    setDown((n) => n + (next === -1 ? 1 : 0) - (prev === -1 ? 1 : 0));
    /* No onScoreEvent here — see the prop's comment. Nothing moved. */
    toast(next === 0
      ? 'Verdict withdrawn. Nothing counted.'
      : next === 1
        ? `Counted: Real. It lands on ${post.author.name}’s realness when the clock stops.`
        : 'Counted: Not it. Nothing moves until the clock stops — say why in the thread.');
    try {
      await setVerdict(post.id, v, prev);
    } catch (e) {
      setVerdictState(prev);
      setUp((n) => n + (prev === 1 ? 1 : 0) - (next === 1 ? 1 : 0));
      setDown((n) => n + (prev === -1 ? 1 : 0) - (next === -1 ? 1 : 0));
      toast.error(e instanceof Error ? e.message : 'Verdict did not land.');
    }
  }

  function pickProofImages(picked: FileList | null) {
    [...(picked || [])]
      .filter((f) => f.type.startsWith('image/'))
      .forEach((f) => {
        const r = new FileReader();
        r.onload = () => setShots((s) => [...s, { file: f, preview: String(r.result) }]);
        r.readAsDataURL(f);
      });
    /* let the same file be picked twice in a row — the input keeps its value
       otherwise and the change event never fires again */
    if (fileRef.current) fileRef.current.value = '';
  }

  async function sendProof() {
    if (busy || (!proofBody.trim() && shots.length === 0)) return;
    setBusy(true);
    try {
      /* one entry per image, all stamped with the same server-computed day */
      await addProofEntry(post.id, proofBody.trim(), shots.map((s) => s.file));
      toast(proofs.length > 0
        ? 'Today is on the log. Keep showing up.'
        : 'Receipts in. The clock keeps running — the circle rules at the deadline.');
      setProofOpen(false);
      setProofBody('');
      setShots([]);
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not deliver proof. Try again.');
    } finally { setBusy(false); }
  }

  const net = up - down;
  /* What settlement actually moved. Trust the server once it has settled;
     until settle_pledges() next runs the client can be a few minutes ahead of
     it, so fall back to the tally it is about to apply. */
  const settledDelta = post.settled_at ? post.settled_delta : net;
  /* the ruling animates in only while the settlement is fresh — a stamp on a
     pledge that closed last week is history, not an event */
  const freshlySettled = !!post.settled_at && Date.now() - new Date(post.settled_at).getTime() < 60_000;
  /* the legacy inline proof is back-filled into the log, so rendering
     post.proof_body next to a populated log would print it twice */
  const showLegacyBody = !!post.proof_body && proofs.length === 0;

  return (
    <>
      {/* ---------- status strip ---------- */}
      <div className={`pledge-strip s-${status}${status === 'open' && hoursLeft < 6 ? ' urgent' : ''}`}
        /* a not-it ruling retunes the whole strip through the one custom
           property the stylesheet exposes for exactly that */
        style={status === 'concluded' && settledDelta < 0
          ? ({ '--state': 'var(--red)' } as React.CSSProperties)
          : undefined}>
        <span className="ps-dot" />
        <span className="ps-kind">pledge</span>
        {status === 'open' && post.deadline && <span className="ps-time">{timeLeft(post.deadline)}</span>}
        {/* proof in, clock still running: the deadline is the only number that
            matters now, so it goes on the strip beside the receipt */}
        {provisional && (
          <span className="ps-time">
            {dayCount > 1 ? `${dayCount} days logged` : `proof in ${post.proof_at ? timeAgo(post.proof_at) : ''} ago`}
            {post.deadline ? ` · ${timeLeft(post.deadline)}` : ''}
          </span>
        )}
        {status === 'concluded' && (
          <span className="ps-time">
            <b>clock stopped</b>
            {dayCount > 0 ? ` · ${dayCount} day${dayCount === 1 ? '' : 's'} logged` : ''} · settled for good
          </span>
        )}
        {status === 'lapsed' && <span className="ps-time">clock ran out · −{LAPSE_PENALTY} realness</span>}
        <span className="ps-checks">
          {checkCount > 0 ? (over ? `${checkCount} watched` : `${checkCount} checking`) : ''}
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
      {(provisional || status === 'concluded') && (
        <div className="proof">
          {/* The stamp is the circle's ruling, and a ruling only exists after the
              clock stops. While the pledge runs there is nothing to stamp — and
              a settlement that moved nothing ruled nothing, so it gets no stamp
              either. It reads off the same number the ledger line does. */}
          {status === 'concluded' && settledDelta !== 0 && (
            <span className={`proof-stamp${settledDelta > 0 ? '' : ' neg'}`}
              style={freshlySettled ? undefined : { animation: 'none' }}>
              judged {settledDelta > 0 ? 'real' : 'not it'}
            </span>
          )}
          <div className="proof-top">
            <span className="proof-label"><IconRealness size={14} /> the receipts</span>
            {/* "delivered 3 days early" is a finishing line, and it must not appear
                while the pledge is still running. On a daily-proof pledge it is
                actively false: showing up on day one of five is not delivery
                ahead of schedule, it is one receipt out of five. */}
            <span className="proof-when">
              {provisional ? 'the log so far · still on the clock' : deliveredEarly(post)}
            </span>
          </div>

          {/* ---------- provisional: say so, loudly ---------- */}
          {provisional && (
            <>
              <div className="proof-provisional">
                <b>the clock is still running · nothing here is final</b>
                <p>verdicts are being counted, not applied. the circle rules when the clock stops.</p>
              </div>
              {/* a tally, not a ruling. the countdown rides the same row so the
                  numbers are never read without the clock beside them. */}
              <div className="proof-tally">
                <span className="up"><b>{up}</b> real</span>
                <span className="down"><b>{down}</b> not it</span>
                <span>counted, not applied</span>
                <span className="proof-settles">
                  {/* timeLeft() already ends in "left", so strip it rather than
                      render "settles 3d 7h left" — same trick DeadlinePicker uses. */}
                  settles {post.deadline
                    ? <>in <b>{timeLeft(post.deadline).replace(' left', '')}</b></>
                    : <b>when the clock stops</b>}
                </span>
              </div>
            </>
          )}

          {/* the day-tagged log replaces the single receipt: a pledge about
              doing the thing every day is proven by the whole run, not one shot */}
          <ProofLog proofs={proofs} pledgeCreatedAt={post.created_at} concluded={status === 'concluded'} />

          {/* only for a pre-log pledge the data layer could not back-fill */}
          {showLegacyBody && <p className="proof-body">{post.proof_body}</p>}
          {showLegacyBody && post.proof_image_url && (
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
            {!isAuthor && meId && verdictsOpen(post) ? (
              <>
                <span className="pv-label">your verdict</span>
                <button className={`pv-chip v-real${verdict === 1 ? ' on' : ''}`}
                  onClick={() => void onVerdict(1)} aria-pressed={verdict === 1}>
                  <IconRealness /> Real {up > 0 ? up : ''}
                </button>
                <button className={`pv-chip v-notit${verdict === -1 ? ' on' : ''}`}
                  onClick={() => void onVerdict(-1)} aria-pressed={verdict === -1}>
                  <IconX size={12} /> Not it {down > 0 ? down : ''}
                </button>
              </>
            ) : (
              <span className="pv-label">
                {provisional
                  ? 'verdicts are counted now · applied when the clock stops'
                  : `the circle’s verdict · +${up} real · −${down} not it`}
              </span>
            )}
            {/* "net" is a score, so it only appears once a score exists */}
            {status === 'concluded' && (
              <span className={`proof-net${net < 0 ? ' neg' : ''}`}>net {net >= 0 ? `+${net}` : net}</span>
            )}
          </div>
        </div>
      )}

      {/* ---------- what the settlement actually moved ----------
          Sibling of the receipts, like the lapse block: this is the ledger
          line, the one and only place a pledge's realness changed. */}
      {status === 'concluded' && (
        <div className={`settled-block${settledDelta < 0 ? ' neg' : ''}`}>
          <span>{settledDelta > 0 ? `+${settledDelta}` : settledDelta}</span>
          <span>
            {settledDelta > 0 && <b>the clock stopped and the circle said real</b>}
            {settledDelta < 0 && <b>the clock stopped and the circle said not it</b>}
            {settledDelta === 0 && <b>the clock stopped and the circle stayed quiet</b>}
            {/* Don't claim the score moved until the sweep says it did. Every
                read path settles first, so this is a narrow window — a tab left
                open across the deadline, or a settle call that was refused —
                but "counted once" is a statement about the ledger, and the
                ledger has not been written yet. */}
            <i>{settledDelta === 0
              ? 'nobody ruled either way. showing up was the whole record.'
              : post.settled_at
                ? 'counted once, at the deadline. that is the only time it counts.'
                : 'the clock stopped. the ledger catches up on the next sweep.'}</i>
          </span>
        </div>
      )}

      {/* ---------- author: the daily proof log ----------
          Open every day the pledge is alive, not just once: canAddProof() is
          true while the pledge is `open` or `delivered`. */}
      {canAddProof(post) && isAuthor && (
        <div className="proof proof-form">
          {!proofOpen ? (
            <button className="btn btn-green btn-sm" onClick={() => setProofOpen(true)}>
              <IconImage size={15} /> {proofs.length > 0 ? 'Add today’s proof' : 'Post the proof'}
            </button>
          ) : (
            <>
              <div className="proof-top">
                <span className="proof-label" style={{ color: 'var(--fg-muted)' }}>
                  <IconRealness size={14} /> {proofs.length > 0 ? 'show the circle again' : 'show the circle'}
                </span>
              </div>
              <textarea value={proofBody} onChange={(e) => setProofBody(e.target.value)}
                placeholder={proofs.length > 0 ? 'What today looked like. Receipts welcome.' : 'What got done. Receipts welcome.'}
                maxLength={2000} aria-label="Proof text" />
              {shots.length > 0 && (
                <div className="proof-day-imgs" style={{ marginBottom: 10 }}>
                  {shots.map((s, i) => (
                    <div key={`${s.file.name}-${i}`} className="proof-shot" style={{ position: 'relative' }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={s.preview} alt={`proof attachment ${i + 1}`} />
                      <button className="icon-btn" aria-label={`Remove attachment ${i + 1}`}
                        style={{ position: 'absolute', top: 4, right: 4 }}
                        onClick={() => setShots((all) => all.filter((_, j) => j !== i))}>
                        <IconX size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input ref={fileRef} type="file" accept="image/*" multiple hidden
                  onChange={(e) => pickProofImages(e.target.files)} />
                <button className="icon-btn" aria-label="Attach proof images" onClick={() => fileRef.current?.click()}>
                  <IconImage />
                </button>
                <span className="char-count">{shots.length > 0 ? `${shots.length} shot${shots.length === 1 ? '' : 's'}` : 'raw footage only'}</span>
                <button className="btn btn-primary btn-sm" style={{ marginLeft: 'auto' }}
                  disabled={busy || (!proofBody.trim() && shots.length === 0)} onClick={() => void sendProof()}>
                  {busy ? 'Logging…' : proofs.length > 0 ? 'Log today' : 'Deliver proof'}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* ---------- member: the realness check ----------
          Only while something can still be demanded. Once it concludes there
          is nothing left to ask for. */}
      {(status === 'open' || provisional) && !isAuthor && meId && (
        <button className={`check-btn${checked ? ' on' : ''}`} onClick={() => void onCheck()} disabled={checked} aria-pressed={checked}>
          <IconEye size={15} />
          {checked ? 'you are checking — the clock is yours too' : 'Realness check — show us'}
        </button>
      )}
    </>
  );
}
