import {createHash, randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {z} from 'zod';
import {seal, unseal} from './vault';
import {customerEmail, normalizeWhatsAppPhone} from './customer-identity';

/** Website activity for the Safar CRM. One signed event per snapshot; Safar keeps
 * the highest revision per (kind, subject). Nothing here affects bookings. */

type Db = Pick<PoolClient, 'query'>;
type Obj = Record<string, unknown>;
const obj = (value: unknown): Obj => value && typeof value === 'object' && !Array.isArray(value) ? value as Obj : {};
const text = (value: unknown, max = 200) => typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;
const count = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 50 ? value : undefined;

export const ACTIVITY_KINDS = ['chat', 'enquiry', 'checkout_abandoned', 'payment_incomplete', 'booking'] as const;
export type ActivityKind = typeof ACTIVITY_KINDS[number];
export type ActivityContact = {name?: string; email?: string; phone?: string; emailVerified: boolean; phoneVerified: boolean};
export type ActivityPayload = {kind: ActivityKind; subjectId: string; occurredAt: string; visitor: {id: string; signedIn: boolean}; contact: ActivityContact | null; data: Obj};
export type ActivityEvent = ActivityPayload & {schemaVersion: 1; environment: 'test' | 'live'; eventId: string; revision: number};

/** Unsent activity waits this long, so a busy chat is sent as one snapshot. */
export const CHAT_SETTLE_SECONDS = 120;
/** A reviewed fare or started payment counts as unfinished after this long. */
export const ABANDON_AFTER_MINUTES = 45;
/** Older activity is never backfilled into the CRM when the sender is switched on. */
export const ABANDON_LOOKBACK_DAYS = 3;
export const CHAT_RETENTION_DAYS = 365;
export const ACTIVITY_PATH = '/api/integrations/maxtravel/activity';

export function activityConfigured(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  if (!['test', 'live'].includes(env.SAFAR_ACTIVITY_MODE || 'test')) return false;
  const key = env.SAFAR_ACTIVITY_SIGNING_KEY, keyId = env.SAFAR_ACTIVITY_KEY_ID;
  if (!env.SAFAR_ACTIVITY_URL || !key || key.length < 32 || !keyId || !/^[A-Za-z0-9_-]{1,64}$/.test(keyId)) return false;
  try {
    const url = new URL(env.SAFAR_ACTIVITY_URL);
    return !url.username && !url.password && !url.search && !url.hash && url.pathname === ACTIVITY_PATH
      && (url.protocol === 'https:' || url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname));
  } catch { return false; }
}
export const activityEnvironment = (env: Readonly<Record<string, string | undefined>> = process.env): 'test' | 'live' => env.SAFAR_ACTIVITY_MODE === 'live' ? 'live' : 'test';

/** Pseudonymous, stable per browser or account: lets staff group one visitor's activity. */
export const visitorId = (userId: string) => `v_${createHash('sha256').update(`maxtravel:visitor:${userId}`).digest('hex').slice(0, 24)}`;
export const isGuestUser = (userId: string) => userId.startsWith('guest:');

export async function accountContact(db: Db, userId: string): Promise<ActivityContact | null> {
  if (isGuestUser(userId)) return null;
  const row = (await db.query('SELECT name,email,"emailVerified" AS email_verified,"phoneNumber" AS phone,"phoneNumberVerified" AS phone_verified FROM "user" WHERE id=$1', [userId])).rows[0];
  if (!row) return null;
  const email = customerEmail(row) || undefined, phone = typeof row.phone === 'string' ? normalizeWhatsAppPhone(row.phone) ?? undefined : undefined;
  if (!email && !phone) return null;
  return {name: text(row.name, 120), email, phone, emailVerified: Boolean(email && row.email_verified), phoneVerified: Boolean(phone && row.phone_verified)};
}

