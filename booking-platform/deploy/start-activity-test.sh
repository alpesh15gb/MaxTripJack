#!/usr/bin/env bash
# Isolated booking copy that sends website activity to the Safar STAGING CRM.
# Its own database, app, Mailpit, booking worker and activity worker; reachable only through an SSH tunnel.
# It never touches the live booking app, its database or the live CRM.
#   bash deploy/start-activity-test.sh            (run on Apex as root, from any folder)
# Re-run to rebuild from the latest branch commit; the private configuration and database are reused.
set +x
set -euo pipefail
umask 077

branch=codex/website-activity
project=max-travel-activity
state="/root/$project"
src=/opt/max-travel-activity-src
live_repo=/opt/max-travel-booking
source_app=max-travel-booking-app-1
staging=/opt/safar-staging
app_port=44108
mail_port=49025

[[ $EUID == 0 ]] || { echo 'Run on Apex as root.' >&2; exit 1; }
exec 9>"$state.lock"; flock -n 9

# 1. Source: a separate worktree of the branch. The live checkout's files are not changed.
git -C "$live_repo" fetch -q origin "$branch"
fetched=$(git -C "$live_repo" rev-parse FETCH_HEAD)
(
  umask 022
  if [[ -d $src ]]; then git -C "$src" checkout -q --detach "$fetched"
  else git -C "$live_repo" worktree add -q --detach "$src" "$fetched"; fi
)
revision=$(git -C "$src" rev-parse HEAD); short=${revision:0:7}
[[ $revision == "$fetched" ]] || { echo 'The test source is not at the fetched commit.' >&2; exit 1; }
image="max-travel-booking:activity-$short"
echo "• Building $image from $branch"
(umask 022; docker build -q -t "$image" --label "org.opencontainers.image.revision=$revision" "$src/booking-platform" >/dev/null)

# 2. Safar STAGING address and signing key, read from the staging copy on this server.
domain=$(cat /root/safar-staging-domain)
[[ $domain != *crm.maxtravel.in* && -n $domain ]] || { echo 'Refusing: the CRM address is not the staging copy.' >&2; exit 1; }
grep -qx 'DB_CONTAINER=staging-supabase-db' "$staging/deploy/instance.env" || { echo 'Refusing: Safar staging not found.' >&2; exit 1; }
keys=$(sed -n 's/^SAFAR_WEBSITE_ACTIVITY_SIGNING_KEYS=//p' "$staging/deploy/.env.production")
signing_key=$(printf '%s' "$keys" | docker run --rm -i node:24-alpine node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const k=JSON.parse(s)["activity-1"];if(!k||k.length<32)process.exit(1);process.stdout.write(k)})') \
  || { echo 'Refusing: Safar staging has no activity-1 signing key.' >&2; exit 1; }

# 3. Private configuration, written once.
if [[ ! -d $state ]]; then
  for port in $app_port $mail_port; do
    if ss -Hltn "sport = :$port" | grep -q .; then echo "Port $port is in use." >&2; exit 1; fi
  done
  [[ $(docker inspect --type container --format '{{index .Config.Labels "com.docker.compose.project"}} {{index .Config.Labels "com.docker.compose.service"}}' "$source_app") == 'max-travel-booking app' ]] \
    || { echo 'The credential source must be the existing booking app container.' >&2; exit 1; }
  tmp=$(mktemp -d "$state.XXXXXXXX")
  trap 'rm -rf -- "$tmp"' EXIT
  # Only the supplier keys, the Razorpay TEST key and the Max AI provider settings are copied.
  docker exec -i "$source_app" node - >"$tmp/runtime.env" <<'NODE'
