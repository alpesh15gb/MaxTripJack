import type {Page} from '@playwright/test';
import {test, expect, openFlightSearch, continueToTravellerDetails, departure, bookingId, quoteId, expectNoHorizontalOverflow} from './fixtures';

// Synthetic data only. No TripSafe, supplier or payment service is contacted.
const endpoint = '/api/travel/checkout-insurance';
const plan = {planName: 'Classic Super', coverage: '$50,000', insurer: 'ABHI', priceMinor: 52900, startDate: departure, endDate: departure, travellers: 1,
  benefits: [{name: 'Emergency medical expenses', sumInsured: 'Upto $50,000'}, {name: 'Loss of passport'}], tnc: {insurance: 'https://static.tripjack.com/COI/ABHI_T&Cs.pdf', tripjack: 'https://www.tripsafe.in/tripsafe-termsandconditions'}};

async function reviewWithTraveller(page: Page) {
  await openFlightSearch(page);
  await page.locator('.flight-shopping-list .fare-comparison-trigger').first().click();
  await page.getByRole('button', {name: 'Check fare & continue', exact: true}).first().click();
  await continueToTravellerDetails(page);
  const form = page.getByRole('form', {name: 'Review and travellers'});
  await form.getByLabel('First name', {exact: true}).fill('Aarav');
  await form.getByLabel('Last name', {exact: true}).fill('Example');
  return form;
}

test('travel insurance is priced from dates of birth, updates the total and can be removed', async ({page, provider}) => {
  provider.overrides[`GET ${endpoint}`] = {body: {available: true, travellers: 1, startDate: departure, endDate: departure, journeyType: 'DOMESTIC', selected: null}};
  const form = await reviewWithTraveller(page);
  const card = form.getByRole('region', {name: /Travel insurance/});
  await expect(card).toBeVisible();
  await card.getByRole('checkbox', {name: /Add travel insurance/}).check();
  // A date of birth becomes required for every traveller.
  await expect(form.locator('[name="dob-0"]')).toHaveAttribute('required', '');
  await expect(card.getByRole('status')).toContainText('Enter a date of birth for each traveller');
  expect(provider.requests(endpoint).filter(call => call.method === 'POST')).toHaveLength(0);
  provider.overrides[`POST ${endpoint}`] = {body: {quoteId, totalMinor: 706900, insurance: plan}};
  await form.locator('[name="dob-0"]').fill('1990-05-14');
  await form.locator('[name="dob-0"]').dispatchEvent('change');
  await expect.poll(() => provider.requests(endpoint).filter(call => call.method === 'POST').length).toBe(1);
  expect(provider.requests(endpoint).find(call => call.method === 'POST')?.body).toEqual({quoteId, dobs: ['1990-05-14']});
  await expect(card).toContainText('Classic Super');
  await expect(card).toContainText('₹529');
  await expect(card.getByRole('link', {name: 'insurer’s terms'})).toHaveAttribute('href', plan.tnc.insurance);
  await expect(page.locator('#booking-summary')).toContainText('₹7,069');
  provider.overrides[`POST ${endpoint}`] = {body: {quoteId, totalMinor: 654000, insurance: null}};
  await card.getByRole('checkbox', {name: /Add travel insurance/}).uncheck();
  await expect.poll(() => provider.requests(endpoint).filter(call => call.method === 'POST').length).toBe(2);
  expect(provider.requests(endpoint).filter(call => call.method === 'POST')[1].body).toEqual({quoteId, dobs: null});
  await expect(card.getByRole('status')).toContainText('Travel insurance removed');
  expect(provider.requests('/api/payments/create')).toHaveLength(0);
  await expectNoHorizontalOverflow(page);
});

test('insurance is not offered when TripSafe is unavailable for the trip', async ({page, provider}) => {
  provider.overrides[`GET ${endpoint}`] = {body: {available: false, reason: 'Travel insurance is not available for this destination.'}};
  const form = await reviewWithTraveller(page);
  await expect(form.locator('[name="dob-0"]')).not.toHaveAttribute('required', '');
  await expect(form.getByRole('region', {name: /Travel insurance/})).toHaveCount(0);
});

test('My Trips shows issued policies with certificate links, and a clear note when issuing failed', async ({page, provider}) => {
  const details = (insurance: unknown) => ({body: {id: bookingId, reference: 'MT-INSURED', product: 'FLIGHT', status: 'TICKETED', currency: 'INR', totalMinor: '706900', paymentStatus: 'CAPTURED', createdAt: new Date().toISOString(),
    itinerary: {from: 'BOM', to: 'DEL', date: departure, adults: 1}, passengers: [{name: 'AARAV EXAMPLE', pnrs: ['SYN123'], tickets: ['0981234567890']}], refunds: [], insurance}});
  provider.overrides[`GET /api/bookings/${bookingId}/details`] = details({status: 'ISSUED', priceMinor: 52900, plan: 'Classic Super', policies: [{name: 'AARAV EXAMPLE', policyId: 'TSON11034765'}]});
  await page.goto(`/my-trips/${bookingId}`);
  const card = page.getByRole('region', {name: /Travel insurance/});
  await expect(card).toContainText('Classic Super');
  await expect(card).toContainText('Policy TSON11034765');
  await expect(card.getByRole('link', {name: 'Certificate (PDF)'})).toHaveAttribute('href', `/api/bookings/${bookingId}/insurance-certificate?policy=TSON11034765`);
  provider.overrides[`GET /api/bookings/${bookingId}/details`] = details({status: 'FAILED', priceMinor: 52900, plan: null, policies: []});
  await page.reload();
  await expect(page.getByRole('region', {name: /Travel insurance/})).toContainText('We could not issue your travel insurance. Your flight booking is not affected. Our team will refund ₹529');
});
