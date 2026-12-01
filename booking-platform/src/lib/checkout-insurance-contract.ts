/** TripSafe at flight checkout: the stored selection and the trip it covers. No server imports. */
export type CheckoutInsurance = {
  searchId: string; productId: string; planName: string; coverage: string | null; insurer: string | null;
  /** What TripSafe charges us and what the customer pays (TripSafe's total fare), in paise. */
  supplierMinor: number; priceMinor: number;
  dobs: string[]; startDate: string; endDate: string; destinations: string[]; journeyType: "DOMESTIC" | "INTERNATIONAL";
  benefits: {name: string; sumInsured?: string}[];
  tnc?: {insurance?: string; tripjack?: string; assistance?: string};
};

/** The insurance part of a quote's total; promo discounts are calculated without it. */
export function insuranceMinor(selection: unknown): number {
  const value = (selection as {checkoutInsurance?: {priceMinor?: unknown}} | null | undefined)?.checkoutInsurance?.priceMinor;
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : 0;
}
export function insuranceSupplierMinor(selection: unknown): number {
  const value = (selection as {checkoutInsurance?: {supplierMinor?: unknown}} | null | undefined)?.checkoutInsurance?.supplierMinor;
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

/** What the TripJack wallet must cover: the flight's supplier amount plus any policy. A missing or
 * malformed flight amount is passed through unchanged so the wallet check still rejects it. */
export function walletDueMinor(supplierMinor: unknown, selection: unknown): unknown {
  const insured = insuranceSupplierMinor(selection);
  if (!insured) return supplierMinor;
  const flight = typeof supplierMinor === "number" ? supplierMinor : typeof supplierMinor === "string" && /^\d+$/.test(supplierMinor) ? Number(supplierMinor) : NaN;
  return Number.isSafeInteger(flight) && flight >= 0 ? flight + insured : supplierMinor;
}

type Criteria ={from?: string; to?: string; date?: string; returnDate?: string; legs?: {from: string; to: string; date: string}[]};
type Review = {tripInfos?: {sI?: {dt?: string; at?: string; da?: {code?: string}; aa?: {code?: string}}[]}[]} | null | undefined;
// TripSafe does not insure trips to these destinations.
const blocked = new Set(["MM", "IR", "KP"]);
const day = (value: string | undefined) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : undefined;

/** Cover from the first departure to the last arrival of the reviewed itinerary, for the countries visited. */
export function insuranceTrip(criteria: Criteria, review: Review, countryOf: ReadonlyMap<string, string>):
  {startDate: string; endDate: string; destinations: string[]; journeyType: "DOMESTIC" | "INTERNATIONAL"} | {unavailable: string} {
  const segments = (review?.tripInfos ?? []).flatMap(trip => trip.sI ?? []);
  const legs = criteria.legs ?? [{from: criteria.from ?? "", to: criteria.to ?? "", date: criteria.date ?? ""}, ...(criteria.returnDate ? [{from: criteria.to ?? "", to: criteria.from ?? "", date: criteria.returnDate}] : [])];
  const startDate = day(segments[0]?.dt) ?? day(criteria.date);
  const endDate = day(segments.at(-1)?.at) ?? day(criteria.returnDate) ?? day(legs.at(-1)?.date) ?? startDate;
  if (!startDate || !endDate || endDate < startDate) return {unavailable: "Travel insurance needs the trip dates."};
  const airports = [...legs.flatMap(leg => [leg.from, leg.to]), ...segments.flatMap(segment => [segment.da?.code, segment.aa?.code])].filter((code): code is string => Boolean(code));
  const countries = airports.map(code => countryOf.get(code));
  if (!countries.length || countries.some(country => !country)) return {unavailable: "Travel insurance is not available for this itinerary."};
  if (countries.some(country => blocked.has(country!))) return {unavailable: "Travel insurance is not available for this destination."};
  const domestic = countries.every(country => country === "IN");
  const arrivals = [...legs.map(leg => leg.to), ...segments.map(segment => segment.aa?.code)].map(code => code ? countryOf.get(code) : undefined);
  const destinations = domestic ? ["IN"] : [...new Set(arrivals.filter((country): country is string => Boolean(country) && country !== "IN"))];
  const days = Math.round((Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000) + 1;
  if (!destinations.length || days > (domestic ? 30 : 90)) return {unavailable: domestic ? "Domestic travel insurance covers trips of up to 30 days." : "Travel insurance covers trips of up to 90 days."};
  return {startDate, endDate, destinations, journeyType: domestic ? "DOMESTIC" : "INTERNATIONAL"};
}
