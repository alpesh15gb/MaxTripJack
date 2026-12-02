import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {build} from 'esbuild';
import {cabBookingBody, cabCustomerRefundMinor, cabOptions, cabSearchSchema, cabTimingProblem, type CabQuoteData} from '../src/lib/cab-contract';

// Synthetic data only. No TripJack or payment service is contacted.
const policies = {cancellationPolicy: [{minHours: 0, refundPercentage: 0, description: 'Within 24 hours before departure'}, {minHours: 24, refundPercentage: 100, description: 'Upto 24 hours before departure'}], inclusions: ['All inclusive pricing'], waitingTime: '60 Min Free Waiting'};
const quotes: CabQuoteData = {
  journeyInfo: {journeyType: 'AIRPORT_TRANSFER', tripType: 'ONEWAY', pickupDateTime: '2026-12-10T09:00:00', distance: '19 Km', duration: 38},
  routeDetails: {isDomestic: true, origin: {displayAddress: 'IGI Airport Terminal 3, Delhi', lat: '28.5550838', long: '77.0844015', type: 'location', address: {city: 'Delhi', country: 'India'}}, destination: {displayAddress: 'Connaught Place, New Delhi', lat: '28.6304203', long: '77.2177215', type: 'location', address: {city: 'New Delhi', country: 'India'}}},
  quotesInfo: [
    {vehicleType: 'Minivan', vehicleCategory: 'Standard', label: 'Standard Minivan', paxCapacity: '8', luggageCapacity: '8', similarType: 'Ertiga or similar', vehicleImages: ['https://s3.ap-south-1.amazonaws.com/static.tripjack.com/cabs/Standard_Minivan.png'],
      quotes: [{vendorId: 1, quotationId: 'q-uuid-1', quoteChildId: '814845', fareBreakup: {totalFare: 1672, totalTax: 36}, policies, paxCount: 5, luggageCount: 5}]},
    {vehicleType: 'Sedan', vehicleCategory: 'Standard', label: 'Standard Sedan', paxCapacity: '3', luggageCapacity: '3', similarType: 'Toyota Etios or similar', vehicleImages: ['https://evil.example/x.png'],
      quotes: [{vendorId: 1, quotationId: 'q-uuid-1', quoteChildId: '361642', fareBreakup: {totalFare: 1463, totalTax: 33}, policies, paxCount: 3, luggageCount: 3}]},
  ],
};

test('cab searches need two hours notice, a later return and different places', () => {
  const now = Date.parse('2026-12-01T10:00:00+05:30');
  assert.equal(cabTimingProblem({pickupAt: '2026-12-01T11:30'}, now), 'Pickups can be booked from two hours ahead. Choose a later time.');
  assert.equal(cabTimingProblem({pickupAt: '2026-12-01T12:00'}, now), null);
  assert.match(String(cabTimingProblem({pickupAt: '2026-12-02T09:00', returnAt: '2026-12-02T09:15'}, now)), /30 minutes after pickup/);
  const base = {journeyType: 'airport_transfer', tripType: 'oneway', pickup: {placeId: 'ChIJ30iik5kbDTkR', label: 'IGI T3'}, drop: {placeId: 'ChIJ30iik5kbDTkR', label: 'IGI T3'}, pickupAt: '2026-12-02T09:00', passengers: 2};
  assert.equal(cabSearchSchema.safeParse(base).success, false, 'same pickup and drop');
  assert.equal(cabSearchSchema.safeParse({...base, drop: {placeId: 'ChIJ-other', label: 'CP'}, tripType: 'roundtrip'}).success, false, 'a round trip needs a return');
  assert.equal(cabSearchSchema.safeParse({...base, drop: {placeId: 'ChIJ-other', label: 'CP'}}).success, true);
  assert.equal(cabSearchSchema.safeParse({...base, drop: {placeId: 'ChIJ-other', label: 'CP'}, passengers: 11}).success, false);
});

