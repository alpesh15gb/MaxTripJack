import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {build} from 'esbuild';
import {insuranceMinor, insuranceTrip} from '../src/lib/checkout-insurance-contract';

// Synthetic data only. No TripSafe, TripJack or payment service is contacted.
const countries = new Map([['BOM', 'IN'], ['DEL', 'IN'], ['GOI', 'IN'], ['DXB', 'AE'], ['BKK', 'TH'], ['RGN', 'MM'], ['SIN', 'SG']]);
const review = (...segments: [string, string, string, string][]) => ({tripInfos: segments.map(([from, to, dt, at]) => ({sI: [{da: {code: from}, aa: {code: to}, dt, at}]}))});

test('cover runs from the first departure to the last arrival, for the countries visited', () => {
  assert.deepEqual(insuranceTrip({from: 'BOM', to: 'DEL', date: '2026-12-10'}, review(['BOM', 'DEL', '2026-12-10T06:00', '2026-12-10T08:10']), countries),
    {startDate: '2026-12-10', endDate: '2026-12-10', destinations: ['IN'], journeyType: 'DOMESTIC'});
  assert.deepEqual(insuranceTrip({from: 'BOM', to: 'DXB', date: '2026-12-10', returnDate: '2026-12-17'}, review(['BOM', 'DXB', '2026-12-10T22:00', '2026-12-10T23:55'], ['DXB', 'BOM', '2026-12-17T23:00', '2026-12-18T03:30']), countries),
    {startDate: '2026-12-10', endDate: '2026-12-18', destinations: ['AE'], journeyType: 'INTERNATIONAL'}, 'an overnight return extends cover to the arrival day');
  const multi = insuranceTrip({from: 'DEL', to: 'BKK', date: '2026-12-10', legs: [{from: 'DEL', to: 'BKK', date: '2026-12-10'}, {from: 'BKK', to: 'SIN', date: '2026-12-14'}, {from: 'SIN', to: 'DEL', date: '2026-12-18'}]}, null, countries);
  assert.deepEqual(multi, {startDate: '2026-12-10', endDate: '2026-12-18', destinations: ['TH', 'SG'], journeyType: 'INTERNATIONAL'});
});

test('trips TripSafe does not cover are reported, not priced', () => {
  assert.match(String((insuranceTrip({from: 'DEL', to: 'RGN', date: '2026-12-10'}, null, countries) as {unavailable: string}).unavailable), /not available for this destination/);
  assert.match(String((insuranceTrip({from: 'BOM', to: 'GOI', date: '2026-12-01', returnDate: '2027-01-15'}, null, countries) as {unavailable: string}).unavailable), /up to 30 days/);
  assert.match(String((insuranceTrip({from: 'BOM', to: 'ZZZ', date: '2026-12-01'}, null, countries) as {unavailable: string}).unavailable), /not available for this itinerary/);
});

test('the insurance part of a total is read only from a valid stored selection', () => {
  assert.equal(insuranceMinor({checkoutInsurance: {priceMinor: 52900}}), 52900);
  for (const value of [null, {}, {checkoutInsurance: {priceMinor: -5}}, {checkoutInsurance: {priceMinor: '529'}}, {checkoutInsurance: {priceMinor: 1.5}}]) assert.equal(insuranceMinor(value), 0);
});

process.env.TRAVELLER_ENCRYPTION_KEY ??= 'c'.repeat(64);
type Modules = typeof import('../src/lib/providers/tripsafe') & typeof import('../src/lib/checkout-insurance') & typeof import('../src/lib/vault');
const compiled = build({stdin: {contents: 'export * from "./src/lib/providers/tripsafe"; export * from "./src/lib/checkout-insurance"; export * from "./src/lib/vault";', resolveDir: process.cwd()}, bundle: true, platform: 'node', format: 'cjs', write: false, packages: 'external',
  plugins: [{name: 'server-only', setup(plugin) { plugin.onResolve({filter: /^server-only$/}, () => ({path: 'server-only', namespace: 'stub'})); plugin.onLoad({filter: /.*/, namespace: 'stub'}, () => ({contents: '', loader: 'js'})); }}],
}).then(result => { const loaded = {exports: {} as Modules}; new Function('module', 'exports', 'require', result.outputFiles[0].text)(loaded, loaded.exports, createRequire(import.meta.url)); return loaded.exports; });
const config = {key: 'synthetic-tripsafe-key', host: 'https://apitest.tripjack.com', payUserId: '614507'};
const ok = (data: unknown) => Response.json({success: true, data});

