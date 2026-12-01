import "server-only";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import airports from "@/data/airports.json";
import { database, transaction } from "./db";
import { owned, assertFresh, pricingRule, type Actor } from "./supplier-flow";
import { customerTotal } from "./customer-pricing";
import { HttpError } from "./http";
import { requestLimit } from "./request-limit";
import { guestSchema, minor, type Guests } from "./providers/contracts";
import { seal, unseal } from "./vault";
import { bookTripsafe, searchTripsafe, tripsafeConfig, tripsafeDetail, TripsafeError, type TripsafeConfig, type TripsafeSearch } from "./providers/tripsafe";
import { insuranceMinor, insuranceTrip, type CheckoutInsurance } from "./checkout-insurance-contract";

export { insuranceMinor, insuranceTrip };
export type { CheckoutInsurance };
const countryOf = new Map((airports as {code: string; country: string}[]).map(airport => [airport.code, airport.country]));
const dobs = z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).min(1).max(10);

/** Price TripSafe (embedded plan) for this quote's travellers, or remove it. The browser sends
 * only dates of birth; the plan, price and trip come from TripSafe and the reviewed quote. */
export async function saveCheckoutInsurance(quoteId: string, travellerDobs: string[] | null, actor: Actor, options: {config?: TripsafeConfig | null; fetch?: typeof fetch} = {}) {
  await requestLimit(actor.userId, "checkout-insurance", 20);
  const quote = await owned("supplier_quotes", quoteId, actor); assertFresh(quote.expires_at);
  if (quote.product !== "FLIGHT" || quote.service_kind) throw new HttpError(400, "Travel insurance can be added to a flight booking.");
  const search = await owned("supplier_searches", quote.search_id, actor);
  const party = Number(search.criteria.adults) + Number(search.criteria.children ?? 0) + Number(search.criteria.infants ?? 0);
  let insurance: CheckoutInsurance | undefined;
  if (travellerDobs) {
    const config = options.config === undefined ? tripsafeConfig() : options.config;
    if (!config) throw new HttpError(503, "Travel insurance is not available right now.");
    const given = dobs.safeParse(travellerDobs);
    if (!given.success || given.data.length !== party) throw new HttpError(400, `Enter a date of birth for each of the ${party} traveller${party === 1 ? "" : "s"}.`);
    const trip = insuranceTrip(search.criteria, quote.review, countryOf);
    if ("unavailable" in trip) throw new HttpError(400, trip.unavailable);
    const ages = given.data.map(dob => ageOn(dob, trip.startDate));
    if (ages.some(age => age === null || age < 0)) throw new HttpError(400, "Enter valid dates of birth in the past.");
    if (ages.some(age => (age ?? 0) > 70)) throw new HttpError(400, "Travel insurance is available for travellers up to 70 years old.");
    const request: TripsafeSearch = {startDate: trip.startDate, endDate: trip.endDate, travellerDobs: given.data, destinations: trip.destinations.map(key => ({key, type: "COUNTRY"})), journeyType: trip.journeyType, funnelType: "EMBEDDED"};
    let result;
    try { result = await searchTripsafe(config, request, {fetch: options.fetch}); }
    catch (error) { throw error instanceof TripsafeError ? new HttpError(error.status === 503 ? 503 : 502, error.message) : error; }
    // The embedded funnel offers one plan (Classic Super); take it, or the first plan returned.
    const plan = result.productInfo.find(item => /classic\s*super/i.test(item.productName ?? "")) ?? result.productInfo[0];
    if (!plan) throw new HttpError(502, "No insurance plan is available for this trip.");
    const supplierMinor = minor(plan.fareDetails.totalFare);
    if (supplierMinor <= 0) throw new HttpError(502, "The insurance price could not be confirmed.");
    insurance = {
      searchId: result.searchId, productId: plan.productId, planName: plan.productName ?? "TripSafe", coverage: plan.planCoverage ?? null, insurer: plan.insuranceProvider ?? null,
      supplierMinor, priceMinor: supplierMinor, dobs: given.data, ...trip,
      benefits: (plan.productBenefits ?? []).filter(item => item.visibility === "BANNER" || item.sumInsured).slice(0, 8).map(item => ({name: item.name, ...(item.sumInsured ? {sumInsured: item.sumInsured} : {})})),
      ...(result.tnc ? {tnc: {...(result.tnc.insurance ? {insurance: result.tnc.insurance} : {}), ...(result.tnc.tripjack ? {tripjack: result.tnc.tripjack} : {}), ...(result.tnc.assistance ? {assistance: result.tnc.assistance} : {})}} : {}),
    };
  }
  const flightTotal = customerTotal(Number(quote.supplier_minor), await pricingRule("FLIGHT", actor));
  const totalMinor = flightTotal + (insurance?.priceMinor ?? 0);
  const {checkoutInsurance: _previous, ...rest} = quote.selection ?? {}; void _previous;
  const selection = insurance ? {...rest, checkoutInsurance: insurance} : rest;
  assertFresh(quote.expires_at);
  await transaction(async tx => {
    const locked = await tx.query("SELECT * FROM supplier_quotes WHERE id=$1 FOR UPDATE", [quote.id]);
    if (locked.rows[0].fare_validation_state) throw new HttpError(409, "Payment checks have started. Review a new quote to change insurance.");
    if (!isDeepStrictEqual(locked.rows[0].selection, quote.selection)) throw new HttpError(409, "Your checkout changed. Try again.");
    const orders = await tx.query("SELECT id FROM orders WHERE quote_id=$1", [quote.id]);
    if (orders.rowCount) throw new HttpError(409, "Checkout already started. Insurance cannot be changed.");
    // Like extras, a change of total clears any promo so it is applied to the new total.
    await tx.query("UPDATE supplier_quotes SET selection=$2,total_minor=$3,promo_code_id=NULL,undiscounted_minor=NULL,discount_minor=0 WHERE id=$1", [quote.id, selection, totalMinor]);
  });
  return {quoteId, totalMinor, insurance: insurance ? publicInsurance(insurance) : null, expiresAt: quote.expires_at};
}
export async function checkoutInsuranceOffer(quoteId: string, actor: Actor) {
  const quote = await owned("supplier_quotes", quoteId, actor); assertFresh(quote.expires_at);
  if (quote.product !== "FLIGHT" || quote.service_kind || !tripsafeConfig()) return {available: false as const};
  const search = await owned("supplier_searches", quote.search_id, actor);
  const trip = insuranceTrip(search.criteria, quote.review, countryOf);
  const travellers = Number(search.criteria.adults) + Number(search.criteria.children ?? 0) + Number(search.criteria.infants ?? 0);
  if ("unavailable" in trip || travellers > 10) return {available: false as const, reason: "unavailable" in trip ? trip.unavailable : "Travel insurance covers up to 10 travellers."};
  const selected: CheckoutInsurance | undefined = quote.selection?.checkoutInsurance;
  return {available: true as const, travellers, startDate: trip.startDate, endDate: trip.endDate, journeyType: trip.journeyType, selected: selected ? publicInsurance(selected) : null};
}
export function publicInsurance(value: CheckoutInsurance) {
  return {planName: value.planName, coverage: value.coverage, insurer: value.insurer, priceMinor: value.priceMinor, startDate: value.startDate, endDate: value.endDate, travellers: value.dobs.length, benefits: value.benefits, tnc: value.tnc ?? null};
}
function ageOn(dob: string, date: string) {
  const birth = Date.parse(`${dob}T00:00:00Z`), on = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(birth) || new Date(birth).toISOString().slice(0, 10) !== dob || birth > Date.now()) return null;
  const b = new Date(birth), o = new Date(on);
  return o.getUTCFullYear() - b.getUTCFullYear() - (o.getUTCMonth() < b.getUTCMonth() || (o.getUTCMonth() === b.getUTCMonth() && o.getUTCDate() < b.getUTCDate()) ? 1 : 0);
}

