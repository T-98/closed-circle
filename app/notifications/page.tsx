'use client';
/* Notifications: the circle acted on you — here's the record.
   Each row carries its consequence, and only the consequences that really
   happened get a number: a settlement delta or a −5 lapse. A verdict gets a
   pill, because until the clock stops it has moved nothing. */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AppNav from '@/components/AppNav';
import Shell from '@/components/Shell';
import { Seal } from '@/components/Seal';
import { IconBell, IconComment } from '@/components/Icon';
import { getNotifications, getUser, markAllSeen, myProfile } from '@/lib/data';
import { LAPSE_PENALTY, Notification, notifText, timeAgo } from '@/lib/types';

/* Both mention kinds put a glyph in the pill, because in a column of forty rows
   the shape lands before the sentence does. Inline-flex is set here rather than
   in the sheet so the glyph sits on the text's centre line whatever .notif-due
   is doing. */
const chip: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 5 };

function Delta({ n }: { n: Notification }) {
  /* A verdict cast while the clock still runs moves nothing — it is one line
     in a running tally. Showing it as +1/−1 was the same bug the pledge card
     had: it reported a score that had not moved. The pill says so instead. */
  if (n.kind === 'verdict') return <span className="notif-due">counted at the deadline</span>;
  if (n.kind === 'lapse') return <span className="notif-delta neg">−{LAPSE_PENALTY}</span>;
  /* Settlement is the one event that reports realness actually landing.
     meta is the signed delta; a zero delta gets no chip, because nothing moved. */
  if (n.kind === 'settled') {
    const d = Number(n.meta || 0);
    if (d === 0) return null;
    return <span className={`notif-delta ${d > 0 ? 'pos' : 'neg'}`}>{d > 0 ? `+${d}` : `−${Math.abs(d)}`}</span>;
  }
  if (n.kind === 'proof' && n.meta !== 'lapsed') return <span className="notif-due">verdict due</span>;
  /* The two mention kinds are not the same event and must not read as one row
     type. Being named is a tap on the shoulder — one person meant you. An
     @everyone is the room being called, so it wears the same colour the
     @everyone token wears inside a post body: you have seen that shade before
     and you already know it means "this went to all 500". */
  if (n.kind === 'mention') {
    return <span className="notif-due" style={chip}><IconComment size={10} /> named you</span>;
  }
  if (n.kind === 'everyone') {
    return <span className="mention-everyone" style={chip}><IconBell size={10} /> the whole room</span>;
  }
  return null;
}

export default function NotificationsPage() {
  const [notifs, setNotifs] = useState<Notification[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    void getUser().then(async (u) => {
      if (!u) { router.replace('/'); return; }
      const prof = await myProfile();
      if (!prof || !prof.seat_no) { router.replace('/onboarding'); return; }
      try {
        const list = await getNotifications();
        setNotifs(list);
        if (list.some((n) => !n.seen)) {
          await markAllSeen();
          window.dispatchEvent(new Event('cc:notifs-seen'));
        }
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'could not load');
      }
    });
  }, [router]);

  const wantYou = (notifs || []).filter((n) => !n.seen).length;

  return (
    <>
      <AppNav />
      <Shell>
        <div className="feed-surface">
          <div className="page-head page-head-row">
            <div>
              <h1>Notifications</h1>
              <p>
                {wantYou > 0
                  ? `${wantYou === 1 ? 'One thing wants' : `${wantYou} things want`} you. None of them are likes.`
                  : 'Everything the circle did about you. None of it is likes.'}
              </p>
            </div>
            <span className="live-dot">live</span>
          </div>

          {err && (
            <div className="feed-error" role="alert">
              <b>Could not load notifications.</b><p>{err}</p>
            </div>
          )}
          {!notifs && !err && <div><div className="skel-line" /><div className="skel-line w80" /><div className="skel-line w60" /></div>}

          {notifs && notifs.length === 0 && (
            <p className="sec-empty" style={{ padding: '18px 0' }}>
              Nothing yet. When someone reacts, checks, judges you, or says your name — it lands here first.
            </p>
          )}

          {notifs?.map((n) => {
            const text = notifText(n);
            const rest = text.startsWith(n.actor.name) ? text.slice(n.actor.name.length) : text;
            /* A mention typed in a comment still points at its post — that is
               where the thread is; notifText already said which it was. */
            return (
              <Link key={n.id} href={n.post_id ? `/p/${n.post_id}` : `/u/${n.actor.handle}`} className={`notif-row${n.seen ? '' : ' unseen'}`}>
                <Seal realness={n.actor.realness ?? 0} size={36} src={n.actor.avatar_url || null} name={n.actor.name} />
                <div className="notif-main">
                  <div className="notif-text">
                    {text.startsWith(n.actor.name) ? <><b>{n.actor.name}</b>{rest}</> : text}
                  </div>
                  {n.excerpt && <div className="notif-excerpt">“{n.excerpt}{n.excerpt.length >= 90 ? '…' : ''}”</div>}
                </div>
                <div className="notif-right">
                  <span className="notif-time">{timeAgo(n.created_at)}</span>
                  <Delta n={n} />
                </div>
              </Link>
            );
          })}
        </div>
      </Shell>
    </>
  );
}
