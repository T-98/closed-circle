'use client';
/* Your one invite. Every member gets exactly one, ever — the cap lives in
   the database, not here. Spending it puts your name next to theirs in
   the record, which is the point: vouching is on the record. */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { mintInvite, myInvite } from '@/lib/data';
import { MyInvite, timeAgo } from '@/lib/types';
import { IconEye } from './Icon';

export default function InviteCard() {
  const [invite, setInvite] = useState<MyInvite | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void myInvite().then(setInvite).catch(() => setInvite(null));
  }, []);

  async function mint() {
    if (busy) return;
    setBusy(true);
    try {
      const code = await mintInvite();
      setInvite({ code, used_at: null, used_by_name: null, used_by_handle: null });
      toast('One invite. Spend it on someone who will show up.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not mint your invite.');
    } finally { setBusy(false); }
  }

  async function copy() {
    if (!invite) return;
    try {
      await navigator.clipboard.writeText(invite.code);
      setCopied(true);
      toast('Copied. Their seat is in your hands.');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Copy failed — select the code and copy it manually.');
    }
  }

  if (invite === undefined) return null;

  /* spent — the vouch is on the record */
  if (invite?.used_at) {
    return (
      <div className="rail-card">
        <div className="rail-card-head">your invite</div>
        <div className="inv-spent">
          <span className="inv-spent-line">spent {timeAgo(invite.used_at)} ago on</span>
          {invite.used_by_handle
            ? <Link href={`/u/${invite.used_by_handle}`} className="inv-spent-name">{invite.used_by_name}</Link>
            : <span className="inv-spent-name">a new member</span>}
        </div>
        <p className="rail-fine">their record is partly yours now. that was the only one you get.</p>
      </div>
    );
  }

  /* minted, unspent */
  if (invite) {
    return (
      <div className="rail-card">
        <div className="rail-card-head">your invite</div>
        <button className={`inv-code${copied ? ' copied' : ''}`} onClick={() => void copy()} title="Copy the code">
          <span>{invite.code}</span>
          <i>{copied ? 'copied' : 'copy'}</i>
        </button>
        <p className="rail-fine">one seat, once. give it to someone who will show up.</p>
      </div>
    );
  }

  /* unminted */
  return (
    <div className="rail-card">
      <div className="rail-card-head">your invite</div>
      <p className="inv-pitch">You get one. It opens one of the 500 seats, and then it is gone.</p>
      <button className="btn btn-blue btn-sm inv-mint" disabled={busy} onClick={() => void mint()}>
        <IconEye size={14} /> {busy ? 'Minting…' : 'Mint your invite'}
      </button>
    </div>
  );
}
