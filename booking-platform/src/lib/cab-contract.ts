/** Cab booking (TripJack Cabs): the search, the options shown, the booking request and refunds. No server imports. */
import { z } from "zod";

export const CAB_JOURNEYS = ["airport_transfer", "outstation", "local"] as const;
export type CabJourney = typeof CAB_JOURNEYS[number];
export const cabJourneyLabel: Record<CabJourney, string> = {airport_transfer: "Airport transfer", outstation: "Outstation", local: "Local"};

const localTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a pickup date and time.");
const place = z.object({placeId: z.string().trim().min(3).max(400).regex(/^[A-Za-z0-9_-]+$/), label: z.string().trim().min(2).max(300)}).strict();
export const cabSearchSchema = z.object({
  journeyType: z.enum(CAB_JOURNEYS), tripType: z.enum(["oneway", "roundtrip"]),
  pickup: place, drop: place, pickupAt: localTime, returnAt: localTime.optional(), passengers: z.number().int().min(1).max(10),
}).strict().superRefine((input, ctx) => {
  if (input.pickup.placeId === input.drop.placeId) ctx.addIssue({code: "custom", path: ["drop"], message: "Choose a drop-off different from the pickup."});
  if (input.tripType === "roundtrip" && !input.returnAt) ctx.addIssue({code: "custom", path: ["returnAt"], message: "Choose when the return trip starts."});
  if (input.tripType === "oneway" && input.returnAt) ctx.addIssue({code: "custom", path: ["returnAt"], message: "A one-way trip has no return."});
});
export type CabSearch = z.infer<typeof cabSearchSchema>;

/** India time: pickup times are entered and shown as local Indian times. */
const ist = (value: string) => Date.parse(`${value}:00+05:30`);
export const CAB_MIN_NOTICE_MS = 2 * 60 * 60 * 1000;
/** TripJack quotes pickups at least two hours ahead; a return starts at least 30 minutes after pickup. */
export function cabTimingProblem(search: Pick<CabSearch, "pickupAt" | "returnAt">, now = Date.now()): string | null {
  const pickup = ist(search.pickupAt);
  if (!Number.isFinite(pickup)) return "Choose a valid pickup date and time.";
  if (pickup < now + CAB_MIN_NOTICE_MS) return "Pickups can be booked from two hours ahead. Choose a later time.";
  if (pickup > now + 180 * 86_400_000) return "Pickups can be booked up to 180 days ahead.";
  if (search.returnAt) {
    const back = ist(search.returnAt);
    if (!Number.isFinite(back) || back < pickup + 30 * 60_000) return "The return must start at least 30 minutes after pickup.";
    if (back > pickup + 30 * 86_400_000) return "The return must be within 30 days of pickup.";
  }
  return null;
}
/** TripJack's quote format: yyyy-MM-dd HH:mm. */
export const cabSupplierTime = (value: string) => value.replace("T", " ");

type Address = {subLocality?: string | null; city?: string | null; state?: string | null; country?: string | null; postalCode?: string | null};
export type CabPoint = {displayAddress: string; lat: string; long: string; type?: string; address?: Address};
export function cabPoint(label: string, location: {lat: number; lng: number}, address: Address | undefined): CabPoint {
  const clean = Object.fromEntries(Object.entries(address ?? {}).filter(([, value]) => typeof value === "string" && value.trim())) as Address;
  return {type: "location", displayAddress: label, lat: String(location.lat), long: String(location.lng), address: clean};
}
export function cabQuoteRequest(search: CabSearch, origin: CabPoint, destination: CabPoint) {
  return {
    pickupDate: cabSupplierTime(search.pickupAt), ...(search.returnAt ? {returnDate: cabSupplierTime(search.returnAt)} : {}),
    origin, destination, journeyType: search.journeyType, tripType: search.tripType, passengers: search.passengers, quoteFilter: {paxCount: search.passengers},
  };
}

// ── Options shown to the customer ──────────────────────────────────────────────────
type Policy = {minHours: number; refundPercentage: number; description?: string | null};
type Quote = {vendorId: number; quotationId: string; quoteChildId: string; fareBreakup: {totalFare: number; totalTax?: number | null}; paxCount?: number | null; luggageCount?: number | null;
  policies?: {cancellationPolicy?: Policy[] | null; inclusions?: string[] | null; exclusions?: string[] | null; waitingTime?: string | null; meetAndGreet?: string[] | null; amendmentPolicy?: string | null} | null};