test('options are priced for the customer, cheapest first, with images only from TripJack', () => {
  const options = cabOptions(quotes, supplier => supplier + 5000);
  assert.deepEqual(options.map(option => [option.id, option.supplierMinor, option.totalMinor]), [['q-uuid-1~361642', 146300, 151300], ['q-uuid-1~814845', 167200, 172200]]);
  assert.equal(options[0].image, null, 'an image from another host is dropped');
  assert.match(String(options[1].image), /^https:\/\/s3\.ap-south-1\.amazonaws\.com\/static\.tripjack\.com\//);
  assert.deepEqual(options[0].cancellation.map(rule => rule.minHours), [24, 0], 'most generous rule first');
  assert.equal(options[0].seats, 3);
});

test('the booking request carries the quote, the fare split and the passenger', () => {
  const body = cabBookingBody(quotes, 'q-uuid-1~361642', {firstName: 'Asha', lastName: 'Rao', email: 'asha@example.test', phone: '+919876543210', flightNumber: '6E 2134'}, {payUserId: '617306', email: 'desk@example.test'});
  assert.deepEqual(body.quotationInfo, {vehicleType: 'Sedan', vehicleCategory: 'Standard', quoteId: 'q-uuid-1', childQuoteId: '361642', paxCount: 3, luggageCount: 3, vendorId: 1});
  assert.deepEqual(body.pricingInfo, {netAmount: '1430.00', addonsPrice: '0.00', tjTaxAmount: '33.00', agentMarkup: 0, agentMarkupSplitup: {onwardJourneyMarkup: 0, returnJourneyMarkup: 0}, grossAmount: '1463.00'});
  assert.deepEqual(body.passengerDetail, {firstName: 'Asha', lastName: 'Rao', email: 'asha@example.test', phone: '+919876543210', flightDetails: {number: '6E2134'}});
  assert.equal(body.routeDetail, quotes.routeDetails);
  assert.equal(body.agentId, 617306);
  assert.equal(body.consent, 'yes');
  assert.throws(() => cabBookingBody(quotes, 'missing~1', {firstName: 'A', lastName: 'B', email: 'a@example.test', phone: '+919876543210'}, {payUserId: '1'}));
});

test('the customer refund follows the share TripJack refunds', () => {
  assert.equal(cabCustomerRefundMinor(151300, 1463, 1463), 151300, 'full refund returns everything paid');
  assert.equal(cabCustomerRefundMinor(151300, 731.5, 1463), 75650);
  assert.equal(cabCustomerRefundMinor(151300, 0, 1463), 0);
  assert.equal(cabCustomerRefundMinor(151300, 5, 0), 0);
});

process.env.TRAVELLER_ENCRYPTION_KEY ??= 'c'.repeat(64);
type Modules = typeof import('../src/lib/providers/tripjack-cabs') & typeof import('../src/lib/cab-booking') & typeof import('../src/lib/vault');
const compiled = build({stdin: {contents: 'export * from "./src/lib/providers/tripjack-cabs"; export {runCabJob, cabView} from "./src/lib/cab-booking"; export * from "./src/lib/vault";', resolveDir: process.cwd()}, bundle: true, platform: 'node', format: 'cjs', write: false, packages: 'external',
  plugins: [{name: 'server-only', setup(plugin) { plugin.onResolve({filter: /^server-only$/}, () => ({path: 'server-only', namespace: 'stub'})); plugin.onLoad({filter: /.*/, namespace: 'stub'}, () => ({contents: '', loader: 'js'})); }}],
}).then(result => { const loaded = {exports: {} as Modules}; new Function('module', 'exports', 'require', result.outputFiles[0].text)(loaded, loaded.exports, createRequire(import.meta.url)); return loaded.exports; });
const config = {key: 'synthetic-cabs-key', host: 'https://apitest-cabs.tripjack.com', payUserId: '617306'};
const ok = (data: unknown) => Response.json({success: true, message: 'ok', data});

test('cab settings need a key, a TripJack host and the wallet user', async () => {
  const {cabsConfig} = await compiled;
  assert.equal(cabsConfig({}), null);
  assert.equal(cabsConfig({TRIPJACK_CABS_API_KEY: 'k1'}), null, 'no wallet user');
  assert.deepEqual(cabsConfig({TRIPJACK_CABS_API_KEY: 'k1', TRIPJACK_CABS_PAY_USER_ID: '617306'}), {key: 'k1', host: 'https://apitest-cabs.tripjack.com', payUserId: '617306'});
  assert.equal(cabsConfig({TRIPJACK_CABS_API_KEY: 'k1', TRIPJACK_CABS_PAY_USER_ID: '617306', TRIPJACK_CABS_BASE_URL: 'https://evil.example'}), null);
  assert.equal(cabsConfig({TRIPJACK_CABS_API_KEY: 'k1', TRIPJACK_CABS_PAY_USER_ID: '617306', TRIPJACK_CABS_BASE_URL: 'https://tripjack.com/'})?.host, 'https://tripjack.com');
});

test('cab calls send the key header and keep only status codes on failure', async () => {
  const {cabs, cabPlaces} = await compiled;
  let seen: {url: string; init: RequestInit} | undefined;
  const places = await cabs(config, 'POST', '/cabs/v1/google-places', {input: 'igi'}, cabPlaces, {fetch: async (url, init) => { seen = {url: String(url), init: init!}; return ok({places: [{id: 'ChIJ30iik5kbDTkR', displayLabel: 'IGI Airport T3', order: 1}]}); }});
  assert.equal(seen?.url, 'https://apitest-cabs.tripjack.com/cabs/v1/google-places');
  assert.equal((seen?.init.headers as Record<string, string>).apikey, 'synthetic-cabs-key');
  assert.equal(places.places[0].id, 'ChIJ30iik5kbDTkR');
  await assert.rejects(cabs(config, 'GET', '/cabs/v1/booking/details', undefined, cabPlaces, {fetch: async () => Response.json({success: false, error: {code: '404 NOT_FOUND', message: 'Booking not Found for bookingId TJS1 belonging to a traveller'}}, {status: 400})}),
    (error: {code: string | null; httpStatus: number | null; message: string}) => error.code === '404 NOT_FOUND' && error.httpStatus === 400 && !error.message.includes('traveller'));
  await assert.rejects(cabs(config, 'POST', '/cabs/v9/anything', {}, cabPlaces, {fetch: async () => ok({})}), /Invalid cab request/);
});

async function database() {
  const db = new PGlite();
  await db.exec(`CREATE TABLE pricing_rules (id uuid PRIMARY KEY, product text NOT NULL CHECK(product IN ('FLIGHT','HOTEL')));
    CREATE TABLE orders (id uuid PRIMARY KEY, product text NOT NULL CHECK(product IN ('FLIGHT','HOTEL')), status text, guests_encrypted text, quote_id uuid, supplier_minor bigint, total_minor bigint, supplier_booking_id text, supplier_status text, revision integer NOT NULL DEFAULT 1, updated_at timestamptz);
    CREATE TABLE supplier_searches (id uuid PRIMARY KEY, results jsonb);
    CREATE TABLE supplier_quotes (id uuid PRIMARY KEY, search_id uuid, selection jsonb);
    CREATE TABLE payments (id uuid PRIMARY KEY, order_id uuid, status text, amount_minor bigint);
    CREATE TABLE outbox_events (id uuid PRIMARY KEY, aggregate_id uuid, event_type text, payload jsonb);`);
  await db.exec(await readFile('db/038-cab-booking.sql', 'utf8'));
  const adapt = (client: {query: PGlite['query']}) => ({query: async (sql: string, values?: unknown[]) => { const result = await client.query(sql, values as never[]); return {rows: result.rows as never[], rowCount: result.affectedRows ?? result.rows.length}; }});
  return {db, client: adapt(db), transaction: <T,>(work: (tx: ReturnType<typeof adapt>) => Promise<T>) => db.transaction(tx => work(adapt(tx)))};
}
async function paidCab(db: PGlite) {
  const {seal} = await compiled;
  const order = randomUUID(), quote = randomUUID(), search = randomUUID();
  await db.query('INSERT INTO supplier_searches VALUES ($1,$2)', [search, {quotes}]);
  await db.query('INSERT INTO supplier_quotes VALUES ($1,$2,$3)', [quote, search, {optionId: 'q-uuid-1~361642', flightNumber: '6E 2134'}]);
  await db.query("INSERT INTO orders(id,product,status,guests_encrypted,quote_id,supplier_minor,total_minor) VALUES ($1,'CAB','PAID',$2,$3,146300,151300)", [order, seal({email: 'asha@example.test', phone: '+919876543210', travellers: [{ti: 'Ms', pt: 'ADULT', fN: 'Asha', lN: 'Rao'}]}, order), quote]);
  await db.query("INSERT INTO payments VALUES ($1,$2,'CAPTURED',151300)", [randomUUID(), order]);
  await db.query('INSERT INTO cab_bookings(order_id) VALUES ($1)', [order]);
  return order;
}
function cabsFake(options: {book?: 'ok' | 'lost' | 'higher'; pay?: 'ok' | 'lost' | 'rejected'; detail?: string} = {}) {
  const calls: {path: string; body?: unknown}[] = [];
  return {calls, fetch: (async (url: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(url)).pathname; calls.push({path, body: init?.body ? JSON.parse(String(init.body)) : undefined});
    if (path === '/cabs/v2/booking') {
      if (options.book === 'lost') throw new TypeError('socket hang up');
      return ok({id: 'TJS8084864058222', status: 'PAYMENT_PENDING', totalPrice: options.book === 'higher' ? 1600 : 1463, currency: 'INR', trackingLink: 'https://tripassist.in/cabs/track?bookingId=abc'});
    }
    if (path === '/cabs/v1/payment/create') {
      if (options.pay === 'lost') throw new TypeError('socket hang up');
      if (options.pay === 'rejected') return Response.json({success: false, error: {code: 'INSUFFICIENT_BALANCE', message: 'Low wallet'}}, {status: 400});
      return ok({status: 'SUCCESS'});
    }
    return ok([{order: {bookingId: 'TJS8084864058222', status: options.detail ?? 'PAYMENT_SUCCESS', paymentStatus: options.detail ? 'PENDING' : 'SUCCESS', rideStatus: 'NOT_STARTED', trackingLink: 'https://tripassist.in/cabs/track?bookingId=abc', helpline: 'Call our 24/7 helpline'}}]);
  }) as typeof fetch};
}

