/* Web push fan-out.
 *
 * Invoked by the trg_push_fanout trigger, in one of two shapes:
 *
 *   { notification_id }  One row, one member, that member's devices. Every
 *                        notification kind in the app arrives this way.
 *
 *   { batch_id }         One @everyone blast. The trigger is FOR EACH ROW, so a
 *                        500-seat broadcast would otherwise invoke this function
 *                        500 times for a single post. Instead fan_mentions()
 *                        inserts the whole blast sharing a batch_id, push_fanout
 *                        skips any row that carries one, and fan_mentions makes
 *                        exactly ONE net.http_post with that batch_id. We load
 *                        the batch here and send every push from this one
 *                        invocation. That is the entire point of the column.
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

/* ---------- batch tuning ----------
   Only the batch path uses these. The single-notification path is one member
   and at most a handful of devices, so none of it applies there. */

/* Recipients per push_subscriptions lookup. One `.in()` over 500 uuids is a
   ~19 KB request URL, and gateways drop long request lines (414) long before
   Postgres would care. Five short queries that always arrive beat one that
   vanishes on the biggest blasts — exactly the case this path exists for. */
const ID_CHUNK = 100;

/* Pushes in flight at once. Much lower and the wall clock is spent waiting on
   round trips; much higher and we open hundreds of TLS connections in one
   breath and the push services start shedding us. */
const SEND_CHUNK = 50;

/* Stop starting new chunks past this. A partly delivered broadcast is the
   correct failure mode: 470 buzzed phones beats an exception that delivered
   nothing, so we log the remainder instead of throwing. */
const BUDGET_MS = 45_000;

/* allSettled waits for the whole chunk, so the slowest endpoint sets the pace.
   One device wedged behind a dead push gateway must not spend the budget. */
const SEND_TIMEOUT_MS = 8_000;

/* Same shape on both paths, so one payload builder serves both. */
const NOTIF_SELECT =
  'id, kind, meta, post_id, user_id, actor:profiles!actor_id(name), post:posts(body)';

type NotifRow = {
  id: string;
  kind: string;
  meta: string | null;
  post_id: string | null;
  user_id: string;
  actor: unknown;
  post: unknown;
};

type Sub = { id: string; endpoint: string; p256dh: string; auth_key: string };

function line(kind: string, meta: string, actor: string): string {
  switch (kind) {
    case 'reaction': {
      const label = REACTION_LABELS[meta] || meta;
      return `${actor} reacted ${label ? `“${label}”` : ''} to your post`;
    }
    case 'comment': return `${actor} commented on your post`;
    case 'check':   return `${actor} is checking your pledge — show us`;
    /* Deliberately not "+1 realness": a verdict cast while the clock still
       runs is a running tally worth zero. Only the deadline moves the score. */
    case 'verdict': return meta === '-1'
      ? `${actor} judged your proof: Not it — counted when the clock stops`
      : `${actor} judged your proof: Real — counted when the clock stops`;
    case 'proof':   return `${actor} added proof to a pledge you’re checking — judge it`;
    case 'lapse':   return `Your pledge lapsed with no proof — −${LAPSE_PENALTY} realness`;
    /* meta carries 'post' or 'comment' — where the @ was typed. */
    case 'mention': return meta === 'comment'
      ? `${actor} mentioned you in a comment`
      : `${actor} mentioned you in a post`;
    case 'everyone': return meta === 'comment'
      ? `${actor} called the room into a comment — @everyone`
      : `${actor} called the whole room in — @everyone`;
    /* The only push that reports realness actually moving. meta is the delta. */
    case 'settled': {
      const d = Number(meta || 0);
      if (d === 0) return 'Your pledge concluded. The circle stayed quiet — no points either way.';
      return d > 0
        ? `Your pledge concluded: the circle ruled real — +${d} realness`
        : `Your pledge concluded: the circle ruled not it — ${d} realness`;
    }
    default:        return 'The circle acted on you.';
  }
}

/* An @everyone is the room being called, not a personal tap on the shoulder,
   and a member deciding whether to unlock deserves to know which. The body
   already ends in "@everyone", but lock screens truncate the END of the body —
   so it goes in the title too, where it survives. The repetition is the point. */
function titleFor(kind: string): string {
  return kind === 'everyone' ? 'Closed Circle · @everyone' : 'Closed Circle';
}

/* 'settled' is the moment realness actually lands, so it rides with the other
   two that carry consequence rather than chatter. A mention is chatter. */
