import {test, expect, bookingId, expectNoHorizontalOverflow, capture} from './fixtures';

// Synthetic data only. No TripJack, payment or map service is contacted.
const searchId = '44444444-4444-4444-8444-444444444444';
const option = (id: string, label: string, totalMinor: number) => ({id, label, vehicleType: label.split(' ').at(-1), category: 'Standard', similar: `${label} or similar`, image: null, seats: 3, bags: 3, supplierMinor: totalMinor - 5000, totalMinor,
  waitingTime: '60 Min Free Waiting', inclusions: ['All inclusive pricing', 'Meet and greet at arrivals'], exclusions: ['Extra stops'], meetAndGreet: [],
  cancellation: [{minHours: 24, refundPercentage: 100, description: 'Full refund up to 24 hours before pickup'}, {minHours: 0, refundPercentage: 0, description: 'No refund within 24 hours of pickup'}]});
const places = {GET: {body: {places: [{placeId: 'ChIJ-igi-t3', label: 'IGI Airport Terminal 3, Delhi'}, {placeId: 'ChIJ-cp', label: 'Connaught Place, New Delhi'}]}}};

test('a cab is searched, chosen and paid, then followed in My Trips', async ({page, provider}, testInfo) => {
  provider.overrides['GET /api/cabs/places'] = places.GET;
  provider.overrides['POST /api/cabs/quotes'] = {body: {searchId, expiresAt: new Date(Date.now() + 1_200_000).toISOString(), journey: {distance: '19 Km', durationMinutes: 38, pickup: 'IGI Airport Terminal 3, Delhi', drop: 'Connaught Place, New Delhi'},
    options: [option('q1~361642', 'Standard Sedan', 151300), option('q1~814845', 'Standard Minivan', 172200)]}};
  provider.overrides['POST /api/cabs/checkout'] = {body: {bookingId, orderId: 'order_SYNTHETICONLY', keyId: 'rzp_test_SYNTHETICONLY', amount: 151300, currency: 'INR'}};
  provider.overrides[`GET /api/bookings/${bookingId}/details`] = {body: {id: bookingId, reference: 'MT-CAB1', product: 'CAB', status: 'PAID', currency: 'INR', totalMinor: '151300', paymentStatus: 'CAPTURED', createdAt: new Date().toISOString(),
    itinerary: {journeyType: 'airport_transfer', tripType: 'oneway', pickup: 'IGI Airport Terminal 3, Delhi', drop: 'Connaught Place, New Delhi', pickupAt: '2026-12-20T09:00', passengers: 2, vehicle: 'Standard Sedan'},
    passengers: [{name: 'Asha Rao', pnrs: [], tickets: []}], refunds: [], cab: {status: 'PENDING', supplierBookingId: null, trackingLink: null, rideStatus: null, refundDueMinor: null, helpline: null}}};
  await page.goto('/cabs');
  const search = page.getByRole('form', {name: 'Search cabs'});
  await search.getByRole('combobox', {name: 'Pickup'}).fill('igi');
  await page.getByRole('option', {name: 'IGI Airport Terminal 3, Delhi'}).click();
  await search.getByRole('combobox', {name: 'Drop-off'}).fill('connaught');
  await page.getByRole('option', {name: 'Connaught Place, New Delhi'}).click();
  await search.getByLabel('Pickup date & time').fill('2026-12-20T09:00');
  await search.getByLabel('Passengers').selectOption('2');
  await search.getByRole('button', {name: 'Search cabs'}).click();
  await expect(page.getByRole('heading', {name: '2 cabs for your trip'})).toBeVisible();
  expect(provider.requests('/api/cabs/quotes')[0].body).toEqual({journeyType: 'airport_transfer', tripType: 'oneway', pickup: {placeId: 'ChIJ-igi-t3', label: 'IGI Airport Terminal 3, Delhi'}, drop: {placeId: 'ChIJ-cp', label: 'Connaught Place, New Delhi'}, pickupAt: '2026-12-20T09:00', passengers: 2});
  await expect(page.getByRole('article', {name: 'Standard Sedan'})).toContainText('₹1,513');
  await expectNoHorizontalOverflow(page);
  await page.getByRole('article', {name: 'Standard Sedan'}).getByRole('button', {name: 'Select'}).click();
  const details = page.getByRole('form', {name: 'Passenger details'});
  await expect(details).toContainText('Full refund up to 24 hours before pickup');
  await capture(page, testInfo, 'cab-options-and-details');
  await details.getByLabel('Title').selectOption('Ms');
  await details.getByLabel('First name').fill('Asha');
  await details.getByLabel('Last name').fill('Rao');
  await details.getByLabel('Email').fill('asha@example.test');
  await details.getByLabel('Mobile number').fill('98765 43210');
  await details.getByLabel(/Flight number/).fill('6E 2134');
  await details.getByRole('button', {name: 'Pay ₹1,513'}).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as {__syntheticGateway?: {opens: string[]}}).__syntheticGateway?.opens.length ?? 0)).toBe(1);
  expect(provider.requests('/api/cabs/checkout')[0].body).toEqual({searchId, optionId: 'q1~361642', acceptedTotalMinor: 151300,
    passenger: {title: 'Ms', firstName: 'Asha', lastName: 'Rao', email: 'asha@example.test', phone: '9876543210', flightNumber: '6E 2134'}});
  await page.evaluate(() => (window as unknown as {__syntheticGateway: {complete: () => unknown}}).__syntheticGateway.complete());
  await page.waitForURL(`**/my-trips/${bookingId}`);
  expect(provider.requests('/api/payments/verify')[0].body).toMatchObject({bookingId, razorpay_order_id: 'order_SYNTHETICONLY'});
  await expect(page.getByRole('region', {name: /Standard Sedan/})).toContainText('We’re booking your cab with TripJack');
});

