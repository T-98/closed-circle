'use client';
/* The checks center. Nothing concludes HERE — the deadline concludes it.
   While a pledge is provisional the room casts verdicts and may change them,
   and they move zero realness: a running tally, logged, not counted. When the
   clock stops, settle_pledges() turns that tally into the ruling, and
   `settled_delta` is what actually landed on the score. A lapse skips the
   jury entirely and drains −5. */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import * as Tabs from '@radix-ui/react-tabs';
import { toast } from 'sonner';
import AppNav from '@/components/AppNav';
import Shell from '@/components/Shell';
import { Seal } from '@/components/Seal';
import { IconImage, IconRealness, IconX } from '@/components/Icon';
import { addProofEntry, getUser, myChecks, myProfile, setVerdict } from '@/lib/data';
import {
  CheckEntry, CheckPledge, LAPSE_PENALTY, canAddProof, pledgeStatus, timeAgo, timeLeft, verdictsOpen,
} from '@/lib/types';

const net = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/* Everything the clock still owns is ACTIVE: no proof yet, or proof in and
   still provisional. Proof landing early never finished a check — that was
   the bug. Only 'concluded' and 'lapsed' belong in the done pile. */
const isRunning = (p: CheckPledge) => {
  const s = pledgeStatus(p);
  return s === 'open' || s === 'delivered';
};

