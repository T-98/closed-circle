'use client';
/* Registers the service worker and, once, offers to put the room on the home
   screen. Two different doors: Chrome hands us a real install prompt, iOS
   makes the member do it by hand through the share sheet. On iOS this is not
   cosmetic — an unattached web app gets no push at all, so the home screen is
   the only way a deadline can reach a locked phone. */
import { useEffect, useState } from 'react';

const DISMISSED = 'cc:install-dismissed';

type Choice = { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function standalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export default function Pwa() {
  const [deferred, setDeferred] = useState<Choice | null>(null);
  const [ios, setIos] = useState(false);
  const [show, setShow] = useState(false);

  /* the worker itself — always, install prompt or not. it is what carries push. */
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const secure = location.protocol === 'https:' || location.hostname === 'localhost';
    if (!secure) return;
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }, []);

  useEffect(() => {
    if (standalone()) return;
    if (localStorage.getItem(DISMISSED)) return;

    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    setIos(isIos);

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as unknown as Choice);
      setShow(true);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);

    /* iOS never fires that event; surface the manual route on a delay so it
       does not land on top of first paint. */
    const t = isIos ? window.setTimeout(() => setShow(true), 4000) : undefined;

    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      if (t) window.clearTimeout(t);
    };
  }, []);

  const close = () => {
    localStorage.setItem(DISMISSED, '1');
    setShow(false);
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice.catch(() => undefined);
    close();
  };

  if (!show) return null;

  return (
    <div className="install" role="dialog" aria-label="Add Closed Circle to your home screen">
      <div className="install-lbl">
        <span className="install-dot" /> the room, on your phone
      </div>
      <p className="install-head">Put the circle on your home screen.</p>
      <p className="install-body">
        {ios
          ? 'tap the share button, then “add to home screen”. iOS will not deliver a deadline to a locked phone any other way.'
          : 'deadlines reach you when the app is closed. that is the whole reason to install it.'}
      </p>
      <div className="install-row">
        {!ios && deferred && (
          <button className="install-go" onClick={() => void install()}>add to home screen</button>
        )}
        <button className="install-no" onClick={close}>not now</button>
      </div>
    </div>
  );
}
