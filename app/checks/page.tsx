'use client';
/* The checks center: every promise you're holding someone to, and every
   promise the circle is holding you to. A check CONCLUDES here — you cast
   your verdict on delivered proof (±1 realness), or the lapse drains −5.
   Every row shows exactly where the points went. */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import * as Tabs from '@radix-ui/react-tabs';
import { toast } from 'sonner';
import AppNav from '@/components/AppNav';
import Shell from '@/components/Shell';
import { Avatar } from '@/components/primitives';
import { IconEye, IconImage, IconRealness, IconX } from '@/components/Icon';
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
      <button className="btn btn-secondary btn-sm" style={{ fontSize: 12.5 }} onClick={() => setOpen(true)}>
        <IconImage size={14} /> Deliver proof
      </button>
    );
  }
  return (
    <div className="proof proof-form" style={{ margin: '8px 0 0', width: '100%' }}>
      <div className="proof-label">show the circle</div>
      <textarea value={body} onChange={(ev) => setBody(ev.target.value)} placeholder="What got done. Receipts welcome." maxLength={2000} aria-label="Proof text" />
      {preview && (
        <div className="proof-image">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="proof attachment" />
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(ev) => pick(ev.target.files?.[0])} />
        <button className="icon-btn" aria-label="Attach proof image" onClick={() => fileRef.current?.click()}><IconImage /></button>
        <button className="btn-ghost" onClick={() => setOpen(false)}>cancel</button>
        <button className="btn btn-primary" style={{ marginLeft: 'auto', fontSize: 13 }} disabled={busy || (!body.trim() && !file)} onClick={() => void send()}>
          {busy ? 'Delivering…' : 'Deliver proof'}
        </button>
      </div>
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
    if (busy) return;
    const prev = my;
    const next = prev === v ? 0 : v;
    setBusy(true);
    setMy(next);
    setUp((n) => n + (v === 1 ? (next === 1 ? 1 : -1) : prev === 1 ? -1 : 0));
    setDown((n) => n + (v === -1 ? (next === -1 ? 1 : -1) : prev === -1 ? -1 : 0));
    if (next === 1) toast(`Check concluded: Real. +1 realness to ${e.other.name}.`);
    else if (next === -1) toast(`Check concluded: Not it. −1 realness to ${e.other.name}.`);
    else toast('Verdict withdrawn. The check is open again.');
    try {
      await setVerdict(e.pledge.id, v, prev);
    } catch (err) {
      setMy(prev); setUp(e.pledge.verdictUp); setDown(e.pledge.verdictDown);
      toast.error(err instanceof Error ? err.message : 'Verdict did not land.');
    } finally { setBusy(false); }
  }

  return (
    <div className="check-row">
      <Link href={`/u/${e.other.handle}`} aria-label={e.other.name}>
        <Avatar src={e.other.avatar_url} name={e.other.name} size={38} ring={(e.other.realness ?? 0) >= 20} />
      </Link>
      <div className="check-main">
        <div className="check-top">
          <b><Link href={`/u/${e.other.handle}`}>{e.other.name}</Link></b>
          <span className="check-when">checked {timeAgo(e.checked_at)} ago</span>
          <span style={{ marginLeft: 'auto' }}>
            {st === 'open' && e.pledge.deadline && <span className="status-pill s-open">{timeLeft(e.pledge.deadline)}</span>}
            {st === 'delivered' && <span className="status-pill s-delivered">proof delivered</span>}
            {st === 'lapsed' && <span className="status-pill s-lapsed">lapsed</span>}
          </span>
        </div>
        <div className="check-body">{e.pledge.body}</div>

        {/* ---- the conclusion line ---- */}
        {st === 'open' && direction === 'byMe' && (
          <div className="check-conclude">
            <span className="check-net">open — concluded by proof, or by the clock</span>
          </div>
        )}

        {/* your own open pledge: deliver the receipts right here */}
        {st === 'open' && direction === 'onMe' && (
          <div className="check-conclude">
            {canDeliver
              ? <ProofForm postId={e.pledge.id} onDelivered={() => onChanged?.()} />
              : <span className="check-net">open — deliver proof before the clock runs out</span>}
          </div>
        )}

        {st === 'delivered' && direction === 'byMe' && (
          <div className="check-conclude">
            <button className={`react-chip k-ship${my === 1 ? ' on' : ''}`} disabled={busy}
              onClick={() => void conclude(1)} aria-pressed={my === 1}>
              <IconRealness /> Real {up > 0 ? up : ''}
            </button>
            <button className={`react-chip k-felt${my === -1 ? ' on' : ''}`} disabled={busy}
              onClick={() => void conclude(-1)} aria-pressed={my === -1}>
              <IconX size={12} /> Not it {down > 0 ? down : ''}
            </button>
            <span className="check-net">
              {my !== 0
                ? <>concluded — you gave <b className={my === 1 ? 'pos' : 'neg'}>{net(my)}</b> · circle net <b className={up - down < 0 ? 'neg' : 'pos'}>{net(up - down)}</b></>
                : <>awaiting your verdict · circle net <b className={up - down < 0 ? 'neg' : 'pos'}>{net(up - down)}</b></>}
            </span>
          </div>
        )}

        {st === 'delivered' && direction === 'onMe' && (
          <div className="check-conclude">
            <span className="check-net">
              you delivered · verdicts: <b className="pos">+{up}</b> / <b className="neg">−{down}</b> → net{' '}
              <b className={up - down < 0 ? 'neg' : 'pos'}>{net(up - down)} realness</b>
            </span>
          </div>
        )}

        {st === 'lapsed' && (
          <div className="check-conclude">
            <span className="check-net">
              concluded — no proof before expiry · <b className="neg">−{LAPSE_PENALTY} realness</b>
              {direction === 'byMe' ? ` drained from ${e.other.name}` : ' drained from you'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function Section({ entries, direction, onChanged }: { entries: CheckEntry[]; direction: 'byMe' | 'onMe'; onChanged: () => void }) {
  const active = entries.filter((e) => pledgeStatus(e.pledge) === 'open');
  const settled = entries.filter((e) => pledgeStatus(e.pledge) !== 'open');
  /* several people can check the same pledge — show the proof form once per pledge */
  const firstOfPledge = new Set<string>();
  const deliverHere = new Set<number>();
  active.forEach((e, i) => {
    if (!firstOfPledge.has(e.pledge.id)) { firstOfPledge.add(e.pledge.id); deliverHere.add(i); }
  });
  return (
    <>
      <div className="sec-label"><IconEye size={12} /> active — the clock is running</div>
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

      <div className="sec-label"><IconRealness size={12} /> concluded — the record</div>
      {settled.length === 0 && <p className="sec-empty">No concluded checks yet. Every open one ends here — verdicts cast, or the clock’s −{LAPSE_PENALTY}.</p>}
      {settled.map((e, i) => <CheckRow key={`${e.pledge.id}-${e.other.id}-s${i}`} e={e} direction={direction} />)}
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

  return (
    <>
      <AppNav />
      <Shell>
        <div className="feed-surface">
          <div className="page-head">
            <h1><IconRealness size={17} /> Realness checks</h1>
            <p>Who you’re holding to their word, and who’s holding you to yours. Verdicts conclude a check — and move the points.</p>
          </div>

          {err && (
            <div className="feed-error" role="alert">
              <b>Could not load checks.</b><p>{err}</p>
            </div>
          )}
          {!checks && !err && <div className="page-pad"><div className="skel-line" /><div className="skel-line w80" /><div className="skel-line w60" /></div>}

          {checks && (
            <Tabs.Root defaultValue="byMe">
              <Tabs.List className="composer-tabs" aria-label="Check direction">
                <Tabs.Trigger value="byMe" className="composer-tab">
                  You’re checking {checks.byMe.length > 0 && <span className="tab-n">{checks.byMe.length}</span>}
                </Tabs.Trigger>
                <Tabs.Trigger value="onMe" className="composer-tab">
                  Checking you {checks.onMe.length > 0 && <span className="tab-n">{checks.onMe.length}</span>}
                </Tabs.Trigger>
              </Tabs.List>
              <Tabs.Content value="byMe" className="page-pad">
                <Section entries={checks.byMe} direction="byMe" onChanged={reload} />
              </Tabs.Content>
              <Tabs.Content value="onMe" className="page-pad">
                <Section entries={checks.onMe} direction="onMe" onChanged={reload} />
              </Tabs.Content>
            </Tabs.Root>
          )}
        </div>
      </Shell>
    </>
  );
}