/** Contact typed at checkout (unverified), with the lead traveller's name. */
export function checkoutContact(guests: unknown): ActivityContact | null {
  const g = obj(guests), lead = obj(Array.isArray(g.travellers) ? g.travellers[0] : null);
  const email = text(g.email, 254), phone = typeof g.phone === 'string' ? normalizeWhatsAppPhone(g.phone) ?? undefined : undefined;
  if (!email && !phone) return null;
  const name = [text(lead.fN, 80), text(lead.lN, 80)].filter(Boolean).join(' ') || undefined;
  return {name, email, phone, emailVerified: false, phoneVerified: false};
}

/** What the trip was, from the saved search criteria. No prices or supplier data. */
export function tripSummary(product: string, criteria: unknown, hotelName?: unknown): Obj {
  const c = obj(criteria);
  if (product === 'HOTEL') return {
    product: 'HOTEL', city: text(c.city, 120), hotelName: text(hotelName, 200), checkIn: text(c.checkIn, 10), checkOut: text(c.checkOut, 10),
    rooms: Array.isArray(c.rooms) ? c.rooms.length : undefined, adults: count(c.adults),
  };
  const legs = Array.isArray(c.legs) ? c.legs.map(obj).map(leg => ({from: text(leg.from, 3), to: text(leg.to, 3), date: text(leg.date, 10)})).slice(0, 6) : undefined;
  return {
    product: 'FLIGHT', from: text(c.from, 3), to: text(c.to, 3), date: text(c.date, 10), returnDate: text(c.returnDate, 10),
    ...(legs?.length ? {legs} : {}), adults: count(c.adults), children: count(c.children), infants: count(c.infants), cabin: text(c.cabin, 30),
  };
}

export type ChatLine = {role: 'customer' | 'assistant'; text: string; at: string};
const MAX_CHAT_LINES = 200, MAX_LINE = 4000, MAX_CHAT_BYTES = 120_000;
/** Only what the visitor typed and the visible replies: no tool calls or results. */
export function chatLines(messages: readonly {role: string; content?: unknown}[], at: string): ChatLine[] {
  return messages.flatMap(message => {
    const content = typeof message.content === 'string' ? message.content.trim() : '';
    if (!content || (message.role !== 'user' && message.role !== 'assistant')) return [];
    return [{role: message.role === 'user' ? 'customer' : 'assistant', text: content.slice(0, MAX_LINE), at} as ChatLine];
  });
}

/** Add a snapshot. Older unsent snapshots of the same subject are superseded. */
export async function enqueueActivity(db: Db, payload: ActivityPayload, options: {sendAfterSeconds?: number; sourceEventId?: string} = {}) {
  const id = randomUUID();
  const revision = Number((await db.query('SELECT COALESCE(max(revision),0)+1 AS next FROM safar_activity WHERE kind=$1 AND subject_id=$2', [payload.kind, payload.subjectId])).rows[0]?.next ?? 1);
  const inserted = await db.query(`INSERT INTO safar_activity(id,kind,subject_id,revision,source_event_id,payload_encrypted,send_after)
    VALUES($1,$2,$3,$4,$5,$6,now()+($7 * interval '1 second')) ON CONFLICT DO NOTHING`,
  [id, payload.kind, payload.subjectId, revision, options.sourceEventId ?? null, seal(payload, `safar-activity:${id}`), options.sendAfterSeconds ?? 0]);
  if (!inserted.rowCount) return null;
  await db.query(`UPDATE safar_activity SET superseded_at=now() WHERE kind=$1 AND subject_id=$2 AND revision<$3
    AND delivered_at IS NULL AND superseded_at IS NULL AND lease_token IS NULL`, [payload.kind, payload.subjectId, revision]);
  return {id, revision};
}
export const openActivityPayload = (row: {id: string; payload_encrypted: string}) => unseal(row.payload_encrypted, `safar-activity:${row.id}`) as ActivityPayload;

