// Synthetic visual-QA fixture for the flight e-ticket. No database, provider or email calls.
// Usage: npx tsx tests/render-flight-ticket.mts <output-folder>
// Writes e-ticket-active.pdf, e-ticket-partly-cancelled.pdf and e-ticket-cancelled.pdf.
import fs from 'node:fs';
import path from 'node:path';
import {flightTicket, ticketNotes, type TicketCancellationInput} from '../src/lib/flight-ticket';
import {flightTicketPdf} from '../src/lib/flight-ticket-pdf';
import {defaultCompanySettings, profileFromSettings} from '../src/lib/company-settings-schema';

const seg = (id: string, fn: string, da: object, aa: object, dt: string, at: string, duration: number) => ({id, fD: {aI: {code: '6E', name: 'IndiGo'}, fN: fn}, da, aa, dt, at, duration, stops: 0});
const HYD = {code: 'HYD', name: 'Rajiv Gandhi Intl Airport', city: 'Hyderabad', country: 'India'};
const BOM = {code: 'BOM', name: 'Chhatrapati Shivaji Intl', city: 'Mumbai', country: 'India', terminal: 'T2'};
const MLE = {code: 'MLE', name: 'Velana International', city: 'Malé', country: 'Maldives', terminal: 'Terminal 1'};
const fare = {totalPriceList: [{fd: {ADULT: {cc: 'ECONOMY', rT: 1, bI: {iB: '20 Kg', cB: '7 Kg'}}}}]};
const routes = {'HYD-BOM': 'SYN123', 'BOM-MLE': 'SYN123', 'MLE-HYD': 'SYN123'};
const traveller = (fN: string, lN: string, ti: string) => ({ti, fN, lN, pt: 'ADULT', pnrDetails: routes, ticketNumberDetails: {'HYD-BOM': '000000', 'BOM-MLE': '000000', 'MLE-HYD': '000000'}});
const supplier = (people: object[]) => ({itemInfos: {AIR: {
  tripInfos: [
    {sI: [seg('s1', '6364', HYD, BOM, '2026-12-05T09:30', '2026-12-05T11:15', 105), seg('s2', '1141', BOM, MLE, '2026-12-05T14:00', '2026-12-05T16:05', 155)], ...fare},
    {sI: [seg('s3', '1138', MLE, {...HYD, terminal: 'T1'}, '2026-12-09T15:10', '2026-12-09T18:10', 150)], ...fare},
  ],
  travellerInfos: people,
}}});
const criteria = {from: 'HYD', to: 'MLE', date: '2026-12-05', returnDate: '2026-12-09'};
const scenarios: Record<string, {people: object[]; status: string; cancellation?: TicketCancellationInput}> = {
  active: {people: [traveller('Synthetic', 'Traveller', 'Mr')], status: 'TICKETED'},
  'partly-cancelled': {people: [traveller('Synthetic', 'Traveller', 'Mr'), traveller('Sample', 'Guest', 'Ms')], status: 'TICKETED', cancellation: {
    orderCancelled: false, pending: false, paidMinor: 9640000, refunds: [{status: 'PROCESSING', amountMinor: 1850000}],
    records: [{scope: {units: ['1:1'], trips: [{src: 'MLE', dest: 'HYD', departureDate: '2026-12-09', travellers: [{fn: 'Sample', ln: 'Guest'}]}]}, refundMinor: 1850000, penaltyMinor: 350000, amendmentId: 'SYN-AMD-01', confirmedAt: '2026-11-28T06:10:00Z'}],
  }},
  'partly-cancelled-and-requested': {people: [traveller('Synthetic', 'Traveller', 'Mr'), traveller('Sample', 'Guest', 'Ms')], status: 'TICKETED', cancellation: {
    orderCancelled: false, pending: true, paidMinor: 9640000, refunds: [{status: 'COMPLETED', amountMinor: 1000000}],
    records: [{scope: {units: ['1:1'], trips: [{src: 'MLE', dest: 'HYD', departureDate: '2026-12-09', travellers: [{fn: 'Sample', ln: 'Guest'}]}]}, refundMinor: 1850000, penaltyMinor: 350000, amendmentId: 'SYN-AMD-01', confirmedAt: '2026-11-28T06:10:00Z'}],
    pendingScopes: [{units: ['1:0'], trips: [{src: 'MLE', dest: 'HYD', departureDate: '2026-12-09', travellers: [{fn: 'Synthetic', ln: 'Traveller'}]}]}],
  }},
  cancelled: {people: [traveller('Synthetic', 'Traveller', 'Mr')], status: 'CANCELLED', cancellation: {
    orderCancelled: true, pending: false, paidMinor: 4820000, refunds: [{status: 'COMPLETED', amountMinor: 3970000}],
    records: [{scope: null, refundMinor: 3970000, penaltyMinor: 850000, amendmentId: 'SYN-AMD-02', confirmedAt: '2026-11-29T10:45:00Z'}],
  }},
};
const folder = process.argv[2] ?? '.';
fs.mkdirSync(folder, {recursive: true});
for (const [name, scenario] of Object.entries(scenarios)) {
  const ticket = flightTicket({supplier: supplier(scenario.people), review: {}, travellers: [], reference: 'MT-SYNTHETIC', createdAt: '2026-11-26T08:23:00Z', criteria, status: scenario.status, cancellation: scenario.cancellation});
  fs.writeFileSync(path.join(folder, `e-ticket-${name}.pdf`), await flightTicketPdf(ticket, profileFromSettings(defaultCompanySettings), ticketNotes(ticket)));
  console.log(name, ticket.state);
}
