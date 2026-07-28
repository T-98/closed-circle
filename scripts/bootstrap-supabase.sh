#!/usr/bin/env bash
# ============================================================
# Closed Circle — one-shot Supabase bootstrap
# Creates the project, applies the schema, writes .env.local.
# Run from the repo root:  bash scripts/bootstrap-supabase.sh
# Needs: supabase CLI (brew install supabase/tap/supabase), python3
# ============================================================
set -euo pipefail
cd "$(dirname "$0")/.."

NAME="closed-circle"

command -v supabase >/dev/null || { echo "Install the CLI first: brew install supabase/tap/supabase"; exit 1; }

echo "→ checking auth…"
supabase projects list >/dev/null 2>&1 || supabase login

# Reuse an existing project of the same name, else create one.
ref_of() {
  supabase projects list -o json 2>/dev/null | python3 -c '
import json,sys
try: rows=json.load(sys.stdin)
except Exception: sys.exit(0)
for r in rows:
    if r.get("name")=="'"$NAME"'":
        print(r.get("ref") or r.get("id") or ""); break'
}

REF="$(ref_of || true)"
PW_FILE=".supabase-db-password"

if [ -z "$REF" ]; then
  PW="$(openssl rand -base64 18 | tr -d '/+=')"
  echo "$PW" > "$PW_FILE" && chmod 600 "$PW_FILE"
  echo "→ creating project '$NAME' (pick your org + region when prompted)…"
  supabase projects create "$NAME" --db-password "$PW"
  REF="$(ref_of)"
  [ -n "$REF" ] || { echo "Could not find the new project ref; run 'supabase projects list' and re-run."; exit 1; }
  echo "→ project ref: $REF  (db password saved to $PW_FILE — keep it, gitignore has it covered)"
else
  echo "→ found existing project '$NAME' ($REF)"
  [ -f "$PW_FILE" ] && PW="$(cat "$PW_FILE")" || { read -r -s -p "DB password for $NAME: " PW; echo; }
fi

echo "→ waiting for the database to come up…"
for i in $(seq 1 36); do
  STATUS="$(supabase projects list -o json | python3 -c '
import json,sys
for r in json.load(sys.stdin):
    if (r.get("ref") or r.get("id"))=="'"$REF"'": print(r.get("status","")); break' || true)"
  case "$STATUS" in *HEALTHY*|*ACTIVE*) break;; esac
  sleep 5
done

echo "→ linking + applying schema (supabase/migrations)…"
supabase link --project-ref "$REF" -p "$PW"
supabase db push -p "$PW"

echo "→ fetching API keys…"
ANON="$(supabase projects api-keys --project-ref "$REF" -o json | python3 -c '
import json,sys
for k in json.load(sys.stdin):
    if k.get("name") in ("anon","anon key","publishable") or k.get("id")=="anon":
        print(k.get("api_key") or k.get("apiKey") or ""); break')"

cat > .env.local <<ENV
NEXT_PUBLIC_SUPABASE_URL=https://$REF.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=$ANON
ENV

echo
echo "============================================================"
echo "✓ project:  $NAME ($REF)"
echo "✓ schema:   applied (tables, claim_seat, realness, RLS, storage)"
echo "✓ invites:  CIRCLE-0001 … CIRCLE-0005 seeded"
echo "✓ env:      .env.local written — 'npm run dev' now runs live"
echo
echo "Manual (dashboard) steps left:"
echo "  1. Auth → URL Configuration: add http://localhost:3000 (+ prod URL)"
echo "  2. Auth → Providers: enable Google / LinkedIn (Apple + X when ready)"
echo "============================================================"
