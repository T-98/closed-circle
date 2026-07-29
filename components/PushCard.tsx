'use client';
/* Right-rail card that attaches this device to the push service. Renders
   nothing at all when the browser cannot do it or no VAPID key is configured —
   a dead switch is worse than no switch. */
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { disable, enable, state, PushState } from '@/lib/push';

export default function PushCard() {
  const [st, setSt] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { void state().then(setSt); }, []);

  if (st === null || st === 'unsupported' || st === 'nokey') return null;

  const go = async (fn: () => Promise<PushState>, ok: string) => {
    setBusy(true);
    try {
      const next = await fn();
      setSt(next);
      if (next === 'on') toast(ok);
      if (next === 'denied') toast('Your browser is refusing. Turn notifications back on in site settings.');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'that did not take');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rail-card">
      <div className="rail-card-head">reaching you</div>

      {st === 'on' && (
        <>
          <p className="push-state">this device is attached. a clock running out will find you with the app closed.</p>
          <div className="push-on"><i />attached</div>
          <button className="danger-open" style={{ marginTop: 10 }} disabled={busy}
            onClick={() => void go(disable, '')}>
            detach
          </button>
        </>
      )}

      {st === 'off' && (
        <>
          <p className="push-state">a pledge expiring at 3am does not care whether you left the tab open.</p>
          <button className="push-btn" disabled={busy}
            onClick={() => void go(enable, 'Attached. The room can reach you now.')}>
            {busy ? 'asking…' : 'turn on push'}
          </button>
        </>
      )}

      {st === 'needs-install' && (
        <p className="push-state">
          add the circle to your home screen first. iOS will not deliver a notification to a browser tab, only to an installed app.
        </p>
      )}

      {st === 'denied' && (
        <p className="push-state">
          your browser is refusing notifications for this site. turn them back on in site settings, then reload.
        </p>
      )}
    </div>
  );
}
