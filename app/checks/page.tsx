'use client';
/* The checks center. A check CONCLUDES here — you cast your verdict on
   delivered proof (±1), or the lapse drains −5. The record is the record:
   one vote, no un-voting. */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import * as Tabs from '@radix-ui/react-tabs';
import { toast } from 'sonner';
import AppNav from '@/components/AppNav';
import Shell from '@/components/Shell';
import { Seal } from '@/components/Seal';
import { IconImage, IconRealness, IconX } from '@/components/Icon';
import { getUser, myChecks, myProfile, setVerdict, submitProof } from '@/lib/data';
import { CheckEntry, LAPSE_PENALTY, pledgeStatus, timeAgo, timeLeft } from '@/lib/types';

const net = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/* ---- deliver proof without leaving the checks screen ---- */
function ProofForm({ postId, onDelivered }: { postId: string; onDelivered: () => void }) {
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
      await submitProof(postId, body.trim(), file);
      toast('Receipts delivered. The circle will judge.');
      onDelivered();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not deliver proof. Try again.');
    } finally { setBusy(false); }
  }

  if (!open) {
    return (
      <button className="btn btn-green btn-sm" onClick={() => setOpen(true)}>
        <IconImage size={14} /> Deliver proof
      </button>
    );
  }
  return (
    <div className="proof proof-form" style={{ margin: '8px 0 0', width: '100%' }}>
      <div className="proof-top">
        <span className="proof-label" style={{ color: 'var(--fg-muted)' }}><IconRealness size={14} /> show the circle</span>
      </div>
      <textarea value={body} onChange={(ev) => setBody(ev.target.value)} placeholder="What got done. Receipts welcome." maxLength={2000} aria-label="Proof text" />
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
          {busy ? 'Delivering…' : 'Deliver proof'}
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

/* ---- one check row, with its conclusion ---- */
function CheckRow({ e, direction, canDeliver = false, onChanged }: { e: CheckEntry; direction: 'byMe' | 'onMe'; canDeliver?: boolean; onChanged?: () => void }) {
  const st = pledgeStatus(e.pledge);
  const [my, setMy] = useState<1 | -1 | 0>(e.pledge.myVerdict);
  const [up, setUp] = useState(e.pledge.verdictUp);
  const [down, setDown] = useState(e.pledge.verdictDown);
  const [busy, setBusy] = useState(false);

  async function conclude(v: 1 | -1) {
    if (busy || my !== 0) return; /* the record is the record */
    setBusy(true);
    setMy(v);
    if (v === 1) setUp((n) => n + 1); else setDown((n) => n + 1);
    toast(v === 1
      ? `Verdict cast: Real. +1 realness to ${e.other.name}.`
      : 'Verdict cast: Not it. −1. Say why in the thread.');
    try {
      await setVerdict(e.pledge.id, v, 0);
    } catch (err) {
      setMy(0);
      if (v === 1) setUp((n) => n - 1); else setDown((n) => n - 1);
      toast.error(err instanceof Error ? err.message : 'Verdict did not land.');
    } finally { setBusy(false); }
  }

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
          {st === 'delivered' && <span className="status-pill s-delivered">proof delivered</span>}
          {st === 'lapsed' && <span className="status-pill s-lapsed">lapsed −{LAPSE_PENALTY}</span>}
        </div>
        <Link href={`/p/${e.pledge.id}`} className="check-body">{e.pledge.body}</Link>

        {st === 'open' && direction === 'byMe' && (
          <div className="check-conclude">
            <span className="check-net">open — concluded by proof, or by the clock</span>
          </div>
        )}

        {st === 'open' && direction === 'onMe' && (
          <div className="check-conclude">
            {canDeliver
              ? <ProofForm postId={e.pledge.id} onDelivered={() => onChanged?.()} />
              : <span className="check-net">open — deliver proof before the clock runs out</span>}
          </div>
        )}

        {st === 'delivered' && direction === 'byMe' && (
          <>
            <div className="check-conclude">
              {my === 0 ? (
                <>
                  <button className={`pv-chip v-real`} disabled={busy} onClick={() => void conclude(1)}>
                    <IconRealness /> Real {up > 0 ? up : ''}
                  </button>
                  <button className={`pv-chip v-notit`} disabled={busy} onClick={() => void conclude(-1)}>
                    <IconX size={12} /> Not it {down > 0 ? down : ''}
                  </button>
                  <span className="check-net">awaiting your verdict · circle net <b className={up - down < 0 ? 'neg' : 'pos'}>{net(up - down)}</b></span>
                </>
              ) : (
                <span className="check-net">
                  concluded — you gave <b className={my === 1 ? 'pos' : 'neg'}>{net(my)}</b> · circle net <b className={up - down < 0 ? 'neg' : 'pos'}>{net(up - down)}</b>
                </span>
              )}
            </div>
            <Ledger up={up} down={down} />
          </>
        )}

        {st === 'delivered' && direction === 'onMe' && (
          <>
            <div className="check-conclude">
              <span className="check-net">
                you delivered · verdicts: <b className="pos">+{up}</b> / <b className="neg">−{down}</b> → net{' '}
                <b className={up - down < 0 ? 'neg' : 'pos'}>{net(up - down)} realness</b>
              </span>
            </div>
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
  const active = entries.filter((e) => pledgeStatus(e.pledge) === 'open');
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
          canDeliver={direction === 'onMe' && deliverHere.has(i)} onChanged={onChanged} />
      ))}
    </>
  );
}

function ConcludedSection({ byMe, onMe }: { byMe: CheckEntry[]; onMe: CheckEntry[] }) {
  const settledBy = byMe.filter((e) => pledgeStatus(e.pledge) !== 'open');
  const settledOn = onMe.filter((e) => pledgeStatus(e.pledge) !== 'open');
  return (
    <>
      <div className="sec-label tone-green">you were checking</div>
      {settledBy.length === 0 && <p className="sec-empty">Nothing concluded yet on your side of the table.</p>}
      {settledBy.map((e, i) => <CheckRow key={`${e.pledge.id}-${e.other.id}-b${i}`} e={e} direction="byMe" />)}

      <div className="sec-label tone-green">checking you</div>
      {settledOn.length === 0 && <p className="sec-empty">No concluded checks on you yet. Every open one ends here — verdicts cast, or the clock’s −{LAPSE_PENALTY}.</p>}
      {settledOn.map((e, i) => <CheckRow key={`${e.pledge.id}-${e.other.id}-o${i}`} e={e} direction="onMe" />)}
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

  const activeBy = checks ? checks.byMe.filter((e) => pledgeStatus(e.pledge) === 'open').length : 0;
  const activeOn = checks ? checks.onMe.filter((e) => pledgeStatus(e.pledge) === 'open').length : 0;
  const concludedN = checks
    ? checks.byMe.filter((e) => pledgeStatus(e.pledge) !== 'open').length + checks.onMe.filter((e) => pledgeStatus(e.pledge) !== 'open').length
    : 0;

  return (
    <>
      <AppNav />
      <Shell>
        <div className="feed-surface">
          <div className="page-head">
            <h1>Realness checks</h1>
            <p>Who you’re holding to their word, and who’s holding you to yours. Verdicts conclude a check — and move the points.</p>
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
