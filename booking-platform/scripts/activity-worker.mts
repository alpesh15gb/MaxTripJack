import {randomUUID} from 'node:crypto';
import {heartbeat} from '../src/lib/worker-health';
import {database, transaction} from '../src/lib/db';
import {crmSignature} from '../src/lib/signatures';
import {deploymentProtectionHeaders} from '../src/lib/deployment-protection';
import {CRM_HTTP_TIMEOUT_MS} from '../src/lib/crm-outbox';
import {activityConfigured, activityEnvironment, activityEvent, activityRetryDelaySeconds, claimActivitySql, collectActivity, deferActivitySql, deliveredActivitySql, pruneMaxAiConversations, readActivityReceipt, reserveActivitySql} from '../src/lib/website-activity';

if (!process.env.DATABASE_URL || !activityConfigured()) throw Error('Configure the database and SAFAR_ACTIVITY_URL, SAFAR_ACTIVITY_SIGNING_KEY and SAFAR_ACTIVITY_KEY_ID.');
const url = process.env.SAFAR_ACTIVITY_URL!, key = process.env.SAFAR_ACTIVITY_SIGNING_KEY!, keyId = process.env.SAFAR_ACTIVITY_KEY_ID!, environment = activityEnvironment();
const pool = database();
let stopping = false, lastCollect = 0, lastPrune = 0;
process.on('SIGTERM', () => { stopping = true; }); process.on('SIGINT', () => { stopping = true; });
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
try {
  while (!stopping) {
    await heartbeat('activity');
    if (Date.now() - lastCollect > 30_000) {
      lastCollect = Date.now();
      try { await transaction(tx => collectActivity(tx)); } catch (error) { console.warn('Website activity collection failed', {message: error instanceof Error ? error.name : 'unknown'}); }
    }
    if (Date.now() - lastPrune > 86_400_000) { lastPrune = Date.now(); await pruneMaxAiConversations(pool).catch(() => 0); }
    const lease = randomUUID(), row = (await pool.query(claimActivitySql, [lease])).rows[0];
    if (!row) { await pause(2000); continue; }
    let phase: 'preparing' | 'reserving' | 'dispatching' | 'acknowledging' = 'preparing';
    try {
      const event = activityEvent(row, environment), body = JSON.stringify(event), timestamp = String(Math.floor(Date.now() / 1000));
      const headers = await deploymentProtectionHeaders(url, {'Content-Type': 'application/json', 'X-MaxTravel-Key-Id': keyId, 'X-MaxTravel-Timestamp': timestamp, 'X-MaxTravel-Event-Id': row.id, 'X-MaxTravel-Signature': crmSignature(timestamp, row.id, body, key)});
      phase = 'reserving';
      if (!(await pool.query(reserveActivitySql, [row.id, lease])).rowCount || stopping) continue;
      phase = 'dispatching';
      const response = await fetch(url, {method: 'POST', redirect: 'error', signal: AbortSignal.timeout(CRM_HTTP_TIMEOUT_MS), headers, body});
      if (!response.ok) { await response.body?.cancel().catch(() => {}); console.warn('Safar refused website activity', {eventId: row.id, httpStatus: response.status, attempt: row.attempts + 1}); throw Error('Safar rejected activity delivery.'); }
      const receipt = await readActivityReceipt(response, {eventId: row.id, environment});
      phase = 'acknowledging';
      await pool.query(deliveredActivitySql, [row.id, lease, receipt.recordId]);
    } catch {
      // Safar stores each event ID once, so a retry after an uncertain send is safe.
      await pool.query(deferActivitySql, [row.id, lease, activityRetryDelaySeconds(row.attempts)]).catch(() => {});
      if (phase === 'acknowledging') console.warn('Safar activity delivery needs reconciliation', {eventId: row.id});
    }
  }
} finally { await pool.end(); }