/* ---- add to the proof log without leaving the checks screen ---- */
function ProofForm({ postId, hasProof, onDelivered }: { postId: string; hasProof: boolean; onDelivered: () => void }) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function pick(f: File | undefined) {
    if (!f || !f.type.startsWith('image/')) return;
    setFile(f);
    const r = new FileReader();
    r.onload = () => setPreview(String(r.result));
    r.readAsDataURL(f);
  }

  async function send() {
    if (busy || (!body.trim() && !file)) return;
    setBusy(true);
    try {
      /* one entry appended to the log — the server stamps which day of the
         pledge window it landed on, so the day tag is never ours to guess. */
      await addProofEntry(postId, body.trim(), file ? [file] : []);
      toast(hasProof
        ? 'Added to the log, day-tagged. The clock keeps running.'
        : 'Receipts delivered. Logged, not counted — the deadline decides.');
      onDelivered();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not deliver proof. Try again.');
    } finally { setBusy(false); }
  }

  if (!open) {
    return (
      <button className="btn btn-green btn-sm" onClick={() => setOpen(true)}>
        <IconImage size={14} /> {hasProof ? 'Add to the log' : 'Deliver proof'}
      </button>
    );
  }
  return (
    <div className="proof proof-form" style={{ margin: '8px 0 0', width: '100%' }}>
      <div className="proof-top">
        <span className="proof-label" style={{ color: 'var(--fg-muted)' }}>
          <IconRealness size={14} /> {hasProof ? 'add to the log' : 'show the circle'}
        </span>
      </div>
      <textarea value={body} onChange={(ev) => setBody(ev.target.value)} placeholder={hasProof ? 'What got done today. Receipts welcome.' : 'What got done. Receipts welcome.'} maxLength={2000} aria-label="Proof text" />
      {preview && (
        <div className="proof-image" style={{ cursor: 'default', marginBottom: 10 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="proof attachment" />
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(ev) => pick(ev.target.files?.[0])} />
        <button className="icon-btn" aria-label="Attach proof image" onClick={() => fileRef.current?.click()}><IconImage /></button>
        <button className="btn-ghost" onClick={() => setOpen(false)}>cancel</button>
        <button className="btn btn-primary btn-sm" style={{ marginLeft: 'auto' }} disabled={busy || (!body.trim() && !file)} onClick={() => void send()}>
          {busy ? 'Logging…' : hasProof ? 'Add to the log' : 'Deliver proof'}
        </button>
      </div>
    </div>
  );
}

/* ---- per-verdict ledger bars ---- */
function Ledger({ up, down, lapsed }: { up: number; down: number; lapsed?: boolean }) {
  if (lapsed) {
    return (
      <div className="check-ledger" aria-label="lapsed">
        {Array.from({ length: 5 }, (_, i) => <i key={i} className="down" />)}
      </div>
    );
  }
  if (up + down === 0) return null;
  return (
    <div className="check-ledger" aria-label={`${up} real, ${down} not it`}>
      {Array.from({ length: Math.min(up, 12) }, (_, i) => <i key={`u${i}`} className="up" />)}
      {Array.from({ length: Math.min(down, 12) }, (_, i) => <i key={`d${i}`} className="down" />)}
    </div>
  );
}

/* ---- one check row: the running tally while it runs, the ruling once it stops ---- */
function CheckRow({ e, direction, canDeliver = false, onChanged }: { e: CheckEntry; direction: 'byMe' | 'onMe'; canDeliver?: boolean; onChanged?: () => void }) {
  const st = pledgeStatus(e.pledge);
  const [my, setMy] = useState<1 | -1 | 0>(e.pledge.myVerdict);
  const [up, setUp] = useState(e.pledge.verdictUp);
  const [down, setDown] = useState(e.pledge.verdictDown);
  const [busy, setBusy] = useState(false);

  /* A verdict cast while the pledge is provisional is signal, not score, so it
     is changeable — "one vote, no un-voting" belonged to the world where the
     first verdict moved the points. The deadline moves them now, so the only
     thing that is truly final is the ruling. */
  async function rule(v: 1 | -1) {
    if (busy || !verdictsOpen(e.pledge) || my === v) return;
    const prev = my;
    setBusy(true);
    setMy(v);
    if (prev === 1) setUp((n) => n - 1);
    if (prev === -1) setDown((n) => n - 1);
    if (v === 1) setUp((n) => n + 1); else setDown((n) => n + 1);
    toast(v === 1
      ? 'Real — logged, not counted. It lands when the clock stops.'
      : 'Not it — logged, not counted. Say why in the thread.');
    try {
      await setVerdict(e.pledge.id, v, prev);
    } catch (err) {
      /* put the tally back exactly where it was, both directions */
      setMy(prev);
      if (v === 1) setUp((n) => n - 1); else setDown((n) => n - 1);
      if (prev === 1) setUp((n) => n + 1);
      if (prev === -1) setDown((n) => n + 1);
      toast.error(err instanceof Error ? err.message : 'Verdict did not land.');
    } finally { setBusy(false); }
  }

  const delta = e.pledge.settled_delta;
  /* the deadline is behind us but settle_pledges() hasn't swept yet — the
     tally is frozen and still worth nothing. */
  const awaitingSweep = st === 'concluded' && !e.pledge.settled_at;
  const ruling = delta > 0 ? 'the circle ruled real'
    : delta < 0 ? 'the circle ruled not it'
      : 'the circle stayed quiet';
  /* the pill takes its colour from what actually landed, so a quiet conclusion
     stays the bare neutral pill instead of borrowing the green. */
  const concludedTone = awaitingSweep || delta === 0 ? '' : delta < 0 ? ' s-lapsed' : ' s-delivered';

  return (
    <div className="check-row">
      <Link href={`/u/${e.other.handle}`} aria-label={e.other.name}>
        <Seal realness={e.other.realness ?? 0} size={38} src={e.other.avatar_url || null} name={e.other.name} />
      </Link>
      <div className="check-main">
        <div className="check-top">
          <b><Link href={`/u/${e.other.handle}`}>{e.other.name}</Link></b>
          <span className="check-when">checked {timeAgo(e.checked_at)} ago</span>
          {st === 'open' && e.pledge.deadline && <span className="status-pill s-open">{timeLeft(e.pledge.deadline)}</span>}
          {/* proof is in and the pill stays amber on purpose: the clock, not the
              receipt, decides what this is worth. */}
          {st === 'delivered' && (
            <span className="status-pill s-open">
              proof in · {e.pledge.deadline ? timeLeft(e.pledge.deadline) : 'still running'}
            </span>
          )}
          {st === 'concluded' && (
            <span className={`status-pill${concludedTone}`}>
              {awaitingSweep ? 'clock stopped'
                : delta === 0 ? 'concluded · no points'
                  : `concluded ${net(delta)}`}
            </span>
          )}
          {st === 'lapsed' && <span className="status-pill s-lapsed">lapsed −{LAPSE_PENALTY}</span>}
        </div>
        <Link href={`/p/${e.pledge.id}`} className="check-body">{e.pledge.body}</Link>

        {st === 'open' && direction === 'byMe' && (
          <div className="check-conclude">
            <span className="check-net">open — the deadline concludes this, not the first receipt</span>
          </div>
        )}

        {st === 'open' && direction === 'onMe' && (
          <div className="check-conclude">
            {canDeliver
              ? <ProofForm postId={e.pledge.id} hasProof={false} onDelivered={() => onChanged?.()} />
              : <span className="check-net">open — start the log before the clock runs out</span>}
          </div>
        )}

        {/* provisional: this row is the whole reason the page exists — it still
            wants your verdict, and it still isn't over. */}
        {st === 'delivered' && direction === 'byMe' && (
          <>
            <div className="check-conclude">
              <button className={`pv-chip v-real${my === 1 ? ' on' : ''}`} disabled={busy} onClick={() => void rule(1)}>
                <IconRealness /> Real {up > 0 ? up : ''}
              </button>
              <button className={`pv-chip v-notit${my === -1 ? ' on' : ''}`} disabled={busy} onClick={() => void rule(-1)}>
                <IconX size={12} /> Not it {down > 0 ? down : ''}
              </button>
              <span className="check-net">
                {my === 0 ? (
                  <>running tally · circle net <b className={up - down < 0 ? 'neg' : 'pos'}>{net(up - down)}</b> — nothing has moved</>
                ) : (
                  <>logged, not counted · you say <b className={my === 1 ? 'pos' : 'neg'}>{net(my)}</b> · change it while the clock runs</>
                )}
              </span>
              {e.pledge.deadline && (
                <span className="proof-settles">counts when the clock stops · <b>{timeLeft(e.pledge.deadline)}</b></span>
              )}
            </div>
            <Ledger up={up} down={down} />
          </>
        )}

        {st === 'delivered' && direction === 'onMe' && (
          <>
            <div className="check-conclude">
              <span className="check-net">
                your log is in · running tally <b className="pos">+{up}</b> / <b className="neg">−{down}</b> — no realness yet
              </span>
              {e.pledge.deadline && (
                <span className="proof-settles">settles when the clock stops · <b>{timeLeft(e.pledge.deadline)}</b></span>
              )}
            </div>
            {/* the log stays open every day, right up to the clock */}
            {canDeliver && (
              <div className="check-conclude">
                <ProofForm postId={e.pledge.id} hasProof onDelivered={() => onChanged?.()} />
              </div>
            )}
            <Ledger up={up} down={down} />
          </>
        )}

        {st === 'concluded' && (
          <>
            {awaitingSweep ? (
              <div className="check-conclude">
                <span className="check-net">
                  the clock stopped · the tally closed at <b className="pos">+{up}</b> / <b className="neg">−{down}</b> — points land on the next sweep
                </span>
              </div>
            ) : (
              <div className={`settled-block${delta < 0 ? ' neg' : ''}`}>
                <span>{net(delta)}</span>
                <div>
                  <b>{ruling}</b>
                  <i>
                    +{up} / −{down}
                    {direction === 'byMe'
                      ? ` · you gave ${my === 0 ? 'nothing' : net(my)}`
                      : ' · landed on your realness'}
                    {e.pledge.settled_at ? ` · ${timeAgo(e.pledge.settled_at)} ago` : ''}
                  </i>
                </div>
              </div>
            )}
            <Ledger up={up} down={down} />
          </>
        )}

        {st === 'lapsed' && (
          <>
            <div className="check-conclude">
              <span className="check-net mono-red">the clock concluded it. no verdict was needed.</span>
            </div>
            <Ledger up={0} down={0} lapsed />
          </>
        )}
      </div>
    </div>
  );
}

function ActiveSection({ entries, direction, onChanged }: { entries: CheckEntry[]; direction: 'byMe' | 'onMe'; onChanged: () => void }) {
  const active = entries.filter((e) => isRunning(e.pledge));
  /* one proof form per pledge, on its first row — the same pledge shows up once
     for every person checking it, and the author only needs one way in. */
  const firstOfPledge = new Set<string>();
  const deliverHere = new Set<number>();
  active.forEach((e, i) => {
    if (!firstOfPledge.has(e.pledge.id)) { firstOfPledge.add(e.pledge.id); deliverHere.add(i); }
  });
  return (
    <>
      <div className="sec-label tone-amber">active — the clock is running</div>
      {active.length === 0 && (
        <p className="sec-empty">
          {direction === 'byMe'
            ? 'You’re not checking anyone right now. Find an open pledge and hold them to it.'
            : 'Nobody is checking you right now. Post a pledge worth watching.'}
        </p>
      )}
      {active.map((e, i) => (
        <CheckRow key={`${e.pledge.id}-${e.other.id}-${i}`} e={e} direction={direction}
          canDeliver={direction === 'onMe' && canAddProof(e.pledge) && deliverHere.has(i)} onChanged={onChanged} />
      ))}
    </>
  );
}

function ConcludedSection({ byMe, onMe }: { byMe: CheckEntry[]; onMe: CheckEntry[] }) {
  const doneBy = byMe.filter((e) => !isRunning(e.pledge));
  const doneOn = onMe.filter((e) => !isRunning(e.pledge));
  return (
    <>
      <div className="sec-label tone-green">you were checking</div>
      {doneBy.length === 0 && <p className="sec-empty">Nothing has reached its deadline on your side of the table. Proof isn’t the finish line — the clock is.</p>}
      {doneBy.map((e, i) => <CheckRow key={`${e.pledge.id}-${e.other.id}-b${i}`} e={e} direction="byMe" />)}

      <div className="sec-label tone-green">checking you</div>
      {doneOn.length === 0 && <p className="sec-empty">No concluded checks on you yet. Every active one ends at its deadline — the tally becomes the ruling, or the clock takes −{LAPSE_PENALTY}.</p>}
      {doneOn.map((e, i) => <CheckRow key={`${e.pledge.id}-${e.other.id}-o${i}`} e={e} direction="onMe" />)}
    </>
  );
}

export default function ChecksPage() {
  const [checks, setChecks] = useState<{ byMe: CheckEntry[]; onMe: CheckEntry[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();

  const reload = () => {
    myChecks().then(setChecks).catch((e) => setErr(e instanceof Error ? e.message : 'could not load'));
  };

  useEffect(() => {
    void getUser().then(async (u) => {
      if (!u) { router.replace('/'); return; }
      const prof = await myProfile();
      if (!prof || !prof.seat_no) { router.replace('/onboarding'); return; }
      reload();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  const activeBy = checks ? checks.byMe.filter((e) => isRunning(e.pledge)).length : 0;
  const activeOn = checks ? checks.onMe.filter((e) => isRunning(e.pledge)).length : 0;
  const concludedN = checks
    ? checks.byMe.filter((e) => !isRunning(e.pledge)).length + checks.onMe.filter((e) => !isRunning(e.pledge)).length
    : 0;

  return (
    <>
      <AppNav />
      <Shell>
        <div className="feed-surface">
          <div className="page-head">
            <h1>Realness checks</h1>
            <p>Who you’re holding to their word, and who’s holding you to yours. Verdicts are the running tally — the deadline is what moves the points.</p>
          </div>

          {err && (
            <div className="feed-error" role="alert">
              <b>Could not load checks.</b><p>{err}</p>
            </div>
          )}
          {!checks && !err && <div><div className="skel-line" /><div className="skel-line w80" /><div className="skel-line w60" /></div>}

          {checks && (
            <Tabs.Root defaultValue="byMe">
              <Tabs.List className="page-tabs" aria-label="Check direction">
                <Tabs.Trigger value="byMe" className="page-tab">
                  You’re checking {activeBy > 0 && <span className="tab-n">{activeBy}</span>}
                </Tabs.Trigger>
                <Tabs.Trigger value="onMe" className="page-tab">
                  Checking you {activeOn > 0 && <span className="tab-n">{activeOn}</span>}
                </Tabs.Trigger>
                <Tabs.Trigger value="done" className="page-tab">
                  Concluded {concludedN > 0 && <span className="tab-n">{concludedN}</span>}
                </Tabs.Trigger>
              </Tabs.List>
              <Tabs.Content value="byMe">
                <ActiveSection entries={checks.byMe} direction="byMe" onChanged={reload} />
              </Tabs.Content>
              <Tabs.Content value="onMe">
                <ActiveSection entries={checks.onMe} direction="onMe" onChanged={reload} />
              </Tabs.Content>
              <Tabs.Content value="done">
                <ConcludedSection byMe={checks.byMe} onMe={checks.onMe} />
              </Tabs.Content>
            </Tabs.Root>
          )}
        </div>
      </Shell>
    </>
  );
}