test('a paid cab is booked once, paid once from the wallet and confirmed with a tracking link', async () => {
  const {runCabJob, cabView} = await compiled;
  const {db, client, transaction} = await database();
  const order = await paidCab(db), fake = cabsFake();
  assert.equal(await runCabJob({config, fetch: fake.fetch, db: client, transaction}), true);
  assert.deepEqual(fake.calls.map(call => call.path), ['/cabs/v2/booking', '/cabs/v1/payment/create', '/cabs/v1/booking/details']);
  assert.deepEqual(fake.calls[1].body, {amount: 1463, payUserId: '617306', paymentMedium: 'WALLET', bookingId: 'TJS8084864058222', opType: 'DEBIT', product: 'CAB', transactionType: 'PAID_FOR_ORDER'});
  assert.equal((fake.calls[0].body as {passengerDetail: {firstName: string}}).passengerDetail.firstName, 'Asha');
  assert.deepEqual((await db.query('SELECT status,supplier_booking_id FROM orders WHERE id=$1', [order])).rows, [{status: 'CONFIRMED', supplier_booking_id: 'TJS8084864058222'}]);
  assert.deepEqual((await db.query('SELECT event_type FROM outbox_events')).rows, [{event_type: 'booking.confirmed'}]);
  const view = await cabView(order, client);
  assert.deepEqual(view, {status: 'CONFIRMED', supplierBookingId: 'TJS8084864058222', trackingLink: 'https://tripassist.in/cabs/track?bookingId=abc', rideStatus: 'NOT_STARTED', refundDueMinor: null, helpline: 'Call our 24/7 helpline'});
  assert.equal(await runCabJob({config, fetch: fake.fetch, db: client, transaction}), false, 'nothing left to do');
  await db.close();
});

