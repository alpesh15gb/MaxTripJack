import test from 'node:test';
import assert from 'node:assert/strict';
import {flightTicket, ticketNotes} from '../src/lib/flight-ticket';

const point = (code: string, city: string, country = 'India', terminal?: string) => ({code, city, name: `${city} Airport`, country, ...(terminal ? {terminal} : {})});
const segment = (id: string, number: string, from: object, to: object, dt: string, at: string) => ({id, fD: {aI: {code: '6E', name: 'IndiGo'}, fN: number}, da: from, aa: to, dt, at, duration: 90, stops: 0});

test('the e-ticket shows journeys, layovers, PNRs and baggage from the supplier booking', () => {
  const supplier = {itemInfos: {AIR: {
    tripInfos: [{sI: [segment('a', '1', point('HYD', 'Hyderabad'), point('BOM', 'Mumbai', 'India', '2'), '2026-12-05T09:30', '2026-12-05T11:00'), segment('b', '2', point('BOM', 'Mumbai', 'India', '2'), point('MLE', 'Malé', 'Maldives'), '2026-12-05T13:00', '2026-12-05T15:00')], totalPriceList: [{fd: {ADULT: {cc: 'ECONOMY', rT: 0, bI: {iB: '20 Kg', cB: '7 Kg'}}}}]}],
    travellerInfos: [{ti: 'Ms', fN: 'Synthetic', lN: 'Guest', pt: 'ADULT', pnrDetails: {'HYD-BOM': 'PNR001', 'BOM-MLE': 'PNR001'}, ticketNumberDetails: {'HYD-BOM': '1'}, ssrSeatInfos: [{key: 'b', code: '3C'}]}],
  }}};
  const ticket = flightTicket({supplier, review: {}, travellers: [], reference: 'MT-1', createdAt: '2026-11-26T08:23:00Z', criteria: {from: 'HYD', to: 'MLE', date: '2026-12-05'}, status: 'CONFIRMED'});
  assert.equal(ticket.tripType, 'One Way');
  assert.equal(ticket.pnr, 'PNR001');
  assert.equal(ticket.journeys[0].title, 'HYDERABAD > MALÉ (VIA MUMBAI)');
  assert.deepEqual(ticket.journeys[0].layovers, ['Layover in Mumbai (Terminal 2): 2h']);
  assert.equal(ticket.journeys[0].segments[0].refundable, 'Non-refundable');
  assert.equal(ticket.international, true);
  assert.deepEqual(ticket.passengers.map(row => [row.sector, row.baggage, row.status]), [['HYD - BOM', '20 Kg | 7 Kg', 'Ticketed'], ['BOM - MLE', '20 Kg | 7 Kg', 'Confirmed']]);
  assert.ok(!('barcode' in ticket.passengers[0]), 'the e-ticket carries no app-generated boarding barcode');
  assert.equal(ticket.seatsNote, 'Seats as selected at booking');
  assert.ok(ticketNotes(ticket).some(note => /Airline PNR shown for each flight/.test(note)));
  assert.ok(ticketNotes(ticket).some(note => /not a boarding pass/.test(note)));
  assert.ok(ticketNotes(ticket).some(note => /IndiGo recommends .* 4 hours.*75 minutes.*25 minutes/.test(note)), 'IndiGo international deadlines');
  assert.ok(ticketNotes(ticket).some(note => note.includes('Ticket numbers have not been issued')));
});

test('domestic tickets use domestic airport guidance and never claim a PNR that is missing', () => {
  const supplier = {itemInfos: {AIR: {tripInfos: [{sI: [segment('a', '1', point('HYD', 'Hyderabad'), point('DEL', 'New Delhi'), '2026-12-05T09:30', '2026-12-05T11:30')]}], travellerInfos: [{fN: 'A', lN: 'B', pt: 'ADULT'}]}}};
  const ticket = flightTicket({supplier, review: {}, travellers: [], reference: 'MT-2', createdAt: '2026-11-26T08:23:00Z', criteria: {}, status: 'TICKETED'});
  assert.equal(ticket.international, false);
  assert.equal(ticket.pnr, 'Pending');
  assert.equal(ticket.passengers[0].baggage, 'Not supplied | Not supplied');
  const notes = ticketNotes(ticket);
  assert.match(notes[0], /IndiGo recommends .* 2 hours.*Check-in counters close 60 minutes/, 'IndiGo domestic check-in closes 60 minutes before departure');
  assert.ok(!notes.some(note => note.includes('Airline PNR')));
});