/** Save a completed Max AI turn and queue the updated transcript for the CRM. */
export async function recordMaxAiTurn(db: Db, input: {conversationId: string; actor: {userId: string; companyId: string | null}; lines: ChatLine[]; page?: string; queue: boolean}) {
  if (!input.lines.length) return;
  const existing = (await db.query('SELECT user_id,transcript_encrypted,turn_count,started_at FROM max_ai_conversations WHERE id=$1 FOR UPDATE', [input.conversationId])).rows[0];
  if (existing && existing.user_id !== input.actor.userId) return;
  const previous: ChatLine[] = existing ? unseal(existing.transcript_encrypted, `max-ai-chat:${input.conversationId}`) : [];
  const transcript = [...previous, ...input.lines].slice(-MAX_CHAT_LINES);
  // Keep each CRM snapshot small: the oldest lines go first.
  while (transcript.length > 2 && Buffer.byteLength(JSON.stringify(transcript), 'utf8') > MAX_CHAT_BYTES) transcript.shift();
  const sealed = seal(transcript, `max-ai-chat:${input.conversationId}`), page = text(input.page, 500) ?? null;
  const saved = (await db.query(`INSERT INTO max_ai_conversations(id,user_id,company_id,transcript_encrypted,turn_count,last_page)
    VALUES($1,$2,$3,$4,1,$5) ON CONFLICT(id) DO UPDATE SET transcript_encrypted=excluded.transcript_encrypted,turn_count=max_ai_conversations.turn_count+1,
    last_page=excluded.last_page,updated_at=now() WHERE max_ai_conversations.user_id=excluded.user_id RETURNING started_at,updated_at`,
  [input.conversationId, input.actor.userId, input.actor.companyId, sealed, page])).rows[0];
  if (!saved || !input.queue) return;
  await enqueueActivity(db, {
    kind: 'chat', subjectId: input.conversationId, occurredAt: new Date(saved.updated_at).toISOString(),
    visitor: {id: visitorId(input.actor.userId), signedIn: !isGuestUser(input.actor.userId)}, contact: await accountContact(db, input.actor.userId),
    data: {conversationId: input.conversationId, startedAt: new Date(saved.started_at).toISOString(), page, messages: transcript},
  }, {sendAfterSeconds: CHAT_SETTLE_SECONDS});
}

const BOOKING_EVENTS = ['booking.confirmed', 'booking.cancelled', 'booking.review_required', 'cancellation.requested', 'payment.captured', 'refund.updated'];

async function orderSnapshot(db: Db, orderId: string, occurredAt: Date) {
  const order = (await db.query('SELECT id,reference,user_id,product,status,total_minor::text,itinerary_summary,guests_encrypted,created_at FROM orders WHERE id=$1', [orderId])).rows[0];
  if (!order) return null;
  let guests: unknown = null;
  try { guests = order.guests_encrypted ? unseal(order.guests_encrypted, order.id) : null; } catch { guests = null; }
  const contact = await accountContact(db, order.user_id) ?? checkoutContact(guests);
  const payment = (await db.query("SELECT status FROM payments WHERE order_id=$1 ORDER BY created_at DESC LIMIT 1", [orderId])).rows[0];
  const refunds = (await db.query("SELECT r.status,r.amount_minor::text FROM refunds r JOIN payments p ON p.id=r.payment_id WHERE p.order_id=$1", [orderId])).rows;
  const cancellations = (await db.query("SELECT status,is_partial FROM cancellation_requests WHERE order_id=$1 ORDER BY created_at", [orderId])).rows;
  return {
    order, contact,
    payload: (kind: ActivityKind, extra: Obj = {}): ActivityPayload => ({
      kind, subjectId: order.id, occurredAt: occurredAt.toISOString(),
      visitor: {id: visitorId(order.user_id), signedIn: !isGuestUser(order.user_id)}, contact,
      data: {
        reference: order.reference, status: order.status, totalMinor: Number(order.total_minor), bookedAt: new Date(order.created_at).toISOString(),
        trip: tripSummary(order.product, order.itinerary_summary), travellers: Array.isArray(obj(guests).travellers) ? (obj(guests).travellers as unknown[]).length : undefined,
        paymentStatus: payment?.status ?? null,
        cancellations: cancellations.map(c => ({status: c.status, partial: Boolean(c.is_partial)})),
        refunds: refunds.map(r => ({status: r.status, amountMinor: Number(r.amount_minor)})), ...extra,
      },
    }),
  };
}

