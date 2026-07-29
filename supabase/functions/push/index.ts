/* Web push fan-out.
 *
 * Invoked by the trg_push_fanout trigger with a single notification id. It
 * reads that one row, writes the same sentence the in-app row shows, and
 * pushes it to every device the member has attached.
 *
 * The wording here mirrors notifText() in lib/types.ts. Two runtimes, so the
 * duplication is unavoidable — if you change the voice in one, change it here.
 *
 * Deploy:  supabase functions deploy push --no-verify-jwt
 * Secrets: supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:...
 */
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const LAPSE_PENALTY = 5;

const REACTION_LABELS: Record<string, string> = {
  respect: 'Respect', real: 'Real', felt: 'Felt this', ship: 'Ship it',
  cap: 'Cap', cope: 'Cope', cooked: 'Cooked',
};

function line(kind: string, meta: string, actor: string): string {
  switch (kind) {
    case 'reaction': {
      const label = REACTION_LABELS[meta] || meta;
      return `${actor} reacted ${label ? `“${label}”` : ''} to your post`;
    }
    case 'comment': return `${actor} commented on your post`;
    case 'check':   return `${actor} is checking your pledge — show us`;
    case 'verdict': return meta === '-1'
      ? `${actor} judged your proof: Not it (−1 realness)`
      : `${actor} judged your proof: Real (+1 realness)`;
    case 'proof':   return `${actor} delivered proof on a pledge you’re checking — judge it`;
    case 'lapse':   return `Your pledge lapsed with no proof — −${LAPSE_PENALTY} realness`;
    default:        return 'The circle acted on you.';
  }
}

webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:hello@closed-circle.app',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
);

const db = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } },
);

Deno.serve(async (req) => {
  try {
    const { notification_id } = await req.json();
    if (!notification_id) return new Response('no notification_id', { status: 400 });

    const { data: n, error } = await db
      .from('notifications')
      .select('id, kind, meta, post_id, user_id, actor:profiles!actor_id(name), post:posts(body)')
      .eq('id', notification_id)
      .single();
    if (error || !n) return new Response('not found', { status: 404 });

    const actor = (n.actor as { name?: string } | null)?.name ?? 'Someone';
    const body = (n.post as { body?: string } | null)?.body ?? '';

    const payload = JSON.stringify({
      title: 'Closed Circle',
      body: line(n.kind, n.meta ?? '', actor),
      // The post, never the profile. A notification about a comment that opens
      // someone's bio is the bug we already fixed once in the web app.
      url: n.post_id ? `/p/${n.post_id}` : '/notifications',
      tag: n.post_id ? `post-${n.post_id}` : `n-${n.id}`,
      kind: n.kind,
      excerpt: body.slice(0, 90),
    });

    const { data: subs } = await db
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth_key')
      .eq('user_id', n.user_id)
      .is('failed_at', null);

    if (!subs?.length) return Response.json({ sent: 0 });

    const results = await Promise.allSettled(subs.map((s) =>
      webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth_key } },
        payload,
        { TTL: 3600, urgency: n.kind === 'lapse' || n.kind === 'check' ? 'high' : 'normal' },
      )
    ));

    // 404/410 means the browser threw the subscription away. Tombstone it so we
    // stop paying for a device that no longer exists.
    const dead: string[] = [];
    results.forEach((r, i) => {
      if (r.status === 'rejected' && [404, 410].includes(r.reason?.statusCode)) dead.push(subs[i].id);
    });
    if (dead.length) {
      await db.from('push_subscriptions').update({ failed_at: new Date().toISOString() }).in('id', dead);
    }

    return Response.json({
      sent: results.filter((r) => r.status === 'fulfilled').length,
      retired: dead.length,
    });
  } catch (e) {
    return new Response(`push failed: ${e instanceof Error ? e.message : e}`, { status: 500 });
  }
});