test('a lost booking reply is never booked again and goes to a person', async () => {
  const {runCabJob} = await compiled;
  const {db, client, transaction} = await database();
  const order = await paidCab(db), fake = cabsFake({book: 'lost'});
  await runCabJob({config, fetch: fake.fetch, db: client, transaction});
  await db.query("UPDATE cab_bookings SET next_attempt=now()");
  await runCabJob({config, fetch: fake.fetch, db: client, transaction});
  assert.deepEqual(fake.calls.map(call => call.path), ['/cabs/v2/booking']);
  assert.deepEqual((await db.query('SELECT o.status AS "order",c.status,c.book_attempted FROM orders o JOIN cab_bookings c ON c.order_id=o.id WHERE o.id=$1', [order])).rows, [{order: 'MANUAL_REVIEW', status: 'REVIEW', book_attempted: true}]);
  assert.deepEqual((await db.query('SELECT event_type FROM outbox_events')).rows, [{event_type: 'booking.review_required'}]);
  await db.close();
});

test('a higher fare at booking or a refused wallet payment is never paid and is reported for a refund', async () => {
  const {runCabJob} = await compiled;
  for (const [options, paths] of [[{book: 'higher'}, ['/cabs/v2/booking']], [{pay: 'rejected'}, ['/cabs/v2/booking', '/cabs/v1/payment/create']]] as const) {
    const {db, client, transaction} = await database();
    const order = await paidCab(db), fake = cabsFake(options);
    await runCabJob({config, fetch: fake.fetch, db: client, transaction});
    assert.deepEqual(fake.calls.map(call => call.path), paths);
    assert.deepEqual((await db.query('SELECT o.status AS "order",c.status FROM orders o JOIN cab_bookings c ON c.order_id=o.id WHERE o.id=$1', [order])).rows, [{order: 'BOOKING_FAILED', status: 'FAILED'}]);
    assert.deepEqual((await db.query('SELECT event_type FROM outbox_events')).rows, [{event_type: 'booking.failed'}]);
    await db.close();
  }
});