const roundTrip = (people: object[]) => ({itemInfos: {AIR: {
  tripInfos: [
    {sI: [segment('a', '1', point('HYD', 'Hyderabad'), point('DEL', 'New Delhi'), '2026-12-05T09:30', '2026-12-05T11:30')]},
    {sI: [segment('b', '2', point('DEL', 'New Delhi'), point('HYD', 'Hyderabad'), '2026-12-09T09:30', '2026-12-09T11:30')]},
  ],
  travellerInfos: people,
}}});
const people = [{fN: 'Asha', lN: 'Rao', pt: 'ADULT', pnrDetails: {'HYD-DEL': 'P1', 'DEL-HYD': 'P1'}}, {fN: 'Ravi', lN: 'Rao', pt: 'ADULT', pnrDetails: {'HYD-DEL': 'P1', 'DEL-HYD': 'P1'}}];
const base = {review: {}, travellers: [], reference: 'MT-3', createdAt: '2026-11-26T08:23:00Z', criteria: {from: 'HYD', to: 'DEL', date: '2026-12-05', returnDate: '2026-12-09'}};

test('a partial cancellation cancels only the named passenger on that journey', () => {
  const ticket = flightTicket({...base, supplier: roundTrip(people), status: 'TICKETED', cancellation: {orderCancelled: false, pending: false, paidMinor: 1000000, refunds: [],
    records: [{scope: {units: ['1:1'], trips: [{src: 'DEL', dest: 'HYD', departureDate: '2026-12-09', travellers: [{fn: 'Ravi', ln: 'Rao'}]}]}, refundMinor: 300000, penaltyMinor: 50000, amendmentId: 'AMD1', confirmedAt: '2026-11-28T06:10:00Z'}]}});
  assert.equal(ticket.state, 'PARTLY_CANCELLED');
  assert.deepEqual(ticket.passengers.map(row => [row.name, row.sector, row.status]), [
    ['ASHA RAO', 'HYD - DEL', 'Ticketed'], ['ASHA RAO', 'DEL - HYD', 'Ticketed'],
    ['RAVI RAO', 'HYD - DEL', 'Ticketed'], ['RAVI RAO', 'DEL - HYD', 'Cancelled'],
  ]);
  assert.equal(ticket.journeys[1].cancelled, false, 'a journey is cancelled only when every passenger on it is');
  assert.deepEqual(ticket.cancellation?.cancelled, ['New Delhi to Hyderabad, Wed, 09 Dec 2026: RAVI RAO']);
  const summary = Object.fromEntries(ticket.cancellation!.summary.map(item => [item.label, item.value]));
  assert.equal(summary['REFUND AMOUNT'], 'INR 3,000.00');
  assert.equal(summary['CANCELLATION CHARGES'], 'INR 500.00');
  assert.equal(summary['REFUND STATUS'], 'Not started yet');
  assert.match(ticketNotes(ticket)[0], /Only rows marked Ticketed or Confirmed/);
});

test('a cancelled booking marks every row cancelled, and is never presented as valid for travel', () => {
  const ticket = flightTicket({...base, supplier: roundTrip(people), status: 'CANCELLED', cancellation: {orderCancelled: true, pending: false, paidMinor: null, refunds: [{status: 'COMPLETED', amountMinor: 200000}, {status: 'PROCESSING', amountMinor: 100000}],
    records: [{scope: null, refundMinor: null, penaltyMinor: null, amendmentId: null, confirmedAt: null}]}});
  assert.equal(ticket.state, 'CANCELLED');
  assert.ok(ticket.passengers.every(row => row.status === 'Cancelled'));
  assert.ok(ticket.journeys.every(journey => journey.cancelled));
  const summary = Object.fromEntries(ticket.cancellation!.summary.map(item => [item.label, item.value]));
  assert.equal(summary['REFUND AMOUNT'], 'To be confirmed', 'a missing supplier amount is not shown as zero');
  assert.equal(summary['REFUND STATUS'], 'In progress (INR 2,000.00 refunded so far)');
  assert.equal(summary['AMOUNT PAID'], undefined);
  assert.deepEqual(ticket.cancellation?.cancelled, ['All passengers and flights on this booking']);
  const notes = ticketNotes(ticket);
  assert.match(notes[0], /not valid for travel/);
  assert.ok(!notes.some(note => /reach the airport|barcode/i.test(note)));
});

test('a cancellation still in progress keeps the ticket valid and says so', () => {
  const ticket = flightTicket({...base, supplier: roundTrip(people), status: 'TICKETED', cancellation: {orderCancelled: false, pending: true, paidMinor: null, refunds: [], records: []}});
  assert.equal(ticket.state, 'ACTIVE');
  assert.equal(ticket.cancellation, null);
  assert.ok(ticket.passengers.every(row => row.status === 'Ticketed' && !row.cancellationPending), 'without the request scope no row is marked');
  assert.match(ticketNotes(ticket)[0], /cancellation request .* in progress/);
});

