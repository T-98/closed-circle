# Closed Circle

An invite-only social network for founders. 500 seats. Text and images, comment
threads, and four reactions that mean something: **Respect · Real · Felt this · Ship it**.

Same design language as [divyanshkhare.com](https://divyanshkhare.com), end to end:
dark, Geist, hairline borders, schematic graphics, ⌘K everywhere.

## Run it right now (demo mode)

```bash
npm install
npm run dev
```

With no env vars set, the app runs in **demo mode**: any sign-in button seats you in a
seeded circle (posts, threads, reactions all work; data persists in your browser).
Use any invite code at the door. This is the full UI with zero setup.

## Go live (Supabase)

1. Create a project at [supabase.com](https://supabase.com) (free tier is fine for 500 users).
2. SQL Editor → paste and run `supabase/schema.sql`. This creates the tables, the
   `claim_seat` RPC (single-use invites + hard 500-seat cap, serialized with an
   advisory lock), row-level security (only seated members can read the room),
   the public `images` storage bucket, and five starter invite codes
   (`CIRCLE-0001` … `CIRCLE-0005`).
3. SQL Editor → run every file in `supabase/migrations/` **in filename order**.
   `schema.sql` above is only the first few migrations rolled up; everything
   since — member invites, honest door errors, web push, leaving the circle, and
   polls + the proof log + deadline settlement — lives only in `migrations/`.
   Skip this and the app will start but pledges, polls and invites will fail
   against a schema that doesn't have their tables. Every migration is
   idempotent, so re-running one is safe.
4. Copy `.env.example` → `.env.local` and fill in from **Project Settings → API**:

   ```
   NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
   ```

5. **Authentication → URL Configuration**: set Site URL to your domain and add
   `http://localhost:3000` to Additional Redirect URLs while developing.

### Social auth providers

Enable each under **Authentication → Providers**. All four use the callback URL
Supabase shows you (`https://xxxx.supabase.co/auth/v1/callback`).

| Provider | Where to register | Notes |
|---|---|---|
| Google | [console.cloud.google.com](https://console.cloud.google.com) → OAuth client (Web) | Free. Add the callback URL as an authorized redirect URI. |
| Apple | [developer.apple.com](https://developer.apple.com) → Services ID + key | Requires the $99/yr Apple Developer Program. Supabase docs cover the Services ID + private-key setup. |
| X (Twitter) | [developer.x.com](https://developer.x.com) → app with OAuth 2.0 | Free tier works for login. Enable OAuth 2.0 with the callback URL. Supabase provider name: `twitter`. |
| LinkedIn | [linkedin.com/developers](https://www.linkedin.com/developers) → app → "Sign In with LinkedIn using OpenID Connect" | Free. Supabase provider name: `linkedin_oidc`. |

Ship with Google + LinkedIn first if you want to launch today; Apple and X can be
enabled later without code changes (the buttons already exist).

### Invites

Mint more codes as members join:

```sql
insert into invites (code, created_by) values ('CIRCLE-A7F2', '<member-uuid>');
```

Each code seats exactly one person. `claim_seat` refuses reused codes and seat 501.

## Deploy

Push to GitHub → import on [vercel.com/new](https://vercel.com/new) → add the two
env vars → Deploy. Then set the Vercel URL as the Site URL in Supabase auth settings.

## Map

```
app/
  page.tsx            landing: manifesto, seat meter, social auth
  onboarding/         the door: invite code -> seat claim (gate-log UI)
  feed/               composer + feed + threads + reactions
  u/[handle]/         profiles: cover, pfp, headline, bio, posts; edit-own
components/           AppNav, Composer, PostCard, Palette (⌘K), Icon set
lib/
  data.ts             one data API; demo store or Supabase underneath
  demo.ts             seeded circle for demo mode
  supabase/client.ts  browser client (PKCE)
supabase/schema.sql   tables, claim_seat RPC, RLS, storage, seed invites
public/assets/        logo, hero art, icons, avatars, covers — house style
```

## Realness — the accountability engine

The second post type is a **pledge**: say what you'll do in public and set an
expiry. Before it expires, you must deliver **proof** — and proof is a *log*,
not a single receipt. Every upload is appended and stamped, server-side, with
the day of the pledge window it landed on ("Day 3 · Jul 30"), so a pledge about
doing the thing *every day* reads as the log it actually is. Several images can
share a day. Anyone in the circle can run a **realness check** on an open
pledge — a public "show us" that appears on the card.

Members judge the proof **Real** or **Not it** — but a verdict is a **tally,
not a score**. While the clock runs, the card shows the running signal and the
author earns *nothing*. The deadline is the only thing that concludes a pledge:
when it passes, the pledge **settles** once and the summed verdicts land on the
author's realness in a single move. No proof before expiry means the pledge
**lapses** and drains **−5 realness**, automatically.

This is deliberate. A pledge that awards points the moment one person says
"real" looks finished on day one, which is exactly wrong for a pledge that was
about showing up daily. Nothing is final until the clock stops.

Realness is the profile stat — the circle's equivalent of GitHub stars, except
you can't farm it; you can only *do the thing*. Its icon is a notched seal
around a heartbeat. And yes, realness goes negative. That state has a name on
your profile: **pre-revenue**.

Mechanics, enforced in Postgres, not vibes:

- Verdicts are *recorded* by triggers and move nothing; you can't verify your own
  pledge, and the verdict book closes the moment the pledge settles.
- `profiles.realness` has exactly **one** writer for pledges: `settle_pledges()`.
  Nothing else touches the score, so the total can't drift or double-count.
- `settle_pledges()` (called on feed load) does both halves of the conclusion,
  each guarded in its own `UPDATE ... WHERE` so it is idempotent and safe under
  concurrent callers: it lapses overdue pledges with no proof (−5), and settles
  overdue pledges that *have* proof by applying their summed verdicts once.
- Proof is append-only in `pledge_proofs`, written only by `add_proof_entry()` —
  your own pledge, before the deadline, `day_index` and `day_date` computed
  server-side so the day tag can't be spoofed. A trigger keeps posts otherwise
  immutable, and the legacy single-proof columns are back-filled into the log so
  pledges made before this change keep their receipts.

The third post type is a **poll**: a question plus 2–6 options and an optional
close time. One vote per member, changeable while the poll is live and frozen
after it closes. Options are written only by `create_poll()` — you can't bolt a
new option onto a poll people have already voted in.

## Product rules encoded in the schema

- **500 seats, enforced in Postgres**, not in the UI. `claim_seat` takes an advisory
  lock, so two people can't be handed seat 500 at the same moment.
- **Invites are single-use** and unreadable from the client. The RPC is the only door.
- **The room is private by RLS**: no seat, no reads. Not "hidden in the UI" — denied
  by the database.
- Posts cap at 2,000 chars, comments at 600, one level of replies.