test('TripSafe settings accept only TripJack hosts and a sane key', async () => {
  const {tripsafeConfig} = await compiled;
  assert.equal(tripsafeConfig({}), null);
  assert.deepEqual(tripsafeConfig({TRIPSAFE_API_KEY: 'k1'}), {key: 'k1', host: 'https://apitest.tripjack.com'});
  assert.equal(tripsafeConfig({TRIPSAFE_API_KEY: 'k1', TRIPSAFE_BASE_URL: 'https://evil.example'}), null);
  assert.equal(tripsafeConfig({TRIPSAFE_API_KEY: 'k1', TRIPSAFE_BASE_URL: 'https://tripjack.com/'})?.host, 'https://tripjack.com');
  assert.equal(tripsafeConfig({TRIPSAFE_API_KEY: 'k 1'}), null);
});

test('TripSafe calls send the key header, parse plans and keep only status codes on failure', async () => {
  const {searchTripsafe, tripsafeDetail, TripsafeError} = await compiled;
  let seen: {url: string; init: RequestInit} | undefined;
  const plans = await searchTripsafe(config, {startDate: '2026-12-10', endDate: '2026-12-17', travellerDobs: ['1990-05-14'], destinations: [{key: 'AE', type: 'COUNTRY'}], journeyType: 'INTERNATIONAL', funnelType: 'EMBEDDED'}, {fetch: async (url, init) => {
    seen = {url: String(url), init: init!};
    return ok({searchId: 'isid1', productInfo: [{productId: 'ABHI-CLASSIC-SUPER', productName: 'Classic Super', planCoverage: '$50,000', fareDetails: {totalFare: 529}}]});
  }});
  assert.equal(seen?.url, 'https://apitest.tripjack.com/insurance/v2/search');
  assert.equal((seen?.init.headers as Record<string, string>).apikey, 'synthetic-tripsafe-key');
  assert.equal(plans.productInfo[0].productId, 'ABHI-CLASSIC-SUPER');
  await assert.rejects(searchTripsafe(config, {} as never, {fetch: async () => Response.json({success: false, error: {code: 'INS_8353', message: 'No insurance search results found.', details: 'PRIVATE'}}, {status: 400})}),
    (error: unknown) => error instanceof TripsafeError && error.code === 'INS_8353' && /No insurance plan/.test(error.message) && !/PRIVATE/.test(error.message));
  await assert.rejects(searchTripsafe(config, {} as never, {fetch: async () => Response.json({path: '/insurance/v2/search', error: 'Unauthorized', status: 401}, {status: 401})}),
    (error: unknown) => error instanceof TripsafeError && error.status === 503, 'a bad key is "not available", not a customer error');
  assert.throws(() => tripsafeDetail(config, '../../etc'), /Invalid insurance booking reference/);
  await assert.rejects(searchTripsafe(null, {} as never), /not available/);
});