test('each leg shows only its own airline PNR, never one copied from another leg', () => {
  const supplier = {itemInfos: {AIR: {
    tripInfos: [{sI: [segment('a', '1', point('HYD', 'Hyderabad'), point('BOM', 'Mumbai'), '2026-12-05T09:30', '2026-12-05T11:00'), {...segment('b', '2', point('BOM', 'Mumbai'), point('DXB', 'Dubai', 'United Arab Emirates'), '2026-12-05T13:00', '2026-12-05T15:00'), fD: {aI: {code: 'EK', name: 'Emirates'}, fN: '501'}}]}],
    travellerInfos: [{fN: 'Asha', lN: 'Rao', pt: 'ADULT', pnrDetails: {'HYD-BOM': 'INDIGO1'}}],
  }}};
  const ticket = flightTicket({supplier, review: {}, travellers: [], reference: 'MT-4', createdAt: '2026-11-26T08:23:00Z', criteria: {}, status: 'TICKETED'});
  assert.deepEqual(ticket.passengers.map(row => [row.sector, row.pnr]), [['HYD - BOM', 'INDIGO1'], ['BOM - DXB', 'Pending']]);
  const notes = ticketNotes(ticket);
  assert.ok(notes.some(note => /3 hours.*deadlines are set by each airline/.test(note)), 'a mixed-airline trip gets no invented cutoff');
  assert.ok(!notes.some(note => /minutes/.test(note)));
});

test('a requested cancellation marks only its rows, separately from confirmed ones', () => {
  const ticket = flightTicket({...base, supplier: roundTrip(people), status: 'TICKETED', cancellation: {orderCancelled: false, pending: true, paidMinor: 1000000, refunds: [],
    records: [{scope: {units: ['1:1'], trips: [{src: 'DEL', dest: 'HYD', departureDate: '2026-12-09', travellers: [{fn: 'Ravi', ln: 'Rao'}]}]}, refundMinor: 300000, penaltyMinor: 50000, amendmentId: 'AMD1', confirmedAt: '2026-11-28T06:10:00Z'}],
    pendingScopes: [{units: ['1:0'], trips: [{src: 'DEL', dest: 'HYD', departureDate: '2026-12-09', travellers: [{fn: 'Asha', ln: 'Rao'}]}]}]}});
  assert.equal(ticket.state, 'PARTLY_CANCELLED', 'a request awaiting confirmation does not count as cancelled');
  assert.deepEqual(ticket.passengers.map(row => row.status), ['Ticketed', 'Cancellation requested', 'Ticketed', 'Cancelled']);
  assert.equal(ticket.journeys[1].cancelled, false);
  assert.deepEqual(ticket.cancellation?.cancelled, ['New Delhi to Hyderabad, Wed, 09 Dec 2026: RAVI RAO'], 'the pending passenger is not listed as cancelled');
  assert.equal(ticket.pendingCancellation, true);
  const notes = ticketNotes(ticket);
  assert.ok(notes.some(note => /Only rows marked Ticketed or Confirmed/.test(note)));
  assert.ok(notes.some(note => /rows marked Cancellation requested.*remain booked and valid for travel/.test(note)));
});

test('a completed refund smaller than the agreed amount is a partial refund', () => {
  const ticket = flightTicket({...base, supplier: roundTrip(people), status: 'CANCELLED', cancellation: {orderCancelled: true, pending: false, paidMinor: 1000000, refunds: [{status: 'COMPLETED', amountMinor: 200000}],
    records: [{scope: null, refundMinor: 500000, penaltyMinor: 500000, amendmentId: 'AMD2', confirmedAt: '2026-11-28T06:10:00Z'}]}});
  const summary = Object.fromEntries(ticket.cancellation!.summary.map(item => [item.label, item.value]));
  assert.equal(summary['REFUND STATUS'], 'Partly refunded');
  assert.equal(summary['REFUNDED SO FAR'], 'INR 2,000.00');
  assert.equal(summary['REFUND AMOUNT'], 'INR 5,000.00');
  const full = flightTicket({...base, supplier: roundTrip(people), status: 'CANCELLED', cancellation: {orderCancelled: true, pending: false, paidMinor: 1000000, refunds: [{status: 'COMPLETED', amountMinor: 500000}],
    records: [{scope: null, refundMinor: 500000, penaltyMinor: 500000, amendmentId: 'AMD2', confirmedAt: '2026-11-28T06:10:00Z'}]}});
  assert.equal(Object.fromEntries(full.cancellation!.summary.map(item => [item.label, item.value]))['REFUND STATUS'], 'Refunded INR 5,000.00');
});
