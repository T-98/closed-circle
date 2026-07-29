'use client';
/* Closing a seat. Both stores require this to exist in-app, and the policy
   chosen was the maximal one: full erase, seat back in the pool.

   The confirm step asks for the handle rather than a yes/no, because the two
   things being destroyed — a record other people helped write, and a seat
   someone else is waiting for — deserve more than a misclick. */
import { useState } from 'react';
import { toast } from 'sonner';
import { deleteAccount } from '@/lib/data';
import { Profile } from '@/lib/types';

export default function LeaveCircle({ me }: { me: Profile }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);

  const armed = typed.trim().toLowerCase() === me.handle.toLowerCase();

  const go = async () => {
    if (!armed) return;
    setBusy(true);
    try {
      await deleteAccount();
    } catch (e) {
      setBusy(false);
      toast(e instanceof Error ? e.message : 'that did not go through');
    }
  };

  return (
    <div className="danger">
      <div className="danger-head">leaving</div>
      <p className="danger-body">
        You can close your seat. Everything you wrote goes with it: posts, pledges, delivered proof,
        the verdicts you cast and the checks you took. Your seat returns to the pool for someone else.
        The invite you spent stays spent, and the person you vouched for keeps theirs.
      </p>

      {!open && (
        <button className="danger-open" onClick={() => setOpen(true)}>close my seat</button>
      )}

      {open && (
        <div className="danger-confirm">
          <p>
            Type <b>{me.handle}</b> to confirm. Your record of <b>{me.realness ?? 0} realness</b> goes
            with it, and nothing here is recoverable afterwards.
          </p>
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={me.handle}
            autoComplete="off"
            spellCheck={false}
            aria-label={`Type ${me.handle} to confirm deletion`}
          />
          <div className="danger-actions">
            <button className="danger-go" disabled={!armed || busy} onClick={() => void go()}>
              {busy ? 'erasing…' : 'erase everything'}
            </button>
            <button className="danger-cancel" onClick={() => { setOpen(false); setTyped(''); }}>
              keep my seat
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