test('the policy booking carries each traveller exactly as ticketed, with wallet payment', async () => {
  const {tripsafeBookingPayload} = await compiled;
  const insurance = {productId: 'ABHI-CLASSIC-SUPER', dobs: ['1990-05-14', '2018-02-01']} as never;
  const payload = tripsafeBookingPayload(insurance, 'isid2', {email: 'traveller@example.test', phone: '+91 98765 43210', travellers: [{ti: 'Mrs', pt: 'ADULT', fN: 'Asha', lN: 'Rao', pNum: 'P1234567', pNat: 'IN'}, {ti: 'Master', pt: 'CHILD', fN: 'Ravi', lN: 'Rao'}]} as never, '614507');
  assert.deepEqual(payload, {searchId: 'isid2', productId: 'ABHI-CLASSIC-SUPER', travellerInfos: [
    {id: 1, dob: '1990-05-14', title: 'MRS', firstName: 'Asha', lastName: 'Rao', emailId: 'traveller@example.test', contactNumber: '9876543210', gender: 'Female', isInsuranceOpted: true, passportNumber: 'P1234567', passportNationality: 'IN'},
    {id: 2, dob: '2018-02-01', title: 'MASTER', firstName: 'Ravi', lastName: 'Rao', emailId: 'traveller@example.test', contactNumber: '9876543210', gender: 'Male', isInsuranceOpted: true},
  ], deliveryInfo: {emails: ['traveller@example.test'], contacts: ['9876543210']}, paymentOptions: {payUserId: '614507', paymentMedium: 'WALLET'}});
});

async function database() {
  const db = new PGlite();
  await db.exec(`CREATE TABLE orders (id uuid PRIMARY KEY, status text, guests_encrypted text, quote_id uuid);
    CREATE TABLE supplier_quotes (id uuid PRIMARY KEY, selection jsonb);
    CREATE TABLE outbox_events (id uuid PRIMARY KEY, aggregate_id uuid, event_type text, payload jsonb);`);
  await db.exec(await readFile('db/037-trip-insurance.sql', 'utf8'));
  const adapt = (client: {query: PGlite['query']}) => ({query: async (sql: string, values?: unknown[]) => { const result = await client.query(sql, values as never[]); return {rows: result.rows as never[], rowCount: result.affectedRows ?? result.rows.length}; }});
  return {db, client: adapt(db), transaction: <T,>(work: (tx: ReturnType<typeof adapt>) => Promise<T>) => db.transaction(tx => work(adapt(tx)))};
}
async function insuredOrder(db: PGlite, status = 'TICKETED') {
  const {seal} = await compiled;
  const order = randomUUID(), quote = randomUUID();
  const insurance = {searchId: 'isid-old', productId: 'ABHI-CLASSIC-SUPER', planName: 'Classic Super', coverage: '$50,000', insurer: 'ABHI', supplierMinor: 52900, priceMinor: 52900, dobs: ['1990-05-14'], startDate: '2026-12-10', endDate: '2026-12-17', destinations: ['AE'], journeyType: 'INTERNATIONAL', benefits: []};
  await db.query('INSERT INTO supplier_quotes VALUES ($1,$2)', [quote, {checkoutInsurance: insurance}]);
  await db.query('INSERT INTO orders VALUES ($1,$2,$3,$4)', [order, status, seal({email: 'traveller@example.test', phone: '+919876543210', travellers: [{ti: 'Ms', pt: 'ADULT', fN: 'Asha', lN: 'Rao'}]}, order), quote]);
  await db.query('INSERT INTO insurance_policies(order_id,price_minor,supplier_minor) VALUES ($1,52900,52900)', [order]);
  return order;
}
function tripsafeFake(options: {price?: number; book?: 'ok' | 'lost'; detail?: string} = {}) {
  const calls: string[] = [];
  return {calls, fetch: (async (url: string | URL | Request) => {
    const path = new URL(String(url)).pathname; calls.push(path);
    if (path.endsWith('/search')) return ok({searchId: 'isid-fresh', productInfo: [{productId: 'ABHI-CLASSIC-SUPER', productName: 'Classic Super', fareDetails: {totalFare: options.price ?? 529}}]});
    if (path.endsWith('/booking')) { if (options.book === 'lost') throw new TypeError('socket hang up'); return ok({bookingId: 'TJS7036000151', status: 'SUCCESS', paymentResult: {status: 'SUCCESS'}}); }
    return ok({status: options.detail ?? 'SUCCESS', bookingId: 'TJS7036000151', productIdentifier: 'Classic Super', productInfo: {insuranceTravellerInfos: [{id: 1, firstName: 'ASHA', lastName: 'RAO', policyId: 'TSON11034765', coiUrl: 'https://static.tripjack.com/COI/x.pdf'}]}});
  }) as typeof fetch};
}