/** Dates of birth at payment must be the ones the insurance was priced for. */
export function assertInsuredTravellers(selection: {checkoutInsurance?: CheckoutInsurance} | null | undefined, guests: Guests) {
  const insurance = selection?.checkoutInsurance;
  if (!insurance) return;
  if (guests.travellers.length !== insurance.dobs.length || guests.travellers.some((traveller, index) => traveller.dob !== insurance.dobs[index]))
    throw new HttpError(409, "Dates of birth changed after insurance was priced. Update travel insurance before paying.");
}

// ── Issuing after the flight is ticketed ─────────────────────────────────────────────
const finished = new Set(["SUCCESS"]), failedStatuses = new Set(["FAILED", "ABORTED", "PAYMENT_FAILED", "CANCELLED", "UNCONFIRMED"]);
const title = (value: string) => value.toUpperCase();
const gender = (value: string) => value === "Mr" || value === "Master" ? "Male" : "Female";
export function tripsafeBookingPayload(insurance: CheckoutInsurance, searchId: string, guests: Guests, payUserId?: string) {
  const phone = guests.phone.replace(/[^\d]/g, "").slice(-10);
  return {
    searchId, productId: insurance.productId,
    travellerInfos: guests.travellers.map((traveller, index) => ({
      id: index + 1, dob: insurance.dobs[index], title: title(traveller.ti), firstName: traveller.fN, lastName: traveller.lN, emailId: guests.email, contactNumber: phone,
      gender: gender(traveller.ti), isInsuranceOpted: true, ...(traveller.pNum ? {passportNumber: traveller.pNum} : {}), ...(traveller.pNat ? {passportNationality: traveller.pNat} : {}),
    })),
    deliveryInfo: {emails: [guests.email], contacts: [phone]},
    ...(payUserId ? {paymentOptions: {payUserId, paymentMedium: "WALLET"}} : {}),
  };
}

