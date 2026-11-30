# Website activity for the Safar CRM

The booking site sends website activity to Safar's **Website** page (see `safarcrm/deploy/WEBSITE-ACTIVITY.md`):

| Activity | When it is sent | Contact shown in Safar |
| --- | --- | --- |
| Max AI chat | About 2 minutes after the latest turn (one snapshot per chat, updated as it continues) | Account email/phone if signed in; otherwise "Website visitor" |
| Enquiry | When an enquiry is saved | Contact entered on the enquiry |
| Left at price review | 45 minutes after a signed-in customer's last fare/room review with no order | Account email/phone |
| Payment not completed | 45 minutes after a payment order with no captured payment | Contact entered at checkout |
| Booking | On booking confirmed/cancelled/review required, payment captured, cancellation requested, refund updated | Account or checkout contact |

Anonymous visitors who only search are not sent: there is nobody to follow up.

## Privacy

- The chat panel says chats are saved and shared with the travel desk. The privacy policy (effective 30 November 2026) describes Max AI chats, unfinished bookings and CRM sharing.
- Transcripts hold only what the visitor typed and the visible replies: no tool calls, supplier responses or prices from tools. Messages blocked as sensitive (passwords, OTPs, card numbers) are never saved or sent.
- Transcripts are sealed with `TRAVELLER_ENCRYPTION_KEY` in `max_ai_conversations` and deleted after 12 months by the activity worker.
- `MAX_AI_SAVE_CHATS=false` stops saving chats. Remove the chat notice too if you do that.

## Configuration

Migration `036-website-activity` (run `npm run db:migrate`). Then, only after Safar staging is ready:

```dotenv
SAFAR_ACTIVITY_URL=https://SAFAR_DOMAIN/api/integrations/maxtravel/activity
SAFAR_ACTIVITY_KEY_ID=activity-1
SAFAR_ACTIVITY_SIGNING_KEY=SEPARATE_RANDOM_SECRET_AT_LEAST_32_CHARACTERS
SAFAR_ACTIVITY_MODE=test   # live only after the live rollout is approved
```

Start the sender: `docker compose --env-file .env.production -f compose.production.yaml --profile activity up -d activity-worker`. The site itself does not need these settings: chats are saved either way, and activity is queued only while the sender is configured.

When first switched on, the worker sends booking events, enquiries and unfinished checkouts from the last 3 days only. Older history is not backfilled.

## Test copy for Safar staging

`deploy/start-activity-test.sh` (run on Apex as root) builds this branch into an isolated booking copy, `max-travel-activity`:
- its own database, Mailpit, booking worker and activity worker;
- reachable only through an SSH tunnel on `127.0.0.1:44108` (Mailpit on `49025`);
- it sends to the Safar staging copy, reading its address from `/root/safar-staging-domain` and its key from the staging settings;
- it refuses to run against `crm.maxtravel.in`.

The live booking app, its database and the live CRM are not touched. Re-run the script to rebuild from the latest branch commit.

## Delivery

Each snapshot is a row in `safar_activity` with a revision. A newer snapshot of the same chat or booking supersedes an unsent older one. Events are signed exactly like the enquiry integration (HMAC-SHA256 over `timestamp.eventId.body`, `X-MaxTravel-*` headers). Safar stores each event ID once, so retries after timeouts are safe; it acknowledges with `{accepted, receiver:"safar", eventId, recordId, environment}`, and anything else is retried with backoff (12 attempts).

This replaces the need to deploy the held Safar enquiry branch (`codex/max-ai-enquiries-staging`): enquiries arrive through this activity stream. Do not run both the enquiry worker and this worker against the same Safar.