test('a lost payment reply is checked, never paid twice', async () => {
  const {runCabJob} = await compiled;
  const {db, client, transaction} = await database();
  const order = await paidCab(db), fake = cabsFake({pay: 'lost', detail: 'PAYMENT_PENDING'});
  await runCabJob({config, fetch: fake.fetch, db: client, transaction});
  assert.deepEqual((await db.query('SELECT status,pay_attempted FROM cab_bookings WHERE order_id=$1', [order])).rows, [{status: 'PAYING', pay_attempted: true}]);
  await db.query("UPDATE cab_bookings SET next_attempt=now()");
  const settled = cabsFake();
  await runCabJob({config, fetch: settled.fetch, db: client, transaction});
  assert.deepEqual(settled.calls.map(call => call.path), ['/cabs/v1/booking/details'], 'the second run only reads the booking');
  assert.deepEqual((await db.query('SELECT status FROM orders WHERE id=$1', [order])).rows, [{status: 'CONFIRMED'}]);
  await db.close();
});

test('the cab migration allows cab orders and keeps the other products', async () => {
  const {db} = await database();
  await db.query("INSERT INTO orders(id,product) VALUES ($1,'CAB'),($2,'FLIGHT'),($3,'HOTEL')", [randomUUID(), randomUUID(), randomUUID()]);
  await assert.rejects(db.query("INSERT INTO orders(id,product) VALUES ($1,'BUS')", [randomUUID()]));
  await db.query("INSERT INTO pricing_rules(id,product) VALUES ($1,'CAB')", [randomUUID()]);
  await db.close();
});