test('a confirmed cab shows tracking and can be cancelled after seeing the refund', async ({page, provider}, testInfo) => {
  const booking = (status: string, cab: Record<string, unknown>) => ({body: {id: bookingId, reference: 'MT-CAB1', product: 'CAB', status, currency: 'INR', totalMinor: '151300', paymentStatus: 'CAPTURED', createdAt: new Date().toISOString(),
    itinerary: {journeyType: 'airport_transfer', tripType: 'oneway', pickup: 'IGI Airport Terminal 3, Delhi', drop: 'Connaught Place, New Delhi', pickupAt: '2026-12-20T09:00', passengers: 2, vehicle: 'Standard Sedan', similar: 'Toyota Etios or similar'},
    passengers: [{name: 'Asha Rao', pnrs: [], tickets: []}], refunds: [], cab: {supplierBookingId: 'TJS8084864058222', rideStatus: 'NOT_STARTED', helpline: null, refundDueMinor: null, trackingLink: null, ...cab}}});
  provider.overrides[`GET /api/bookings/${bookingId}/details`] = booking('CONFIRMED', {status: 'CONFIRMED', trackingLink: 'https://tripassist.in/cabs/track?bookingId=synthetic'});
  provider.overrides[`GET /api/bookings/${bookingId}/cab-cancellation`] = {body: {refundMinor: 151300, paidMinor: 151300, description: '100% refund till 24 hours before departure'}};
  provider.overrides[`POST /api/bookings/${bookingId}/cab-cancellation`] = {body: {status: 'CANCELLED', refundMinor: 151300}};
  await page.goto(`/my-trips/${bookingId}`);
  const card = page.getByRole('region', {name: /Standard Sedan/});
  await expect(card).toContainText('TJS8084864058222');
  await expect(card.getByRole('link', {name: 'Track your cab'})).toHaveAttribute('href', 'https://tripassist.in/cabs/track?bookingId=synthetic');
  await expect(page.getByRole('heading', {name: 'Your cab is booked.'})).toBeVisible();
  await page.locator('.trip-management summary').click();
  await page.getByRole('button', {name: 'Check cancellation refund'}).click();
  await expect(page.locator('.cab-cancel')).toContainText('you get back ₹1,513 of ₹1,513');
  await capture(page, testInfo, 'cab-confirmed-cancel');
  expect(provider.requests(`/api/bookings/${bookingId}/cab-cancellation`).filter(call => call.method === 'POST')).toHaveLength(0);
  provider.overrides[`GET /api/bookings/${bookingId}/details`] = booking('CANCELLED', {status: 'CANCELLED', refundDueMinor: 151300});
  await page.getByRole('button', {name: 'Cancel cab'}).click();
  await expect.poll(() => provider.requests(`/api/bookings/${bookingId}/cab-cancellation`).filter(call => call.method === 'POST').length).toBe(1);
  expect(provider.requests(`/api/bookings/${bookingId}/cab-cancellation`).find(call => call.method === 'POST')?.body).toEqual({acceptedRefundMinor: 151300});
  await expect(page.getByRole('region', {name: /Standard Sedan/})).toContainText('Our team will refund ₹1,513 to your original payment method.');
});