/** Turn recent booking events, enquiries and unfinished checkouts into activity rows. */
export async function collectActivity(db: Db) {
  let queued = 0;
  // Booking lifecycle: one fresh snapshot per relevant booking event.
  const events = (await db.query(`SELECT o.id,o.aggregate_id,o.created_at FROM outbox_events o
    WHERE o.event_type = ANY($1) AND o.created_at > now()-($2 * interval '1 day')
    AND NOT EXISTS(SELECT 1 FROM safar_activity a WHERE a.source_event_id=o.id) ORDER BY o.created_at LIMIT 50`, [BOOKING_EVENTS, ABANDON_LOOKBACK_DAYS])).rows;
  for (const event of events) {
    const snapshot = await orderSnapshot(db, event.aggregate_id, new Date(event.created_at));
    if (snapshot && await enqueueActivity(db, snapshot.payload('booking'), {sourceEventId: event.id})) queued++;
  }
  // Saved enquiries (visa, insurance, holiday, cruise, bus, partnership).
  const enquiries = (await db.query(`SELECT id,reference,user_id,service,status,draft,contact,created_at FROM travel_enquiries e
    WHERE e.created_at > now()-($1 * interval '1 day') AND NOT EXISTS(SELECT 1 FROM safar_activity a WHERE a.kind='enquiry' AND a.subject_id=e.id::text)
    ORDER BY e.created_at LIMIT 50`, [ABANDON_LOOKBACK_DAYS])).rows;
  for (const enquiry of enquiries) {
    const c = obj(enquiry.contact), email = text(c.email, 254), phone = typeof c.phone === 'string' ? normalizeWhatsAppPhone(c.phone) ?? undefined : undefined;
    if (await enqueueActivity(db, {
      kind: 'enquiry', subjectId: enquiry.id, occurredAt: new Date(enquiry.created_at).toISOString(),
      visitor: {id: visitorId(enquiry.user_id), signedIn: !isGuestUser(enquiry.user_id)},
      contact: email || phone ? {name: text(c.name, 120), email, phone, emailVerified: false, phoneVerified: false} : await accountContact(db, enquiry.user_id),
      data: {reference: enquiry.reference, service: enquiry.service, status: enquiry.status, request: obj(enquiry.draft)},
    })) queued++;
  }
  // Payment started but not completed: the order has the contact typed at checkout.
  const unpaid = (await db.query(`SELECT o.id,o.updated_at FROM orders o WHERE o.status IN ('QUOTED','PAYMENT_PENDING') AND o.service_kind IS NULL
    AND o.updated_at < now()-($1 * interval '1 minute') AND o.created_at > now()-($2 * interval '1 day')
    AND NOT EXISTS(SELECT 1 FROM safar_activity a WHERE a.kind='payment_incomplete' AND a.subject_id=o.id::text) LIMIT 50`, [ABANDON_AFTER_MINUTES, ABANDON_LOOKBACK_DAYS])).rows;
  for (const row of unpaid) {
    const snapshot = await orderSnapshot(db, row.id, new Date(row.updated_at));
    if (snapshot?.contact && await enqueueActivity(db, snapshot.payload('payment_incomplete'))) queued++;
  }
  // Reviewed a fare or room and left without paying. Only signed-in customers have a
  // contact to follow up; anonymous visitors stay out of the CRM.
  const abandoned = (await db.query(`SELECT DISTINCT ON (q.search_id) q.search_id,q.id,q.user_id,q.product,q.total_minor::text,q.created_at,q.selection,s.criteria,s.results
    FROM supplier_quotes q JOIN supplier_searches s ON s.id=q.search_id
    WHERE q.user_id NOT LIKE 'guest:%' AND q.created_at < now()-($1 * interval '1 minute') AND q.created_at > now()-($2 * interval '1 day')
    AND NOT EXISTS(SELECT 1 FROM supplier_quotes later WHERE later.search_id=q.search_id AND later.created_at > now()-($1 * interval '1 minute'))
    AND NOT EXISTS(SELECT 1 FROM orders o JOIN supplier_quotes oq ON oq.id=o.quote_id WHERE oq.search_id=q.search_id)
    AND NOT EXISTS(SELECT 1 FROM safar_activity a WHERE a.kind='checkout_abandoned' AND a.subject_id=q.search_id::text)
    ORDER BY q.search_id,q.created_at DESC LIMIT 50`, [ABANDON_AFTER_MINUTES, ABANDON_LOOKBACK_DAYS])).rows;
  for (const quote of abandoned) {
    const contact = await accountContact(db, quote.user_id);
    if (!contact) continue;
    const hid = String(obj(quote.selection).hid ?? '');
    const hotel = quote.product === 'HOTEL' && hid ? (Array.isArray(obj(quote.results).hotels) ? (obj(quote.results).hotels as unknown[]).map(obj).find(h => String(h.tjHotelId ?? h.id ?? '') === hid)?.name : undefined) : undefined;
    if (await enqueueActivity(db, {
      kind: 'checkout_abandoned', subjectId: quote.search_id, occurredAt: new Date(quote.created_at).toISOString(),
      visitor: {id: visitorId(quote.user_id), signedIn: true}, contact,
      data: {trip: tripSummary(quote.product, quote.criteria, hotel), reviewedTotalMinor: Number(quote.total_minor), step: 'PRICE_REVIEWED'},
    })) queued++;
  }
  return queued;
}

