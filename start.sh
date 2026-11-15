#!/usr/bin/env bash
# Starts Masjid Calendar locally on port 3038 (Forge Portal launches this).
set -euo pipefail
cd "$(dirname "$0")"
PORT="${PORT:-3038}"

[ -d node_modules ] || npm install

# Local Supabase (database + auth) if the CLI and Docker are available and the
# app is pointed at it. A hosted project needs nothing started here.
if grep -q "127.0.0.1:55421" .env.local 2>/dev/null && command -v supabase >/dev/null && docker info >/dev/null 2>&1; then
  supabase status >/dev/null 2>&1 || supabase start -x vector,logflare,imgproxy,edge-runtime,realtime,storage-api,studio,postgres-meta,supavisor
fi

exec npx next dev -p "$PORT"