function urgencyFor(kind: string): 'high' | 'normal' {
  return ['lapse', 'check', 'settled'].includes(kind) ? 'high' : 'normal';
}

function buildPayload(n: NotifRow): string {
  const actor = (n.actor as { name?: string } | null)?.name ?? 'Someone';
  const body = (n.post as { body?: string } | null)?.body ?? '';

  return JSON.stringify({
    title: titleFor(n.kind),
    body: line(n.kind, n.meta ?? '', actor),
    // The post, never the profile. A notification about a comment that opens
    // someone's bio is the bug we already fixed once in the web app.
    url: n.post_id ? `/p/${n.post_id}` : '/notifications',
    tag: n.post_id ? `post-${n.post_id}` : `n-${n.id}`,
    kind: n.kind,
    excerpt: body.slice(0, 90),
  });
}

function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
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

/* One push. `timeoutMs` is passed only by the batch path: on a single
   notification nothing is queued behind the send, so the unbounded call this
   function has always made stands. */
function sendOne(sub: Sub, payload: string, urgency: 'high' | 'normal', timeoutMs?: number) {
  const opts: Record<string, unknown> = { TTL: 3600, urgency };
  if (timeoutMs) opts.timeout = timeoutMs;

  const attempt = webpush.sendNotification(
    { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_key } },
    payload,
    opts,
  );
  if (!timeoutMs) return attempt;

  /* web-push takes a `timeout`, but this runs through Deno's node compat shim
     and we do not get to assume it is honoured — this timer is the real
     guarantee. Losing the race carries no statusCode, so a slow endpoint is
     never mistaken for a dead one: nothing gets tombstoned, and the next
     notification tries the device again. */
  let timer: number | undefined;
  const giveUp = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`timed out after ${timeoutMs}ms`)),
      timeoutMs + 500,
    );
  });
  return Promise.race([attempt, giveUp]).finally(() => clearTimeout(timer));
}

/* 404/410 means the browser threw the subscription away. Tombstone it so we
   stop paying for a device that no longer exists. Chunked for the same reason
   the lookups are: a mass expiry should not build an unsendable URL. */
async function retire(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const failed_at = new Date().toISOString();
  for (const part of chunk(ids, ID_CHUNK)) {
    await db.from('push_subscriptions').update({ failed_at }).in('id', part);
  }
}

function isDead(reason: unknown): boolean {
  return [404, 410].includes((reason as { statusCode?: number } | null)?.statusCode ?? 0);
}

/* ---------- one notification, one member ---------- */
async function sendSingle(notificationId: string): Promise<Response> {
  const { data: n, error } = await db
    .from('notifications')
    .select(NOTIF_SELECT)
    .eq('id', notificationId)
    .single();
  if (error || !n) return new Response('not found', { status: 404 });

  const row = n as unknown as NotifRow;
  const payload = buildPayload(row);

  const { data: subs } = await db
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth_key')
    .eq('user_id', row.user_id)
    .is('failed_at', null);

  if (!subs?.length) return Response.json({ sent: 0 });

  const urgency = urgencyFor(row.kind);
  const results = await Promise.allSettled(
    (subs as Sub[]).map((s) => sendOne(s, payload, urgency)),
  );

  const dead: string[] = [];
  results.forEach((r, i) => {
    if (r.status === 'rejected' && isDead(r.reason)) dead.push(subs[i].id);
  });
  await retire(dead);

  return Response.json({
    sent: results.filter((r) => r.status === 'fulfilled').length,
    retired: dead.length,
  });
}