test('a ticketed flight gets its policy booked once and issued', async () => {
  const {runInsuranceJob, insuranceView} = await compiled;
  const {db, client, transaction} = await database();
  const order = await insuredOrder(db), fake = tripsafeFake();
  assert.equal(await runInsuranceJob({config, fetch: fake.fetch, db: client, transaction}), true);
  assert.deepEqual(fake.calls, ['/insurance/v2/search', '/insurance/v2/booking', '/insurance/v2/booking/TJS7036000151']);
  const row = (await db.query<{status: string; attempted: boolean; supplier_booking_id: string}>('SELECT status,attempted,supplier_booking_id FROM insurance_policies WHERE order_id=$1', [order])).rows[0];
  assert.deepEqual(row, {status: 'ISSUED', attempted: true, supplier_booking_id: 'TJS7036000151'});
  assert.deepEqual((await db.query('SELECT event_type FROM outbox_events')).rows, [{event_type: 'insurance.issued'}]);
  assert.equal(await runInsuranceJob({config, fetch: fake.fetch, db: client, transaction}), false, 'nothing left to do');
  assert.equal(fake.calls.filter(path => path.endsWith('/booking')).length, 1);
  await db.close();
  void insuranceView;
});

test('a higher price or a missing plan never books, and is reported for a refund', async () => {
  const {runInsuranceJob} = await compiled;
  const {db, client, transaction} = await database();
  const order = await insuredOrder(db), fake = tripsafeFake({price: 640});
  await runInsuranceJob({config, fetch: fake.fetch, db: client, transaction});
  assert.deepEqual(fake.calls, ['/insurance/v2/search']);
  assert.deepEqual((await db.query('SELECT status,failure_reason FROM insurance_policies WHERE order_id=$1', [order])).rows, [{status: 'FAILED', failure_reason: 'The insurance price increased.'}]);
  assert.deepEqual((await db.query('SELECT event_type FROM outbox_events')).rows, [{event_type: 'insurance.failed'}]);
  await db.close();
});

test('a lost booking response is never retried and goes to a person', async () => {
  const {runInsuranceJob} = await compiled;
  const {db, client, transaction} = await database();
  const order = await insuredOrder(db), fake = tripsafeFake({book: 'lost'});
  await runInsuranceJob({config, fetch: fake.fetch, db: client, transaction});
  await runInsuranceJob({config, fetch: fake.fetch, db: client, transaction});
  assert.equal(fake.calls.filter(path => path.endsWith('/booking')).length, 1);
  assert.deepEqual((await db.query('SELECT status,attempted FROM insurance_policies WHERE order_id=$1', [order])).rows, [{status: 'REVIEW', attempted: true}]);
  assert.deepEqual((await db.query('SELECT event_type FROM outbox_events')).rows, [{event_type: 'insurance.review_required'}]);
  await db.close();
});

test('a policy is not booked for a flight that is no longer ticketed', async () => {
  const {runInsuranceJob} = await compiled;
  const {db, client, transaction} = await database();
  const order = await insuredOrder(db, 'CANCELLED'), fake = tripsafeFake();
  await runInsuranceJob({config, fetch: fake.fetch, db: client, transaction});
  assert.deepEqual(fake.calls, []);
  assert.equal((await db.query<{status: string}>('SELECT status FROM insurance_policies WHERE order_id=$1', [order])).rows[0].status, 'FAILED');
  await db.close();
});

test('the wallet must cover the flight plus the policy, and a bad flight amount still fails the check', async () => {
  const {walletDueMinor} = await import('../src/lib/checkout-insurance-contract');
  const insured = {checkoutInsurance: {supplierMinor: 52900}};
  assert.equal(walletDueMinor(650000, insured), 702900);
  assert.equal(walletDueMinor('650000', insured), 702900);
  assert.equal(walletDueMinor(650000, {}), 650000);
  for (const bad of [null, undefined, '', '12.5', 'abc', -1]) assert.equal(walletDueMinor(bad, insured), bad, String(bad));
});
