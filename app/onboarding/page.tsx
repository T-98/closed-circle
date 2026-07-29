'use client';
/* Onboarding — the vouch. Someone's code is your door. */
import { toast } from 'sonner';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { claimSeat, getUser, myProfile, seatStats } from '@/lib/data';
import { SeatStats } from '@/lib/types';

type LogLine = { text: string; cls?: 'ok' | 'err' };

export default function Onboarding() {
  const [code, setCode] = useState('');
  const [handle, setHandle] = useState('');
  const [name, setName] = useState('');
  const [log, setLog] = useState<LogLine[]>([]);
  const [busy, setBusy] = useState(false);
  const [seats, setSeats] = useState<SeatStats>({ claimed: 41, total: 500 });
  const router = useRouter();

  useEffect(() => {
    void seatStats().then(setSeats);
    void getUser().then(async (u) => {
      if (!u) { router.replace('/'); return; }
      const prof = await myProfile();
      if (prof && prof.seat_no) router.replace('/feed');
    });
  }, [router]);

  const next = String(Math.min(seats.total, seats.claimed + 1)).padStart(3, '0');

  async function claim() {
    if (busy) return;
    setBusy(true);
    setLog([{ text: `> checking code ${code.trim() || '∅'}` }]);
    const res = await claimSeat(code, handle || 'founder', name || 'Founder');
    if (!res.ok) {
      setLog((l) => [...l, { text: `✗ ${res.error || 'invite rejected'}`, cls: 'err' }]);
      setBusy(false);
      return;
    }
    setLog((l) => [
      ...l,
      { text: '> vouched · single-use · marked redeemed', cls: 'ok' },
      { text: '> handle available', cls: 'ok' },
      { text: `> ${seats.total - (res.seat ?? 0)} seats remain. this one is yours.`, cls: 'ok' },
    ]);
    toast(`Seat ${String(res.seat).padStart(3, '0')} of 500 is yours. Bring your realness.`);
    setTimeout(() => router.push('/feed'), 900);
  }

  return (
    <div className="gate">
      <div className="gate-kicker">seat {next} · pending</div>
      <h2>Someone in the circle vouched for you.</h2>
      <p className="gate-sub">Their code is your door. Use it and their name is next to yours in the record.</p>

      <div className="gate-field">
        <label htmlFor="ob-code">invite code</label>
        <input id="ob-code" type="text" value={code} onChange={(e) => setCode(e.target.value)} placeholder="CIRCLE-…" autoComplete="off" />
      </div>
      <div className="gate-field">
        <label htmlFor="ob-handle">handle</label>
        <input id="ob-handle" type="text" value={handle} onChange={(e) => setHandle(e.target.value.replace(/[^a-z0-9-]/gi, '').toLowerCase())} placeholder="ada" />
      </div>
      <div className="gate-field">
        <label htmlFor="ob-name">name</label>
        <input id="ob-name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ada Nwosu" />
      </div>

      {log.length > 0 && (
        <div className="gate-log" aria-live="polite">
          {log.map((l, i) => <div key={i} className={l.cls}>{l.text}</div>)}
        </div>
      )}

      <button className="btn btn-green" disabled={busy || !code.trim()} onClick={() => void claim()}>
        {busy ? 'Checking…' : `Take seat ${next}`}
      </button>
      <p className="gate-close">you start at 0 realness. everyone does. it is the only fair thing about this place.</p>
    </div>
  );
}
