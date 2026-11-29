import airports from '@/data/airports.json';

/** Pure e-ticket model built from the supplier's booking details (preferred)
 * and the reviewed quote (fallback). Nothing here is invented: missing
 * supplier values stay missing and are labelled as such by the renderer. */

type Obj = Record<string, unknown>;
const obj = (value: unknown): Obj => value && typeof value === 'object' && !Array.isArray(value) ? value as Obj : {};
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const str = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : '';

const airportIndex = new Map((airports as {code: string; name: string; city: string; country: string}[]).map(a => [a.code, a]));

export type TicketPoint = {code: string; time: string; date: string; place: string; city: string; terminal: string; country: string};
export type TicketSegment = {
  id: string; flight: string; carrier: string; flightNumber: string; airline: string; cabin: string; refundable: string;
  from: TicketPoint; to: TicketPoint; duration: string; stops: string; departure: string;
};
export type TicketJourney = {label: string; title: string; segments: TicketSegment[]; layovers: string[]; cancelled: boolean};
export type TicketPassengerRow = {name: string; sector: string; flight: string; pnr: string; baggage: string; status: string; barcode: string; cancelled: boolean};
export type TicketState = 'ACTIVE' | 'PARTLY_CANCELLED' | 'CANCELLED';
export type TicketCancellation = {summary: {label: string; value: string}[]; cancelled: string[]};
export type FlightTicket = {
  tripType: string; pnr: string; reference: string; bookedOn: string; airline: string; ticketed: boolean;
  journeys: TicketJourney[]; passengers: TicketPassengerRow[]; seatsNote: string; international: boolean; cabinAllowance: string;
  state: TicketState; cancellation: TicketCancellation | null; pendingCancellation: boolean;
};
/** A supplier-confirmed cancellation. A null scope means the whole booking. */
export type TicketCancellationRecord = {
  scope: {units: string[]; trips: {src: string; dest: string; departureDate: string; travellers: {fn: string; ln: string}[]}[]} | null;
  refundMinor: number | null; penaltyMinor: number | null; amendmentId: string | null; confirmedAt: string | Date | null;
};
export type TicketCancellationInput = {
  orderCancelled: boolean; records: TicketCancellationRecord[]; pending: boolean;
  paidMinor: number | null; refunds: {status: string; amountMinor: number}[];
};
const istDateTime = (value: string | Date) => new Intl.DateTimeFormat('en-GB', {day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata'}).format(new Date(value)).replace(' am', ' AM').replace(' pm', ' PM');
export const ticketMoney = (minor: number) => `INR ${(minor / 100).toLocaleString('en-IN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Whether one confirmed cancellation removed this traveller from this journey.
 * Units are "trip:traveller"; scope.trips lists only the affected trips, in trip order. */
function cancelledIn(record: TicketCancellationRecord, journeyIndex: number, first: string, last: string) {
  if (!record.scope) return true;
  const tripIndexes = [...new Set(record.scope.units.map(unit => Number(unit.split(':')[0])))].sort((a, b) => a - b);
  const trip = record.scope.trips[tripIndexes.indexOf(journeyIndex)];
  return Boolean(trip?.travellers.some(t => sameName(t.fn, first) && sameName(t.ln, last)));
}

function cancellationSummary(input: TicketCancellationInput, journeys: TicketJourney[]): TicketCancellation | null {
  if (!input.orderCancelled && !input.records.length) return null;
  const confirmed = input.records.map(r => r.confirmedAt).filter((v): v is string | Date => Boolean(v)).map(v => new Date(v)).sort((a, b) => b.getTime() - a.getTime());
  const references = input.records.map(r => r.amendmentId).filter((v): v is string => Boolean(v));
  const total = (values: (number | null)[]) => values.length && values.every(v => typeof v === 'number') ? (values as number[]).reduce((a, b) => a + b, 0) : null;
  const charge = total(input.records.map(r => r.penaltyMinor)), refund = total(input.records.map(r => r.refundMinor));
  const done = input.refunds.filter(r => r.status === 'COMPLETED').reduce((a, r) => a + r.amountMinor, 0);
  const refundStatus = !input.refunds.length ? (refund === 0 ? 'No refund due' : 'Not started yet')
    : input.refunds.some(r => r.status === 'FAILED') ? 'Needs attention: contact support'
    : input.refunds.every(r => r.status === 'COMPLETED') ? `Refunded ${ticketMoney(done)}`
    : `In progress${done ? ` (${ticketMoney(done)} refunded so far)` : ''}`;
  const summary = [
    {label: 'CANCELLED ON', value: confirmed[0] ? istDateTime(confirmed[0]) : 'Date not recorded'},
    {label: 'CANCELLATION REF', value: references.join(', ') || 'Not supplied'},
    ...(input.paidMinor !== null ? [{label: 'AMOUNT PAID', value: ticketMoney(input.paidMinor)}] : []),
    {label: 'CANCELLATION CHARGES', value: charge === null ? 'To be confirmed' : ticketMoney(charge)},
    {label: 'REFUND AMOUNT', value: refund === null ? 'To be confirmed' : ticketMoney(refund)},
    {label: 'REFUND STATUS', value: refundStatus},
  ];
  const whole = input.orderCancelled && input.records.every(r => !r.scope);
  const cancelled = whole ? ['All passengers and flights on this booking']
    : input.records.flatMap(r => r.scope ? r.scope.trips.map(trip => {
      const journey = journeys.find(j => j.segments[0]?.from.code === trip.src && j.segments.at(-1)?.to.code === trip.dest);
      const route = journey ? `${journey.segments[0].from.city} to ${journey.segments.at(-1)!.to.city}` : `${trip.src} to ${trip.dest}`;
      const date = /^\d{4}-\d{2}-\d{2}$/.test(trip.departureDate) ? dayFormat.format(new Date(`${trip.departureDate}T00:00:00Z`)).replace(/^(\w+) /, '$1, ') : trip.departureDate;
      return `${route}, ${date}: ${trip.travellers.map(t => `${t.fn} ${t.ln}`.toUpperCase()).join(', ')}`;
    }) : ['All remaining passengers and flights']);
  return {summary, cancelled};
}

/** Supplier local times are "YYYY-MM-DDTHH:MM[:SS]" at the airport; keep them as given. */
function localParts(value: unknown) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(str(value));
  if (!match) return null;
  const [, y, m, d, hh, mm] = match.map(Number) as number[];
  return {y, m, d, hh, mm, stamp: Date.UTC(y, m - 1, d, hh, mm)};
}
const dayFormat = new Intl.DateTimeFormat('en-GB', {weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC'});
function point(airport: unknown, when: unknown): TicketPoint {
  const a = obj(airport), code = str(a.code).toUpperCase(), known = airportIndex.get(code), parts = localParts(when);
  const terminal = str(a.terminal);
  return {
    code: code || '---',
    time: parts ? `${String(parts.hh).padStart(2, '0')}:${String(parts.mm).padStart(2, '0')}` : '--:--',
    date: parts ? dayFormat.format(new Date(parts.stamp)).replace(/^(\w+) /, '$1, ') : 'Date not supplied',
    city: str(a.city) || known?.city || code,
    place: [str(a.city) || known?.city, str(a.name) || known?.name].filter(Boolean).join(', ') + (terminal ? `, ${/^t/i.test(terminal) ? terminal : `T${terminal}`}` : ''),
    terminal, country: str(a.country) || str(a.countryCode) || known?.country || '',
  };
}
const minutesLabel = (minutes: number) => `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`.replace(/^0h /, '').replace(/ 00m$/, '');
const cabinName = (cc: string) => cc ? cc.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase()) : 'Cabin not supplied';
const refundName = (rT: unknown) => rT === 1 ? 'Refundable' : rT === 0 ? 'Non-refundable' : rT === 2 ? 'Partly refundable' : '';
function fareFor(trip: Obj, type: string) {
  const price = obj(list(trip.totalPriceList)[0]);
  const fares = obj(price.fd ?? price.fD);
  return obj(fares[type] ?? fares.ADULT);
}
const isIndia = (country: string) => !country || /^(in|india)$/i.test(country);

/** IATA BCBP (Resolution 792) mandatory items for one leg: 60 characters. */
export function boardingPassData(input: {lastName: string; firstName: string; title?: string; pnr: string; from: string; to: string; carrier: string; flightNumber: string; departure: string; cabin: string; seat?: string}) {
  const clean = (value: string) => value.toUpperCase().normalize('NFKD').replace(/[^A-Z ]/g, '').replace(/\s+/g, ' ').trim();
  const name = `${clean(input.lastName)}/${clean(input.firstName)}${input.title ? ` ${clean(input.title)}` : ''}`.slice(0, 20).padEnd(20);
  const fixed = (value: string, length: number) => value.toUpperCase().slice(0, length).padEnd(length);
  const flight = /^(\d{1,4})([A-Z]?)$/.exec(input.flightNumber.toUpperCase().replace(/\s/g, ''));
  const flightField = flight ? `${flight[1].padStart(4, '0')}${flight[2] || ' '}` : fixed(input.flightNumber, 5);
  const parts = localParts(input.departure);
  const julian = parts ? String(Math.round((Date.UTC(parts.y, parts.m - 1, parts.d) - Date.UTC(parts.y, 0, 0)) / 86400000)).padStart(3, '0') : '   ';
  const cabin = /first/i.test(input.cabin) ? 'F' : /business/i.test(input.cabin) ? 'C' : /premium/i.test(input.cabin) ? 'W' : 'Y';
  const seat = /^(\d{1,3})([A-Z])$/.exec((input.seat ?? '').toUpperCase());
  const seatField = seat ? `${seat[1].padStart(3, '0')}${seat[2]}` : '    ';
  // M = format, 1 = legs, E = electronic ticket; blank check-in sequence; 0 = not checked in; 00 = no conditional items.
  return `M1${name}E${fixed(input.pnr, 7)}${fixed(input.from, 3)}${fixed(input.to, 3)}${fixed(input.carrier, 3)}${flightField}${julian}${cabin}${seatField}     000`;
}

export function flightTicket(input: {supplier: unknown; review: unknown; travellers: {ti?: string; fN?: string; lN?: string; pt?: string}[]; reference: string; createdAt: string | Date; criteria: Obj; status: string; cancellation?: TicketCancellationInput}): FlightTicket {
  const cancellation: TicketCancellationInput = input.cancellation ?? {orderCancelled: false, records: [], pending: false, paidMinor: null, refunds: []};
  const air = obj(obj(obj(input.supplier).itemInfos).AIR);
  const supplierTrips = list(air.tripInfos), reviewTrips = list(obj(input.review).tripInfos);
  const trips = (supplierTrips.length ? supplierTrips : reviewTrips).map(obj);
  const priced = (index: number) => list(trips[index]?.totalPriceList).length ? trips[index] : obj(reviewTrips[index]);
  const supplierTravellers = list(air.travellerInfos).map(obj);
  const legs = list(input.criteria.legs);
  const tripType = legs.length > 1 ? 'Multi-city' : input.criteria.returnDate || trips.length === 2 ? 'Round Trip' : 'One Way';

  const journeys: TicketJourney[] = trips.map((trip, index) => {
    const fare = fareFor(priced(index), 'ADULT');
    const segments: TicketSegment[] = list(trip.sI).map(obj).map(segment => {
      const fD = obj(segment.fD), aI = obj(fD.aI), carrier = str(aI.code).toUpperCase(), number = str(fD.fN);
      const duration = typeof segment.duration === 'number' && segment.duration > 0 ? minutesLabel(segment.duration) : '';
      const stops = typeof segment.stops === 'number' && segment.stops > 0 ? `${segment.stops} stop${segment.stops === 1 ? '' : 's'}` : 'Non-stop';
      return {
        id: str(segment.id), carrier, flightNumber: number, flight: [carrier, number].filter(Boolean).join(' ') || 'Flight not supplied',
        airline: str(aI.name) || carrier || 'Airline not supplied', cabin: cabinName(str(fare.cc)), refundable: refundName(fare.rT),
        from: point(segment.da, segment.dt), to: point(segment.aa, segment.at), duration, stops, departure: str(segment.dt),
      };
    });
    const layovers = segments.slice(1).map((next, i) => {
      const previous = segments[i], arrived = localParts(list(trip.sI).map(obj)[i]?.at), leaving = localParts(list(trip.sI).map(obj)[i + 1]?.dt);
      const wait = arrived && leaving && leaving.stamp > arrived.stamp ? minutesLabel((leaving.stamp - arrived.stamp) / 60000) : '';
      const terminal = previous.to.terminal ? ` (${/^t/i.test(previous.to.terminal) ? previous.to.terminal : `Terminal ${previous.to.terminal}`})` : '';
      const change = previous.to.code !== next.from.code ? ` · Change airport to ${next.from.code}` : '';
      return `Layover in ${previous.to.city}${terminal}${wait ? `: ${wait}` : ''}${change}`;
    });
    const first = segments[0], last = segments.at(-1);
    const via = segments.slice(0, -1).map(s => s.to.city.toUpperCase());
    const title = first && last ? `${first.from.city.toUpperCase()} > ${last.to.city.toUpperCase()}${via.length ? ` (VIA ${via.join(', ')})` : ''}` : 'ITINERARY';
    const label = tripType === 'Multi-city' ? `JOURNEY ${index + 1}` : index === 0 ? 'ONWARD' : 'RETURN';
    return {label, title, segments, layovers, cancelled: false};
  });

  const pnrs = new Set<string>();
  const ticketed = input.status === 'TICKETED';
  const travellers = supplierTravellers.length ? supplierTravellers : input.travellers.map(obj);
  const passengers: (TicketPassengerRow & {journey: number})[] = [];
  let seatsChosen = 0;
  travellers.forEach(traveller => {
    const pnrDetails = obj(traveller.pnrDetails), tickets = obj(traveller.ticketNumberDetails), type = str(traveller.pt) || 'ADULT';
    const seats = new Map(list(traveller.ssrSeatInfos).map(obj).map(seat => [str(seat.key), str(seat.code)]));
    const name = [str(traveller.ti), str(traveller.fN), str(traveller.lN)].filter(Boolean).join(' ').toUpperCase() || 'NAME NOT SUPPLIED';
    journeys.forEach((journey, index) => {
      const fare = fareFor(priced(index), type), bI = obj(fare.bI);
      const cancelled = cancellation.orderCancelled || cancellation.records.some(record => cancelledIn(record, index, str(traveller.fN), str(traveller.lN)));
      journey.segments.forEach(segment => {
        const key = `${segment.from.code}-${segment.to.code}`;
        const pnr = str(pnrDetails[key]) || Object.values(pnrDetails).map(str).find(Boolean) || '';
        if (pnr) pnrs.add(pnr);
        const seat = seats.get(segment.id) ?? '';
        if (seat) seatsChosen++;
        passengers.push({
          name: type === 'ADULT' ? name : `${name} (${type.toLowerCase()})`,
          sector: `${segment.from.code} - ${segment.to.code}`, flight: segment.flight, pnr: pnr || 'Pending',
          baggage: `${str(bI.iB) || 'Not supplied'} | ${str(bI.cB) || 'Not supplied'}`,
          status: cancelled ? 'Cancelled' : str(tickets[key]) || ticketed ? 'Ticketed' : 'Confirmed', cancelled, journey: index,
          // No scannable travel data for a cancelled passenger or flight.
          barcode: cancelled ? '' : boardingPassData({lastName: str(traveller.lN), firstName: str(traveller.fN), title: str(traveller.ti), pnr, from: segment.from.code, to: segment.to.code, carrier: segment.carrier, flightNumber: segment.flightNumber, departure: segment.departure, cabin: segment.cabin, seat}),
        });
      });
    });
  });
  journeys.forEach((journey, index) => {
    const rows = passengers.filter(row => row.journey === index);
    journey.cancelled = rows.length > 0 && rows.every(row => row.cancelled);
  });
  const anyCancelled = passengers.some(row => row.cancelled);
  const state: TicketState = cancellation.orderCancelled || (anyCancelled && passengers.every(row => row.cancelled)) ? 'CANCELLED' : anyCancelled ? 'PARTLY_CANCELLED' : 'ACTIVE';
  const segments = journeys.flatMap(j => j.segments);
  const airlines = [...new Set(segments.map(s => s.airline))];
  const cabinAllowance = str(obj(fareFor(priced(0), 'ADULT').bI).cB);
  return {
    tripType, reference: input.reference, ticketed,
    pnr: [...pnrs].join(', ') || 'Pending',
    bookedOn: istDateTime(input.createdAt),
    airline: airlines.join(' / ') || 'Not supplied',
    journeys, passengers: passengers.map(row => ({name: row.name, sector: row.sector, flight: row.flight, pnr: row.pnr, baggage: row.baggage, status: row.status, barcode: row.barcode, cancelled: row.cancelled})), cabinAllowance,
    state, cancellation: cancellationSummary({...cancellation, orderCancelled: state === 'CANCELLED'}, journeys), pendingCancellation: cancellation.pending && state !== 'CANCELLED',
    seatsNote: seatsChosen ? 'Seats as selected at booking' : 'Seat & meal: not selected',
    international: segments.some(s => !isIndia(s.from.country) || !isIndia(s.to.country)),
  };
}

/** Plain travel notes for the e-ticket, built only from what the booking shows. */
export function ticketNotes(ticket: FlightTicket) {
  const refundNotes = [
    'Refunds are paid to the original payment method. Your bank may take a few more days to show the credit.',
    `Track the refund in My Trips, or contact us quoting reference ${ticket.reference}.`,
  ];
  if (ticket.state === 'CANCELLED') return [
    'This booking is cancelled. This document is not valid for travel and cannot be used to check in or board.',
    ...refundNotes,
    ...(ticket.pnr !== 'Pending' ? [`Quote the Airline PNR (${ticket.pnr}) if you contact the airline about this cancellation.`] : []),
  ];
  const partly = ticket.state === 'PARTLY_CANCELLED' ? ['Some passengers or flights on this booking are cancelled. Only rows marked Ticketed or Confirmed are valid for travel.', ...refundNotes] : [];
  const pending = ticket.pendingCancellation ? ['A cancellation request for this booking is in progress. Until it is confirmed, the flights shown remain booked.'] : [];
  return [...partly, ...pending,
    ticket.international ? 'Please reach the airport 3 hours before departure. Check-in counters close 60 minutes before departure.' : 'Please reach the airport at least 2 hours before departure. Check-in counters usually close 45 minutes before departure.',
    ticket.cabinAllowance ? `Cabin baggage must not weigh more than ${ticket.cabinAllowance}.` : 'Check your cabin baggage allowance with the airline before you travel.',
    ticket.international ? 'Carry your passport and photo identification; you will need them at check-in.' : 'Carry a valid government photo ID; you will need it at check-in.',
    ...(ticket.pnr !== 'Pending' ? [`Use the Airline PNR (${ticket.pnr}) for all correspondence directly with the airline.`] : []),
    ...(ticket.international ? ['Check visa and entry requirements for every country on your route before you travel.'] : []),
    ...(ticket.ticketed ? [] : ['The airline has confirmed this booking. Ticket numbers have not been issued yet.']),
    'The barcode holds your booking details for reference. The airline issues your boarding pass at check-in.',
  ];
}
