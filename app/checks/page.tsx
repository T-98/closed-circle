'use client';
/* The checks center: every promise you're holding someone to,
   and every promise the circle is holding you to. */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import * as Tabs from '@radix-ui/react-tabs';
import AppNav from '@/components/AppNav';
import Shell from '@/components/Shell';
import { Avatar } from '@/components/primitives';
import { IconEye, IconRealness } from '@/components/Icon';
import { getUser, myChecks, myProfile } from '@/lib/data';
import { CheckEntry, pledgeStatus, timeAgo, timeLeft } from '@/lib/types';

function StatusPill({ e, direction }: { e: CheckEntry; direction: 'byMe' | 'onMe' }) {
  const st = pledgeStatus(e.pledge);
  if (st === 'open' && e.pledge.deadline) return <span className="status-pill s-open">{timeLeft(e.pledge.deadline)}</span>;
  if (st === 'delivered') return <span className="status-pill s-delivered">{direction === 'byMe' ? 'proof in — judge it' : 'you delivered'}</span>;
  return <span className="status-pill s-lapsed">lapsed · −5</span>;
}

function CheckRow({ e, direction }: { e: CheckEntry; direction: 'byMe' | 'onMe' }) {
  return (
    <Link href={`/u/${direction === 'byMe' ? e.pledge.author.handle : e.pledge.author.handle}`} className="check-row">
      <Avatar src={e.other.avatar_url} name={e.other.name} size={38} ring={(e.other.realness ?? 0) >= 20} />
      <div className="check-main">
        <div className="check-top">
          <b>{e.other.name}</b>
          <span className="check-when">{timeAgo(e.checked_at)}</span>
        </div>
        <div className="check-body">{e.pledge.body}</div>
      </div>
      <StatusPill e={e} direction={direction} />
    </Link>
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

      <div className="sec-label"><IconRealness size={12} /> settled — the record</div>
      {settled.length === 0 && <p className="sec-empty">No settled checks yet. Every open one ends here — delivered or lapsed.</p>}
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
            <p>Who you’re holding to their word, and who’s holding you to yours.</p>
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
