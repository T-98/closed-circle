'use client';
/* Notifications: the circle acted on you — here's the record. */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AppNav from '@/components/AppNav';
import Shell from '@/components/Shell';
import { Avatar } from '@/components/primitives';
import { IconBell } from '@/components/Icon';
import { getNotifications, getUser, markAllSeen, myProfile } from '@/lib/data';
import { Notification, notifText, timeAgo } from '@/lib/types';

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
          window.dispatchEvent(new Event('cc:notifs-seen'));  // the rail badge listens
        }
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'could not load');
      }
    });
  }, [router]);

  return (
    <>
      <AppNav />
      <Shell>
        <div className="feed-surface">
          <div className="page-head">
            <h1><IconBell size={17} /> Notifications</h1>
            <p>Reactions, comments, checks, verdicts — everything the circle did about you.</p>
          </div>

          {err && (
            <div className="feed-error" role="alert">
              <b>Could not load notifications.</b><p>{err}</p>
            </div>
          )}
          {!notifs && !err && <div className="page-pad"><div className="skel-line" /><div className="skel-line w80" /><div className="skel-line w60" /></div>}

          {notifs && notifs.length === 0 && (
            <p className="sec-empty" style={{ margin: '20px 18px 28px' }}>
              Nothing yet. When someone reacts, checks, or judges you — it lands here first.
            </p>
          )}

          {notifs?.map((n) => (
            <Link key={n.id} href={n.post_id ? `/p/${n.post_id}` : `/u/${n.actor.handle}`} className={`notif-row${n.seen ? '' : ' unseen'}`}>
              <Avatar src={n.actor.avatar_url} name={n.actor.name} size={36} ring={(n.actor.realness ?? 0) >= 20} />
              <div className="notif-main">
                <div className="notif-text">{notifText(n)}</div>
                {n.excerpt && <div className="notif-excerpt">“{n.excerpt}{n.excerpt.length >= 90 ? '…' : ''}”</div>}
              </div>
              <span className="notif-time">{timeAgo(n.created_at)}</span>
            </Link>
          ))}
        </div>
      </Shell>
    </>
  );
}
