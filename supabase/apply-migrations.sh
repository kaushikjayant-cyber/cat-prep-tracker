#!/usr/bin/env bash
# Applies the forward migrations 0001..0004 in order with psql. No secrets live in this file:
# pass the connection string in the environment.
#   DATABASE_URL='postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres' supabase/apply-migrations.sh
# Local stack: DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres
# All migrations are idempotent, so re-running is safe. The .down.sql files are never applied here.
set -euo pipefail

: "${DATABASE_URL:?set DATABASE_URL to the Postgres connection string}"

dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/migrations"

for f in 0001_init.sql 0002_push.sql 0003_cron.sql 0004_leaderboard.sql; do
  echo "applying $f"
  psql "$DATABASE_URL" --set ON_ERROR_STOP=1 --single-transaction --quiet --file "$dir/$f"
done
echo "done"
