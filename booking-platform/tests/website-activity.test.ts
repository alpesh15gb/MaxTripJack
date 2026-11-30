import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {PGlite} from '@electric-sql/pglite';
import type {PoolClient} from 'pg';
import {openMaxAiConversationState, sealMaxAiConversation} from '../src/lib/max-ai-conversation';

const require = createRequire(import.meta.url);
process.env.TRAVELLER_ENCRYPTION_KEY = 'a'.repeat(64);
async function activityLibrary() {
  const output = await build({entryPoints: ['src/lib/website-activity.ts'], bundle: true, platform: 'node', format: 'cjs', packages: 'external', write: false, plugins: [{name: 'server-only', setup(plugin) {
    plugin.onResolve({filter: /^server-only$/}, args => ({path: args.path, namespace: 'stub'}));
    plugin.onLoad({filter: /.*/, namespace: 'stub'}, () => ({loader: 'js', contents: ''}));
  }}]});
  const loaded = {exports: {} as typeof import('../src/lib/website-activity')};
  new Function('module', 'exports', 'require', output.outputFiles[0].text)(loaded, loaded.exports, require);
  return loaded.exports;
}
async function migrated() {
  const db = new PGlite();
  await db.waitReady;
  await db.exec(`CREATE TABLE "user"(id text PRIMARY KEY,name text,email text,"emailVerified" boolean,"phoneNumber" text,"phoneNumberVerified" boolean)`);
  for (const file of (await readdir('db')).filter(name => /^\d{3}-.+\.sql$/.test(name)).sort()) await db.exec(await readFile('db/' + file, 'utf8'));
  const client = {query: (sql: string, values?: unknown[]) => db.query(sql, values as never[]).then(result => ({...result, rowCount: result.affectedRows ?? result.rows.length}))} as unknown as Pick<PoolClient, 'query'>;
  return {db, client};
}

test('activity configuration accepts only the dedicated Safar path and a strong key', async () => {
  const {activityConfigured} = await activityLibrary();
  const good = {SAFAR_ACTIVITY_URL: 'https://crm.example.test/api/integrations/maxtravel/activity', SAFAR_ACTIVITY_KEY_ID: 'activity-1', SAFAR_ACTIVITY_SIGNING_KEY: 'k'.repeat(32)};
  assert.equal(activityConfigured(good), true);
  assert.equal(activityConfigured({...good, SAFAR_ACTIVITY_URL: 'https://crm.example.test/api/integrations/max-ai/enquiries'}), false);
  assert.equal(activityConfigured({...good, SAFAR_ACTIVITY_URL: 'http://crm.example.test/api/integrations/maxtravel/activity'}), false);
  assert.equal(activityConfigured({...good, SAFAR_ACTIVITY_SIGNING_KEY: 'short'}), false);
  assert.equal(activityConfigured({...good, SAFAR_ACTIVITY_MODE: 'production'}), false);
});

test('chat transcripts keep only what the visitor typed and the visible replies', async () => {
  const {chatLines, visitorId} = await activityLibrary();
  const lines = chatLines([
    {role: 'user', content: 'Flights to Goa next Friday?'},
    {role: 'assistant', content: null},
    {role: 'tool', content: '{"private":"supplier data"}'},
    {role: 'assistant', content: 'Here are three options.'},
  ], '2026-11-30T10:00:00.000Z');
  assert.deepEqual(lines.map(line => [line.role, line.text]), [['customer', 'Flights to Goa next Friday?'], ['assistant', 'Here are three options.']]);
  assert.equal(visitorId('guest:abc'), visitorId('guest:abc'));
  assert.notEqual(visitorId('guest:abc'), visitorId('guest:abd'));
  assert.match(visitorId('user-1'), /^v_[0-9a-f]{24}$/);
});

test('the Max AI token carries a stable conversation id across turns', () => {
  const actor = {userId: 'guest:synthetic', companyId: null}, secret = 's'.repeat(40), conversationId = randomUUID();
  const token = sealMaxAiConversation([{role: 'user', content: 'Hi'}, {role: 'assistant', content: 'Hello'}], actor, {secret, conversationId});
  assert.equal(openMaxAiConversationState(token, actor, {secret})?.conversationId, conversationId);
  const legacy = sealMaxAiConversation([{role: 'user', content: 'Hi'}, {role: 'assistant', content: 'Hello'}], actor, {secret});
  assert.equal(openMaxAiConversationState(legacy, actor, {secret})?.conversationId, null);
});

