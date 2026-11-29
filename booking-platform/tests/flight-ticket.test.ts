import test from 'node:test';
import assert from 'node:assert/strict';
import {boardingPassData, flightTicket, ticketNotes} from '../src/lib/flight-ticket';

test('boarding-pass data follows the 60-character IATA BCBP mandatory layout', () => {
  const data = boardingPassData({lastName: 'Traveller', firstName: 'Synthetic', title: 'Mr', pnr: 'SYN123', from: 'HYD', to: 'BOM', carrier: '6E', flightNumber: '6364', departure: '2026-12-05T09:30', cabin: 'Economy', seat: '12A'});
  assert.equal(data.length, 60);
  assert.equal(data.slice(0, 2), 'M1');
  assert.equal(data.slice(2, 22), 'TRAVELLER/SYNTHETIC ');
  assert.equal(data[22], 'E');
  assert.equal(data.slice(23, 30), 'SYN123 ');
  assert.equal(data.slice(30, 39), 'HYDBOM6E ');
  assert.equal(data.slice(39, 44), '6364 ');
  assert.equal(data.slice(44, 47), '339', 'day of year for 5 December');
  assert.equal(data[47], 'Y');
  assert.equal(data.slice(48, 52), '012A');
  assert.equal(data.slice(57), '000');
});

test('short flight numbers are zero-padded and cabins map to compartment codes', () => {
  const data = boardingPassData({lastName: 'Guest', firstName: 'A', pnr: 'ABC', from: 'DEL', to: 'BOM', carrier: 'AI', flightNumber: '9', departure: '2026-01-01T06:00', cabin: 'Business'});
  assert.equal(data.slice(39, 44), '0009 ');
  assert.equal(data.slice(44, 47), '001');
  assert.equal(data[47], 'C');
  assert.equal(data.slice(48, 52), '    ', 'no seat is left blank, not invented');
});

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
  assert.equal(ticket.passengers[1].barcode.slice(48, 52), '003C');
  assert.equal(ticket.seatsNote, 'Seats as selected at booking');
  assert.ok(ticketNotes(ticket).some(note => note.includes('PNR001')));
  assert.ok(ticketNotes(ticket).some(note => note.includes('Ticket numbers have not been issued')));
});

test('domestic tickets use domestic airport guidance and never claim a PNR that is missing', () => {
  const supplier = {itemInfos: {AIR: {tripInfos: [{sI: [segment('a', '1', point('HYD', 'Hyderabad'), point('DEL', 'New Delhi'), '2026-12-05T09:30', '2026-12-05T11:30')]}], travellerInfos: [{fN: 'A', lN: 'B', pt: 'ADULT'}]}}};
  const ticket = flightTicket({supplier, review: {}, travellers: [], reference: 'MT-2', createdAt: '2026-11-26T08:23:00Z', criteria: {}, status: 'TICKETED'});
  assert.equal(ticket.international, false);
  assert.equal(ticket.pnr, 'Pending');
  assert.equal(ticket.passengers[0].baggage, 'Not supplied | Not supplied');
  const notes = ticketNotes(ticket);
  assert.match(notes[0], /2 hours/);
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

test('a partial cancellation cancels only the named passenger on that journey and removes its barcode', () => {
  const ticket = flightTicket({...base, supplier: roundTrip(people), status: 'TICKETED', cancellation: {orderCancelled: false, pending: false, paidMinor: 1000000, refunds: [],
    records: [{scope: {units: ['1:1'], trips: [{src: 'DEL', dest: 'HYD', departureDate: '2026-12-09', travellers: [{fn: 'Ravi', ln: 'Rao'}]}]}, refundMinor: 300000, penaltyMinor: 50000, amendmentId: 'AMD1', confirmedAt: '2026-11-28T06:10:00Z'}]}});
  assert.equal(ticket.state, 'PARTLY_CANCELLED');
  assert.deepEqual(ticket.passengers.map(row => [row.name, row.sector, row.status, row.barcode === '']), [
    ['ASHA RAO', 'HYD - DEL', 'Ticketed', false], ['ASHA RAO', 'DEL - HYD', 'Ticketed', false],
    ['RAVI RAO', 'HYD - DEL', 'Ticketed', false], ['RAVI RAO', 'DEL - HYD', 'Cancelled', true],
  ]);
  assert.equal(ticket.journeys[1].cancelled, false, 'a journey is cancelled only when every passenger on it is');
  assert.deepEqual(ticket.cancellation?.cancelled, ['New Delhi to Hyderabad, Wed, 09 Dec 2026: RAVI RAO']);
  const summary = Object.fromEntries(ticket.cancellation!.summary.map(item => [item.label, item.value]));
  assert.equal(summary['REFUND AMOUNT'], 'INR 3,000.00');
  assert.equal(summary['CANCELLATION CHARGES'], 'INR 500.00');
  assert.equal(summary['REFUND STATUS'], 'Not started yet');
  assert.match(ticketNotes(ticket)[0], /Only rows marked Ticketed or Confirmed/);
});

test('a cancelled booking marks every row cancelled, shows no barcodes and is never presented as valid for travel', () => {
  const ticket = flightTicket({...base, supplier: roundTrip(people), status: 'CANCELLED', cancellation: {orderCancelled: true, pending: false, paidMinor: null, refunds: [{status: 'COMPLETED', amountMinor: 200000}, {status: 'PROCESSING', amountMinor: 100000}],
    records: [{scope: null, refundMinor: null, penaltyMinor: null, amendmentId: null, confirmedAt: null}]}});
  assert.equal(ticket.state, 'CANCELLED');
  assert.ok(ticket.passengers.every(row => row.status === 'Cancelled' && row.barcode === ''));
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
  assert.ok(ticket.passengers.every(row => row.barcode));
  assert.match(ticketNotes(ticket)[0], /cancellation request .* in progress/);
});