/** One policy job: book once (the attempt is recorded first), then read the booking until issued. */
// Rows are read by column name, as with the pg client used elsewhere.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = {query: (sql: string, values?: unknown[]) => Promise<{rows: any[]; rowCount: number | null}>};
export async function runInsuranceJob(options: {config?: TripsafeConfig | null; fetch?: typeof fetch; db?: Db; transaction?: <T>(work: (tx: Db) => Promise<T>) => Promise<T>} = {}) {
  const db: Db = options.db ?? database(), inTransaction = options.transaction ?? (<T,>(work: (tx: Db) => Promise<T>) => transaction(tx => work(tx)));
  const config = options.config === undefined ? tripsafeConfig() : options.config;
  if (!config) return false;
  const lease = randomUUID();
  const claim = await db.query(`UPDATE insurance_policies SET lease_token=$1,lease_until=now()+interval '120 seconds'
    WHERE order_id=(SELECT order_id FROM insurance_policies WHERE status IN ('PENDING','BOOKING') AND next_attempt<=now() AND (lease_until IS NULL OR lease_until<now()) ORDER BY next_attempt FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`, [lease]);
  const job = claim.rows[0]; if (!job) return false;
  const finish = async (status: "ISSUED" | "FAILED" | "REVIEW" | "BOOKING" | "PENDING", values: {supplierBookingId?: string; details?: unknown; reason?: string} = {}) => inTransaction(async tx => {
    const terminal = status === "ISSUED" || status === "FAILED" || status === "REVIEW";
    const updated = await tx.query(`UPDATE insurance_policies SET status=$3,supplier_booking_id=COALESCE($4,supplier_booking_id),details_encrypted=COALESCE($5,details_encrypted),failure_reason=COALESCE($6,failure_reason),
      checks=checks+1,next_attempt=now()+interval '10 seconds',lease_token=NULL,lease_until=NULL,updated_at=now() WHERE order_id=$1 AND lease_token=$2 RETURNING order_id`,
    [job.order_id, lease, status, values.supplierBookingId ?? null, values.details === undefined ? null : seal(values.details, `insurance:${job.order_id}`), values.reason ?? null]);
    if (updated.rowCount && terminal) await tx.query("INSERT INTO outbox_events(id,aggregate_id,event_type,payload) VALUES($1,$2,$3,$4)", [randomUUID(), job.order_id, status === "ISSUED" ? "insurance.issued" : status === "FAILED" ? "insurance.failed" : "insurance.review_required", {bookingId: job.order_id, status, priceMinor: Number(job.price_minor)}]);
  });
  try {
    const order = (await db.query("SELECT o.id,o.status,o.guests_encrypted,q.selection FROM orders o JOIN supplier_quotes q ON q.id=o.quote_id WHERE o.id=$1", [job.order_id])).rows[0];
    const insurance: CheckoutInsurance | undefined = order?.selection?.checkoutInsurance;
    if (!order || !insurance) { await finish("REVIEW", {reason: "Insurance selection is missing."}); return true; }
    if (!job.attempted) {
      if (order.status !== "TICKETED") { await finish("FAILED", {reason: "The flight is not ticketed."}); return true; }
      const guests = guestSchema.parse(unseal(order.guests_encrypted, order.id));
      // A fresh search right before booking: the searchId expires, and the plan and price must still match.
      const fresh = await searchTripsafe(config, {startDate: insurance.startDate, endDate: insurance.endDate, travellerDobs: insurance.dobs, destinations: insurance.destinations.map(key => ({key, type: "COUNTRY"})), journeyType: insurance.journeyType, funnelType: "EMBEDDED"}, {fetch: options.fetch});
      const plan = fresh.productInfo.find(item => item.productId === insurance.productId);
      if (!plan || minor(plan.fareDetails.totalFare) > insurance.supplierMinor) { await finish("FAILED", {reason: plan ? "The insurance price increased." : "The insurance plan is no longer offered."}); return true; }
      const marked = await db.query("UPDATE insurance_policies SET attempted=true,status='BOOKING' WHERE order_id=$1 AND lease_token=$2 AND attempted=false RETURNING order_id", [job.order_id, lease]);
      if (!marked.rowCount) return true;
      let booked;
      try { booked = await bookTripsafe(config, tripsafeBookingPayload(insurance, fresh.searchId, guests, config.payUserId), {fetch: options.fetch}); }
      catch (error) {
        // A clear validation rejection booked nothing; anything else is uncertain and needs a person.
        const rejected = error instanceof TripsafeError && error.httpStatus !== null && error.httpStatus >= 400 && error.httpStatus < 500;
        await finish(rejected ? "FAILED" : "REVIEW", {reason: rejected ? `TripSafe rejected the booking (${error instanceof TripsafeError ? error.code ?? error.httpStatus : "error"}).` : "The insurance booking response was not received."});
        return true;
      }
      job.supplier_booking_id = booked.bookingId;
      await db.query("UPDATE insurance_policies SET supplier_booking_id=$2 WHERE order_id=$1 AND lease_token=$3", [job.order_id, booked.bookingId, lease]);
    }
    if (!job.supplier_booking_id) { await finish("REVIEW", {reason: "The insurance booking reference was not recorded."}); return true; }
    const detail = await tripsafeDetail(config, job.supplier_booking_id, {fetch: options.fetch});
    if (finished.has(detail.status) && (detail.productInfo?.insuranceTravellerInfos ?? []).some(traveller => traveller.policyId)) await finish("ISSUED", {details: detail});
    else if (failedStatuses.has(detail.status)) await finish("FAILED", {details: detail, reason: `TripSafe status ${detail.status}.`});
    else if (Number(job.checks) >= 30) await finish("REVIEW", {details: detail, reason: `TripSafe status ${detail.status} after repeated checks.`});
    else await finish("BOOKING", {details: detail});
  } catch (error) {
    console.warn("[insurance:job-failed]", {orderId: job.order_id, code: error instanceof TripsafeError ? error.code : "OPERATION_FAILED"});
    if (Number(job.checks) >= 30) await finish("REVIEW", {reason: "Insurance could not be confirmed after repeated attempts."});
    else await db.query("UPDATE insurance_policies SET checks=checks+1,next_attempt=now()+interval '30 seconds',lease_token=NULL,lease_until=NULL WHERE order_id=$1 AND lease_token=$2", [job.order_id, lease]);
  }
  return true;
}

/** Customer view of the policy, read after the order's own ownership check. */
export async function insuranceView(orderId: string) {
  const row = (await database().query("SELECT status,price_minor::text,details_encrypted,failure_reason FROM insurance_policies WHERE order_id=$1", [orderId])).rows[0];
  if (!row) return null;
  let policies: {name: string; policyId: string}[] = [], plan: string | null = null;
  try {
    const detail = row.details_encrypted ? unseal(row.details_encrypted, `insurance:${orderId}`) as {productIdentifier?: string; productInfo?: {insuranceTravellerInfos?: {firstName?: string; lastName?: string; policyId?: string}[]}} : null;
    plan = detail?.productIdentifier ?? null;
    policies = (detail?.productInfo?.insuranceTravellerInfos ?? []).filter(item => item.policyId).map(item => ({name: [item.firstName, item.lastName].filter(Boolean).join(" ").trim(), policyId: item.policyId!}));
  } catch { policies = []; }
  return {status: row.status as string, priceMinor: Number(row.price_minor), plan, policies};
}