const need = ['TRIPJACK_FLIGHT_API_KEY', 'TRIPJACK_HOTEL_API_KEY', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'];
const optional = ['MAX_AI_BASE_URL', 'MAX_AI_API_KEY', 'MAX_AI_MODEL'];
const bad = v => !v || /[\x00-\x1f\x7f]/.test(v);
if (need.some(k => bad(process.env[k]?.trim())) || !/^rzp_test_[A-Za-z0-9]+$/.test(process.env.RAZORPAY_KEY_ID?.trim() ?? '')) {
  console.error('Both TripJack keys and a Razorpay TEST key and secret must be configured.'); process.exit(1);
}
for (const k of need) console.log(`${k}=${process.env[k].trim()}`);
const ai = process.env.MAX_AI_ENABLED === 'true' && optional.slice(0, 2).every(k => !bad(process.env[k]?.trim()));
for (const k of optional) if (ai && !bad(process.env[k]?.trim())) console.log(`${k}=${process.env[k].trim()}`);
console.log(`MAX_AI_ENABLED=${ai}`);
NODE
  owner_password=$(openssl rand -hex 32); runtime_password=$(openssl rand -hex 32); auth_secret=$(openssl rand -hex 32)
  cat >>"$tmp/runtime.env" <<ENV
DATABASE_URL=postgresql://maxtravel_app:$runtime_password@postgres:5432/booking_activity
BETTER_AUTH_URL=http://127.0.0.1:$app_port
BETTER_AUTH_SECRET=$auth_secret
TRAVELLER_ENCRYPTION_KEY=$(openssl rand -hex 32)
MAX_AI_CONVERSATION_SECRET=$(openssl rand -hex 32)
MAX_AI_SAVE_CHATS=true
PAYMENT_PROVIDER=RAZORPAY
SMTP_HOST=mailpit
SMTP_PORT=1025
SMTP_SECURE=false
MAIL_FROM=Max Travel activity test <noreply@example.test>
SEO_INDEXING_ENABLED=false
SEARCH_PREWARM_ENABLED=false
GUEST_CHECKOUT_ENABLED=false
ENV
  cat >"$tmp/postgres.env" <<ENV
POSTGRES_DB=booking_activity
POSTGRES_USER=activity_owner
POSTGRES_PASSWORD=$owner_password
ENV
  cat >"$tmp/migration.env" <<ENV
MIGRATION_DATABASE_URL=postgresql://activity_owner:$owner_password@postgres:5432/booking_activity
RUNTIME_DATABASE_PASSWORD=$runtime_password
BETTER_AUTH_URL=http://127.0.0.1:$app_port
BETTER_AUTH_SECRET=$auth_secret
ENV
  mv -T -- "$tmp" "$state"; trap - EXIT
fi

# Services (no secrets here), rewritten on every run so changes reach an existing copy.
cat >"$state/compose.yaml" <<YAML
x-booking: &booking
  image: \${IMAGE:?}
  pull_policy: never
  read_only: true
  cap_drop: [ALL]
  security_opt: [no-new-privileges:true]
  tmpfs:
    - /tmp
    - /app/.next/cache:uid=10001,gid=10001,mode=0700
  env_file:
    - path: runtime.env
      format: raw
    - path: activity.env
      format: raw
services:
  postgres:
    image: postgres:17-alpine
    env_file:
      - path: postgres.env
        format: raw
    volumes: [database:/var/lib/postgresql/data]
    healthcheck:
      test: [CMD, pg_isready, -h, 127.0.0.1, -U, activity_owner, -d, booking_activity]
      interval: 3s
      timeout: 3s
      retries: 25
  mailpit:
    image: ghcr.io/axllent/mailpit:v1.34.0@sha256:23a2ef85bc50853ab3093645d1d64679afd8887e89da5e48a88940c172591a4e
    ports: ['127.0.0.1:$mail_port:8025']
  migration:
    <<: *booking
    profiles: [setup]
    env_file:
      - path: migration.env
        format: raw
  app:
    <<: *booking
    restart: unless-stopped
    ports: ['127.0.0.1:$app_port:3000']
    # Max AI's provider runs on this server, as for the live app.
    extra_hosts: ['host.docker.internal:host-gateway']
    healthcheck:
      test: [CMD, node, -e, "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
      interval: 3s
      timeout: 3s
      retries: 20
  booking-worker:
    <<: *booking
    restart: unless-stopped
    command: [node, --conditions=react-server, --import, ./scripts/standalone-server.mjs, dist/booking-worker.mjs]
  activity-worker:
    <<: *booking
    restart: unless-stopped
    command: [node, --conditions=react-server, --import, ./scripts/standalone-server.mjs, dist/activity-worker.mjs]
volumes:
  database:
YAML

# 4. Sender settings (refreshed on every run) and the image to run.
cat >"$state/activity.env" <<ENV
SAFAR_ACTIVITY_URL=https://$domain/api/integrations/maxtravel/activity
SAFAR_ACTIVITY_KEY_ID=activity-1
SAFAR_ACTIVITY_SIGNING_KEY=$signing_key
SAFAR_ACTIVITY_MODE=test
ENV
printf 'IMAGE=%s\n' "$image" >"$state/compose.env"

compose=(docker compose --project-name "$project" --project-directory "$state" --env-file "$state/compose.env" -f "$state/compose.yaml")
"${compose[@]}" config --quiet
"${compose[@]}" up -d --wait --wait-timeout 90 postgres mailpit
"${compose[@]}" run --rm --no-deps -T --interactive=false migration node scripts/migrate.mjs
"${compose[@]}" run --rm --no-deps -T --interactive=false migration node --conditions=react-server --import ./scripts/standalone-server.mjs dist/migrate-auth.mjs
"${compose[@]}" run --rm --no-deps -T --interactive=false migration node scripts/provision-runtime-role.mjs
"${compose[@]}" up -d --no-deps --wait --wait-timeout 90 --force-recreate app
"${compose[@]}" up -d --no-deps --force-recreate booking-worker activity-worker

# 5. Checks: the sender reaches Safar staging (an unsigned request must be refused with 401).
"${compose[@]}" exec -T app node -e '
fetch(process.env.SAFAR_ACTIVITY_URL, {method: "POST", headers: {"content-type": "application/json"}, body: "{}"})
  .then(r => { console.log(`Safar staging reachable from the test copy: HTTP ${r.status} (401 expected)`); process.exit(r.status === 401 ? 0 : 1); })
  .catch(e => { console.error(`Safar staging NOT reachable: ${e.cause?.code || e.message}`); process.exit(1); })' </dev/null
grep -q '^MAX_AI_ENABLED=true' "$state/runtime.env" && echo 'Max AI: on' || echo 'Max AI: off (the live app has no Max AI provider configured)'
echo "Running $short:"; "${compose[@]}" ps --status running --format '  {{.Service}}'
echo "Open through the SSH tunnel: http://127.0.0.1:$app_port  (mail: http://127.0.0.1:$mail_port)"