/** Remove transcripts past the retention period. Delivered CRM copies are Safar's to manage. */
export async function pruneMaxAiConversations(db: Db) {
  return (await db.query(`DELETE FROM max_ai_conversations WHERE updated_at < now()-($1 * interval '1 day')`, [CHAT_RETENTION_DAYS])).rowCount ?? 0;
}

export function activityEvent(row: {id: string; revision: number; payload_encrypted: string}, environment: 'test' | 'live'): ActivityEvent {
  return {schemaVersion: 1, environment, eventId: row.id, revision: row.revision, ...openActivityPayload(row)};
}

const receiptSchema = z.object({accepted: z.literal(true), receiver: z.literal('safar'), eventId: z.string().uuid(), recordId: z.string().uuid(), environment: z.enum(['test', 'live'])}).strict();
/** A generic 200 is not proof Safar stored the event. */
export async function readActivityReceipt(response: Response, expected: {eventId: string; environment: 'test' | 'live'}) {
  const reader = response.body?.getReader(); if (!reader) throw new Error('Missing CRM acknowledgement.');
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) { const {done, value} = await reader.read(); if (done) break; size += value.byteLength; if (size > 4096) { await reader.cancel(); throw new Error('CRM acknowledgement too large.'); } chunks.push(value); }
  const receipt = receiptSchema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  if (receipt.eventId !== expected.eventId || receipt.environment !== expected.environment) throw new Error('CRM acknowledgement does not match.');
  return receipt;
}

/** Queue SQL. A claimed row is leased; the attempt counts before dispatch. */
export const claimActivitySql = `UPDATE safar_activity SET lease_token=$1,lease_until=now()+interval '60 seconds'
WHERE id=(SELECT id FROM safar_activity WHERE delivered_at IS NULL AND superseded_at IS NULL AND attempts<12
 AND next_attempt<=now() AND send_after<=now() AND (lease_until IS NULL OR lease_until<now())
 ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING id,revision,payload_encrypted,attempts`;
export const reserveActivitySql = `UPDATE safar_activity SET attempts=attempts+1 WHERE id=$1 AND lease_token=$2 AND lease_until>clock_timestamp() AND delivered_at IS NULL`;
export const deliveredActivitySql = `UPDATE safar_activity SET delivered_at=now(),crm_record_id=$3,lease_token=NULL,lease_until=NULL WHERE id=$1 AND lease_token=$2`;
export const deferActivitySql = `UPDATE safar_activity SET next_attempt=now()+($3 * interval '1 second'),lease_token=NULL,lease_until=NULL WHERE id=$1 AND lease_token=$2`;
export const activityRetryDelaySeconds = (attempts: number) => Math.min(3600, 2 ** Math.min(attempts + 1, 12) * 10);
