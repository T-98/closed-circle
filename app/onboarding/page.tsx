'use client';
import { toast } from 'sonner';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { claimSeat, getUser, myProfile } from '@/lib/data';

type LogLine = { text: string; cls?: 'ok' | 'err' };

export default function Onboarding() {
  const [code, setCode] = useState('');
  const [handle, setHandle] = useState('');
  const [name, setName] = useState('');
  const [log, setLog] = useState<LogLine[]>([]);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  useEffect(() => {
    void getUser().then(async (u) => {
      if (!u) { router.replace('/'); return; }
      const prof = await myProfile();
      if (prof && prof.seat_no) router.replace('/feed');
    });
  }, [router]);

  async function claim() {
    if (busy) return;
    setBusy(true);
    setLog([{ text: `> redeem invite ${code.trim() || '∅'}` }]);
    const res = await claimSeat(code, handle || 'founder', name || 'Founder');
    if (!res.ok) {
      setLog((l) => [...l, { text: `✗ ${res.error || 'invite rejected'}`, cls: 'err' }]);
      setBusy(false);
      return;
    }
    setLog((l) => [
      ...l,
      { text: '✓ invite valid · single-use · marked redeemed', cls: 'ok' },
      { text: `✓ seat ${String(res.seat).padStart(3, '0')} of 500 is yours`, cls: 'ok' },
      { text: '> pulling up a chair…' },
    ]);
    toast(`Seat ${String(res.seat).padStart(3, '0')} of 500 is yours. Bring your realness.`);
    setTimeout(() => router.push('/feed'), 900);
  }

  return (
    <div className="gate">
      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 24 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/logo.svg" alt="Closed Circle" width={48} height={48} />
      </div>
      <div className="gate-card">
        <h2>You&rsquo;re at the door.</h2>
        <p>A member gave you a code. One code, one seat, once. That&rsquo;s what keeps the room a room.</p>
        <div className="edit-grid">
          <div className="field">
            <label htmlFor="ob-code">Invite code</label>
            <input id="ob-code" type="text" value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. CIRCLE-7F3A" autoComplete="off" />
          </div>
          <div className="field">
            <label htmlFor="ob-name">Your name</label>
            <input id="ob-name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ada Nwosu" />
          </div>
          <div className="field">
            <label htmlFor="ob-handle">Handle</label>
            <input id="ob-handle" type="text" value={handle} onChange={(e) => setHandle(e.target.value.replace(/[^a-z0-9-]/gi, '').toLowerCase())} placeholder="ada" />
            <div className="sub">closedcircle.app/u/{handle || 'ada'}</div>
          </div>
          <button className="btn btn-primary" disabled={busy || !code.trim()} onClick={() => void claim()}>
            {busy ? 'Checking…' : 'Claim my seat'}
          </button>
        </div>
        {log.length > 0 && (
          <div className="gate-log" aria-live="polite">
            {log.map((l, i) => <div key={i} className={l.cls}>{l.text}</div>)}
          </div>
        )}
      </div>
    </div>
  );
}