/* ---------- one blast, every seat, one invocation ---------- */
async function sendBatch(batchId: string): Promise<Response> {
  /* Every row in a blast shares kind, actor and post — fan_mentions() writes
     them in a single insert — so one row carries everything the sentence needs.
     Selecting the embedded post body once per recipient instead would drag the
     same 2 KB across the wire 500 times for no new information. */
  const { data: head, error } = await db
    .from('notifications')
    .select(NOTIF_SELECT)
    .eq('batch_id', batchId)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  // The post was deleted between the insert and this call. Nothing to say.
  if (!head) return Response.json({ batch: batchId, recipients: 0, sent: 0 });

  /* The room is capped at 500 seats, so a blast is at most 499 rows — one page,
     no cursor. If the cap ever lifts, this is the query that needs paging. */
  const { data: rows, error: rowsErr } = await db
    .from('notifications')
    .select('user_id')
    .eq('batch_id', batchId);
  if (rowsErr) throw rowsErr;

  const recipients = [...new Set((rows ?? []).map((r) => r.user_id as string))];
  if (!recipients.length) return Response.json({ batch: batchId, recipients: 0, sent: 0 });

  const row = head as unknown as NotifRow;
  /* Built once. Identical for all 500 — the sentence is about the actor and the
     post, never about who is reading it. */
  const payload = buildPayload(row);

  /* Every device for every recipient, in as few round trips as URL length
     allows. A failed chunk costs those members their push but must not cost the
     rest of the room theirs, so we log it and send to whoever we did resolve. */
  const lookups = await Promise.all(
    chunk(recipients, ID_CHUNK).map((part) =>
      db.from('push_subscriptions')
        .select('id, endpoint, p256dh, auth_key')
        .in('user_id', part)
        .is('failed_at', null)),
  );
  const missed = lookups.filter((l) => l.error).length;
  if (missed) {
    console.error(`push batch ${batchId}: ${missed}/${lookups.length} subscription lookups failed`);
  }
  const subs = lookups.flatMap((l) => (l.data ?? []) as Sub[]);
  if (!subs.length) return Response.json({ batch: batchId, recipients: recipients.length, sent: 0 });

  const urgency = urgencyFor(row.kind);
  const started = Date.now();
  const dead: string[] = [];
  let sent = 0;
  let skipped = 0;

  for (const part of chunk(subs, SEND_CHUNK)) {
    /* Out of budget. Drop the remainder loudly rather than throwing: the pushes
       already sent cannot be unsent, and an exception here would only make
       pg_net record a failure over work that mostly succeeded. */
    if (Date.now() - started > BUDGET_MS) { skipped += part.length; continue; }

    const results = await Promise.allSettled(
      part.map((s) => sendOne(s, payload, urgency, SEND_TIMEOUT_MS)),
    );
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') sent++;
      else if (isDead(r.reason)) dead.push(part[i].id);
    });
  }

  if (skipped) {
    console.error(`push batch ${batchId}: ${BUDGET_MS}ms budget spent, ${skipped} device(s) unsent`);
  }
  // One bulk tombstone for the whole blast, not one per dead endpoint.
  await retire(dead);

  console.log(
    `push batch ${batchId}: ${row.kind} → ${recipients.length} members, ` +
    `${subs.length} devices, ${sent} sent, ${dead.length} retired, ${skipped} skipped, ` +
    `${Date.now() - started}ms`,
  );

  return Response.json({
    batch: batchId,
    recipients: recipients.length,
    devices: subs.length,
    sent,
    retired: dead.length,
    skipped,
  });
}

/* Constant-time compare so the key cannot be recovered a byte at a time by
   timing the responses. Length is compared first and short-circuits, which
   leaks only the length — that is public information about a JWT anyway. */
function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  try {
    /* This function is deployed --no-verify-jwt, because its only legitimate
       caller is Postgres over pg_net, which presents the service-role key
       rather than a user JWT. Without the check below that means the endpoint
       is an UNAUTHENTICATED remote trigger: anyone who learns a batch_id can
       POST it and re-fan an @everyone to every member's devices, as often as
       they like, straight past the 24h cooldown. push_fanout() and
       fan_mentions() both already send `Authorization: Bearer <service_key>`,
       so requiring it costs nothing and closes the door. */
    const bearer = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!bearer) return new Response('not for you', { status: 401 });

    /* Two accepted secrets, on purpose. The env key is the fast path, but the
       callers actually send private.push_config.service_key — a value an
       operator set by hand at setup and which nothing has ever forced to equal
       this env var. Comparing against only one of them would mean a mismatched
       config silently kills EVERY push, including the kinds that work today,
       and it would look like this auth check was the bug. So: accept either,
       and consult the table only when the cheap comparison fails. */
    let authorised = sameSecret(bearer, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    if (!authorised) {
      const { data: cfg } = await db
        .schema('private').from('push_config').select('service_key').eq('id', 1).maybeSingle();
      authorised = !!cfg?.service_key && sameSecret(bearer, cfg.service_key);
    }
    if (!authorised) return new Response('not for you', { status: 401 });

    const { notification_id, batch_id } = await req.json();

    /* Exactly one arrives. notification_id is tried first so the path carrying
       every other kind in the app is untouched by the batch branch existing. */
    if (notification_id) return await sendSingle(notification_id);
    if (batch_id) return await sendBatch(batch_id);
    return new Response('no notification_id or batch_id', { status: 400 });
  } catch (e) {
    return new Response(`push failed: ${e instanceof Error ? e.message : e}`, { status: 500 });
  }
});