type Vehicle = {vehicleType: string; vehicleCategory?: string | null; label?: string | null; paxCapacity?: string | number | null; luggageCapacity?: string | number | null; vehicleImages?: string[] | null; similarType?: string | null; quotes: Quote[]};
export type CabQuoteData = {journeyInfo: {journeyType: string; tripType: string; pickupDateTime: string; returnDateTime?: string | null; distance?: string | number | null; duration?: number | null};
  routeDetails: {isDomestic?: boolean | null; origin: CabPoint; destination: CabPoint}; quotesInfo: Vehicle[]};

export const cabOptionId = (quote: Pick<Quote, "quotationId" | "quoteChildId">) => `${quote.quotationId}~${quote.quoteChildId}`;
/** Vehicle pictures only from TripJack's own image store (also allowed by the page's image policy). */
const imageHost = "https://s3.ap-south-1.amazonaws.com/static.tripjack.com/";
const count = (value: unknown) => { const n = Number(value); return Number.isInteger(n) && n > 0 && n < 100 ? n : null; };
const list = (value: unknown, max = 8) => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0).slice(0, max) : [];

export function supplierFareMinor(value: number) {
  const minor = Math.round(value * 100);
  if (!Number.isSafeInteger(minor) || minor <= 0 || minor > 100_000_000) throw Error("Invalid cab fare");
  return minor;
}
export type CabOption = {
  id: string; label: string; vehicleType: string; category: string | null; similar: string | null; image: string | null;
  seats: number | null; bags: number | null; supplierMinor: number; totalMinor: number;
  waitingTime: string | null; inclusions: string[]; exclusions: string[]; meetAndGreet: string[]; cancellation: {minHours: number; refundPercentage: number; description: string}[];
};
export function cabOptions(data: CabQuoteData, price: (supplierMinor: number) => number): CabOption[] {
  const options: CabOption[] = [];
  for (const vehicle of data.quotesInfo) for (const quote of vehicle.quotes) {
    let supplierMinor: number;
    try { supplierMinor = supplierFareMinor(quote.fareBreakup.totalFare); } catch { continue; }
    const policies = quote.policies ?? {};
    options.push({
      id: cabOptionId(quote), label: vehicle.label?.trim() || [vehicle.vehicleCategory, vehicle.vehicleType].filter(Boolean).join(" "), vehicleType: vehicle.vehicleType, category: vehicle.vehicleCategory ?? null,
      similar: vehicle.similarType ?? null, image: list(vehicle.vehicleImages, 3).find(url => url.startsWith(imageHost) && !/["'()\s]/.test(url)) ?? null,
      seats: count(quote.paxCount) ?? count(vehicle.paxCapacity), bags: count(quote.luggageCount) ?? count(vehicle.luggageCapacity),
      supplierMinor, totalMinor: price(supplierMinor), waitingTime: policies.waitingTime?.trim() || null,
      inclusions: list(policies.inclusions), exclusions: list(policies.exclusions), meetAndGreet: list(policies.meetAndGreet, 3),
      cancellation: (policies.cancellationPolicy ?? []).filter(rule => Number.isFinite(rule.minHours) && Number.isFinite(rule.refundPercentage)).sort((a, b) => b.minHours - a.minHours)
        .map(rule => ({minHours: rule.minHours, refundPercentage: Math.max(0, Math.min(100, rule.refundPercentage)), description: rule.description?.trim() || `${rule.refundPercentage}% refund from ${rule.minHours} hours before pickup`})).slice(0, 6),
    });
  }
  return options.sort((a, b) => a.totalMinor - b.totalMinor);
}
export function findCabQuote(data: CabQuoteData, optionId: string) {
  for (const vehicle of data.quotesInfo) for (const quote of vehicle.quotes) if (cabOptionId(quote) === optionId) return {vehicle, quote};
  return null;
}

// ── Booking ────────────────────────────────────────────────────────────────────────
export const cabPassengerSchema = z.object({
  title: z.enum(["Mr", "Mrs", "Ms"]), firstName: z.string().trim().min(1).max(60).regex(/^[\p{L} .'-]+$/u, "Use letters only in names."),
  lastName: z.string().trim().min(1).max(60).regex(/^[\p{L} .'-]+$/u, "Use letters only in names."), email: z.string().trim().email().max(254), phone: z.string().trim().min(8).max(20),
  flightNumber: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2}\s?\d{1,5}$/, "Enter a flight number like 6E 2134.").optional(),
  serviceRequest: z.string().trim().max(200).optional(),
}).strict();
export type CabPassenger = z.infer<typeof cabPassengerSchema>;

const amount = (minor: number) => (minor / 100).toFixed(2);
/** TripJack's Booking API body. Prices are the quoted fare: gross = total fare, net = fare less tax. */
export function cabBookingBody(data: CabQuoteData, optionId: string, passenger: Omit<CabPassenger, "title"> & {phone: string}, agent: {payUserId: string; email?: string; phone?: string}) {
  const found = findCabQuote(data, optionId);
  if (!found) throw Error("Cab option is no longer in the quote");
  const {vehicle, quote} = found;
  const gross = supplierFareMinor(quote.fareBreakup.totalFare), tax = Math.max(0, Math.round((quote.fareBreakup.totalTax ?? 0) * 100));
  return {
    journeyInfo: data.journeyInfo, routeDetail: data.routeDetails, addons: [],
    quotationInfo: {vehicleType: vehicle.vehicleType, vehicleCategory: vehicle.vehicleCategory ?? undefined, quoteId: quote.quotationId, childQuoteId: quote.quoteChildId, paxCount: quote.paxCount ?? count(vehicle.paxCapacity) ?? undefined, luggageCount: quote.luggageCount ?? count(vehicle.luggageCapacity) ?? undefined, vendorId: quote.vendorId},
    pricingInfo: {netAmount: amount(Math.max(0, gross - tax)), addonsPrice: "0.00", tjTaxAmount: amount(tax), agentMarkup: 0, agentMarkupSplitup: {onwardJourneyMarkup: 0, returnJourneyMarkup: 0}, grossAmount: amount(gross)},
    passengerDetail: {firstName: passenger.firstName, lastName: passenger.lastName, email: passenger.email, phone: passenger.phone, ...(passenger.flightNumber ? {flightDetails: {number: passenger.flightNumber.replace(/\s/g, "")}} : {})},
    serviceRequest: passenger.serviceRequest ?? "", consent: "yes",
    ...(agent.email ? {agentEmail: agent.email} : {}), ...(agent.phone ? {agentPhone: agent.phone} : {}),
    agentId: Number(agent.payUserId), vendorId: quote.vendorId,
  };
}
export const cabPaymentBody = (bookingId: string, amountRupees: number, payUserId: string) =>
  ({amount: amountRupees, payUserId, paymentMedium: "WALLET", bookingId, opType: "DEBIT", product: "CAB", transactionType: "PAID_FOR_ORDER"});

/** What the customer gets back: the same share of what they paid as TripJack refunds of its fare. */
export function cabCustomerRefundMinor(totalMinor: number, refundRupees: number, paidRupees: number) {
  if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0 || !Number.isFinite(refundRupees) || refundRupees <= 0 || !Number.isFinite(paidRupees) || paidRupees <= 0) return 0;
  if (refundRupees >= paidRupees) return totalMinor;
  return Math.floor(totalMinor * Math.round(refundRupees * 100) / Math.round(paidRupees * 100));
}

/** What My Trips and the CRM keep about the trip. */
export function cabItinerary(search: CabSearch, option: CabOption, data: CabQuoteData) {
  return {
    journeyType: search.journeyType, tripType: search.tripType, pickup: data.routeDetails.origin.displayAddress, drop: data.routeDetails.destination.displayAddress,
    pickupAt: search.pickupAt, ...(search.returnAt ? {returnAt: search.returnAt} : {}), passengers: search.passengers,
    vehicle: option.label, ...(option.similar ? {similar: option.similar} : {}), ...(data.journeyInfo.distance ? {distance: String(data.journeyInfo.distance)} : {}),
  };
}
