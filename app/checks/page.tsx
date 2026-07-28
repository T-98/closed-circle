'use client';
/* The checks center: every promise you're holding someone to, and every
   promise the circle is holding you to. A check CONCLUDES here — you cast
   your verdict on delivered proof (±1 realness), or the lapse drains −5.
   Every row shows exactly where the points went. */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import * as Tabs from '@radix-ui/react-tabs';
import { toast } from 'sonner';
import AppNav from '@/components/AppNav';
import Shell from '@/components/Shell';
import { Avatar } from '@/components/primitives';
import { IconEye, IconRealness, IconX } from '@/components/Icon';
import { getUser, myChecks, myProfile, setVerdict } from '@/lib/data';
import { CheckEntry, LAPSE_PENALTY, pledgeStatus, timeAgo, timeLeft } from '@/lib/types';

const net = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/* ---- one check row, with its conclusion ---- */
function CheckRow({ e, direction }: { e: CheckEntry; direction: 'byMe' | 'onMe' }) {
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
        {st === 'open' && (
          <div className="check-conclude">
            <span className="check-net">open — concluded by proof, or by the clock</span>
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

function Section({ entries, direction }: { entries: CheckEntry[]; direction: 'byMe' | 'onMe' }) {
  const active = entries.filter((e) => pledgeStatus(e.pledge) === 'open');
  const settled = entries.filter((e) => pledgeStatus(e.pledge) !== 'open');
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
      {active.map((e, i) => <CheckRow key={`${e.pledge.id}-${e.other.id}-${i}`} e={e} direction={direction} />)}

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

  useEffect(() => {
    void getUser().then(async (u) => {
      if (!u) { router.replace('/'); return; }
      const prof = await myProfile();
      if (!prof || !prof.seat_no) { router.replace('/onboarding'); return; }
      myChecks().then(setChecks).catch((e) => setErr(e instanceof Error ? e.message : 'could not load'));
    });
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
                <Section entries={checks.byMe} direction="byMe" />
              </Tabs.Content>
              <Tabs.Content value="onMe" className="page-pad">
                <Section entries={checks.onMe} direction="onMe" />
              </Tabs.Content>
            </Tabs.Root>
          )}
        </div>
      </Shell>
    </>
  );
}
