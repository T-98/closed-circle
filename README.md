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
3. Copy `.env.example` → `.env.local` and fill in from **Project Settings → API**:

   ```
   NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
   ```

4. **Authentication → URL Configuration**: set Site URL to your domain and add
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
expiry. Before it expires, you must deliver **proof** (text and/or image).
Anyone in the circle can run a **realness check** on an open pledge — a public
"show us" that appears on the card. Once proof lands, members judge it:
**Real** (+1 realness to you) or **Not it** (−1). No proof before expiry means
the pledge **lapses** and drains **−5 realness**, automatically.

Realness is the profile stat — the circle's equivalent of GitHub stars, except
you can't farm it; you can only *do the thing*. Its icon is a notched seal
around a heartbeat. And yes, realness goes negative. That state has a name on
your profile: **pre-revenue**.

Mechanics, enforced in Postgres, not vibes:

- Verdicts move the author's score via triggers; you can't verify your own pledge.
- Proof can be added once, only to your own pledge, only before the deadline —
  a trigger makes posts otherwise immutable.
- `settle_pledges()` (called on feed load) lapses overdue pledges and applies
  the drain exactly once, idempotently.

## Product rules encoded in the schema

- **500 seats, enforced in Postgres**, not in the UI. `claim_seat` takes an advisory
  lock, so two people can't be handed seat 500 at the same moment.
- **Invites are single-use** and unreadable from the client. The RPC is the only door.
- **The room is private by RLS**: no seat, no reads. Not "hidden in the UI" — denied
  by the database.
- Posts cap at 2,000 chars, comments at 600, one level of replies. Lean is a feature.
