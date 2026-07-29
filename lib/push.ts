'use client';
/* Browser-side push plumbing. The DB half lives in lib/data.ts; this file is
   only the parts that talk to the Push API.

   iOS caveat worth knowing before debugging: Safari refuses to grant
   Notification permission to a web app that is not installed to the home
   screen. On iPhone `state()` will report 'needs-install' rather than 'off',
   and no amount of asking will change it until the icon exists. */
import { dropPushSub, savePushSub } from './data';

const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';

export type PushState = 'unsupported' | 'needs-install' | 'nokey' | 'denied' | 'off' | 'on';

function standalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

/** VAPID keys travel as base64url; the Push API wants raw bytes.
    Backed by an explicit ArrayBuffer so it satisfies BufferSource — the
    Uint8Array.from shorthand widens to ArrayBufferLike and is rejected. */
function toBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const raw = atob((b64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

export async function state(): Promise<PushState> {
  if (typeof window === 'undefined') return 'unsupported';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return isIos() && !standalone() ? 'needs-install' : 'unsupported';
  }
  if (isIos() && !standalone()) return 'needs-install';
  if (!VAPID) return 'nokey';
  if (Notification.permission === 'denied') return 'denied';

  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? 'on' : 'off';
}

/** Ask, subscribe, record. Returns the state we ended up in. */
export async function enable(): Promise<PushState> {
  const before = await state();
  if (before !== 'off') return before;

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';

  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: toBytes(VAPID),
  });
  await savePushSub(sub.toJSON());
  return 'on';
}

export async function disable(): Promise<PushState> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return 'off';
  const { endpoint } = sub.toJSON();
  await sub.unsubscribe();
  if (endpoint) await dropPushSub(endpoint);
  return 'off';
}