test('saved chats, bookings, enquiries and unfinished checkouts become activity in PostgreSQL', async context => {
  const lib = await activityLibrary(), {db, client} = await migrated();
  context.after(() => db.close());
  await db.query(`INSERT INTO "user"(id,name,email,"emailVerified","phoneNumber","phoneNumberVerified") VALUES('user-1','Synthetic Customer','synthetic@example.test',true,'+919876543210',false)`);

  // A chat: two turns make one transcript, and the second snapshot supersedes the first.
  const conversationId = randomUUID(), actor = {userId: 'user-1', companyId: null};
  await lib.recordMaxAiTurn(client, {conversationId, actor, queue: true, page: '/', lines: [{role: 'customer', text: 'Goa in December?', at: '2026-11-30T10:00:00.000Z'}, {role: 'assistant', text: 'Sure.', at: '2026-11-30T10:00:01.000Z'}]});
  await lib.recordMaxAiTurn(client, {conversationId, actor, queue: true, page: '/', lines: [{role: 'customer', text: 'Hotels too', at: '2026-11-30T10:01:00.000Z'}]});
  const chats = (await db.query<{revision: number; superseded_at: unknown; payload_encrypted: string; id: string}>("SELECT id,revision,superseded_at,payload_encrypted FROM safar_activity WHERE kind='chat' ORDER BY revision")).rows;
  assert.equal(chats.length, 2);
  assert.ok(chats[0].superseded_at, 'the older unsent snapshot is superseded');
  const latest = lib.openActivityPayload(chats[1]);
  assert.equal((latest.data.messages as unknown[]).length, 3);
  assert.deepEqual(latest.contact, {name: 'Synthetic Customer', email: 'synthetic@example.test', phone: '+919876543210', emailVerified: true, phoneVerified: false});
  // Another visitor cannot append to someone else's conversation.
  await lib.recordMaxAiTurn(client, {conversationId, actor: {userId: 'guest:other', companyId: null}, queue: true, lines: [{role: 'customer', text: 'hijack', at: '2026-11-30T10:02:00.000Z'}]});
  assert.equal((await db.query<{n: number}>("SELECT count(*)::int AS n FROM safar_activity WHERE kind='chat'")).rows[0].n, 2);

  // A confirmed booking event becomes one booking snapshot, once.
  const orderId = randomUUID(), eventId = randomUUID();
  await db.query(`INSERT INTO orders(id,reference,user_id,product,status,total_minor,supplier_minor,itinerary_summary) VALUES($1,'MT-SYN-1','user-1','FLIGHT','TICKETED',650000,600000,'{"from":"HYD","to":"GOI","date":"2026-12-05","adults":1}')`, [orderId]);
  await db.query(`INSERT INTO outbox_events(id,aggregate_id,event_type,payload) VALUES($1,$2,'booking.confirmed','{}')`, [eventId, orderId]);
  // A reviewed fare by a signed-in customer, left for over an hour without an order.
  const searchId = randomUUID();
  await db.query(`INSERT INTO supplier_searches(id,user_id,product,criteria,results,correlation_id,expires_at) VALUES($1,'user-1','FLIGHT','{"from":"HYD","to":"DEL","date":"2026-12-10","adults":2}','{}',gen_random_uuid(),now())`, [searchId]);
  await db.query(`INSERT INTO supplier_quotes(id,search_id,user_id,product,selection,review,supplier_booking_id,supplier_minor,total_minor,expires_at,created_at) VALUES($1,$2,'user-1','FLIGHT','{}','{}','SYN-TJ-1',500000,520000,now(),now()-interval '2 hours')`, [randomUUID(), searchId]);
  // The same, by an anonymous guest: not a CRM lead.
  const guestSearch = randomUUID();
  await db.query(`INSERT INTO supplier_searches(id,user_id,product,criteria,results,correlation_id,expires_at) VALUES($1,'guest:anon','FLIGHT','{}','{}',gen_random_uuid(),now())`, [guestSearch]);
  await db.query(`INSERT INTO supplier_quotes(id,search_id,user_id,product,selection,review,supplier_booking_id,supplier_minor,total_minor,expires_at,created_at) VALUES($1,$2,'guest:anon','FLIGHT','{}','{}','SYN-TJ-2',500000,520000,now(),now()-interval '2 hours')`, [randomUUID(), guestSearch]);

  assert.ok(await lib.collectActivity(client) >= 2);
  assert.equal(await lib.collectActivity(client), 0, 'collection is idempotent');
  const rows = (await db.query<{kind: string; subject_id: string; id: string; payload_encrypted: string}>("SELECT kind,subject_id,id,payload_encrypted FROM safar_activity WHERE kind<>'chat' ORDER BY kind")).rows;
  assert.deepEqual(rows.map(row => [row.kind, row.subject_id]), [['booking', orderId], ['checkout_abandoned', searchId]]);
  const booking = lib.openActivityPayload(rows[0]);
  assert.equal(booking.data.reference, 'MT-SYN-1');
  assert.deepEqual(booking.data.trip, {product: 'FLIGHT', from: 'HYD', to: 'GOI', date: '2026-12-05', adults: 1});
  const abandoned = lib.openActivityPayload(rows[1]);
  assert.equal(abandoned.data.reviewedTotalMinor, 520000);
  assert.equal(abandoned.contact?.email, 'synthetic@example.test');

  // The worker queue: claim, reserve, deliver; a delivered row is never claimed again.
  await db.query("UPDATE safar_activity SET send_after=now()-interval '1 second'");
  const lease = randomUUID();
  const claimed = (await db.query<{id: string; revision: number; payload_encrypted: string}>(lib.claimActivitySql, [lease])).rows[0];
  assert.ok(claimed);
  assert.equal((await client.query(lib.reserveActivitySql, [claimed.id, lease])).rowCount, 1);
  const event = lib.activityEvent(claimed, 'test');
  assert.equal(event.schemaVersion, 1);assert.equal(event.eventId, claimed.id);assert.equal(event.environment, 'test');
  await db.query(lib.deliveredActivitySql, [claimed.id, lease, randomUUID()]);
  const pending = (await db.query<{n: number}>('SELECT count(*)::int AS n FROM safar_activity WHERE delivered_at IS NULL AND superseded_at IS NULL')).rows[0].n;
  assert.equal(pending, 2);
});
