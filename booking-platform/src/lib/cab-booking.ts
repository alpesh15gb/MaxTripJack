import "server-only";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import { database, transaction } from "./db";
import { HttpError } from "./http";
import { requestLimit } from "./request-limit";
import { owned, assertFresh, type Actor } from "./supplier-flow";
import { customerTotal, type PricingRule } from "./customer-pricing";
import { bookingPhoneParts } from "./booking-phone";
import { guestSchema, type Guests } from "./providers/contracts";
import { seal, unseal } from "./vault";
import { isGuestActor, guestContactHash } from "./guest-checkout";
import { razorpay, razorpayKey } from "./providers/razorpay";
import { markGatewayIntentUnknown, persistGatewayOrder } from "./payment-intent";
import { cabs, cabsConfig, CabsError, cabPlaces, cabLatLong, cabQuotes, cabBooked, cabDetails, cabAmendment, cabCancelled, type CabsConfig } from "./providers/tripjack-cabs";
import { z } from "zod";
import {
  cabBookingBody, cabCustomerRefundMinor, cabItinerary, cabOptions, cabPaymentBody, cabPoint, cabQuoteRequest, cabTimingProblem, findCabQuote, supplierFareMinor,
  type CabOption, type CabPassenger, type CabQuoteData, type CabSearch,
} from "./cab-contract";

export { cabsConfig };
// Rows are read by column name, as with the pg client used elsewhere.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = {query: (sql: string, values?: unknown[]) => Promise<{rows: any[]; rowCount: number | null}>};
type Options = {config?: CabsConfig | null; fetch?: typeof fetch; db?: Db; transaction?: <T>(work: (tx: Db) => Promise<T>) => Promise<T>; now?: number};
const settings = (options: Options) => ({
  config: options.config === undefined ? cabsConfig() : options.config, fetch: options.fetch, db: options.db ?? database() as unknown as Db,
  inTransaction: options.transaction ?? (<T,>(work: (tx: Db) => Promise<T>) => transaction(tx => work(tx as unknown as Db))),
});
const unavailable = (error: unknown) => error instanceof CabsError ? new HttpError(error.status === 503 ? 503 : 502, error.status === 503 ? "Cab booking is not available right now." : "We could not get cab options right now. Please try again.") : error;

async function cabRule(actor: Actor, db: Db): Promise<PricingRule | undefined> {
  return (await db.query("SELECT * FROM pricing_rules WHERE active=true AND product='CAB' AND (company_id=$1 OR company_id IS NULL) ORDER BY company_id NULLS LAST,created_at DESC LIMIT 1", [actor.companyId])).rows[0];
}

/** Place suggestions for pickup and drop-off. */
export async function cabPlaceSuggestions(query: string, actor: Actor, options: Options = {}) {
  const {config, fetch} = settings(options);
  if (!config) throw new HttpError(503, "Cab booking is not available right now.");
  await requestLimit(actor.userId, "cab-places", 60);
  try {
    const result = await cabs(config, "POST", "/cabs/v1/google-places", {input: query}, cabPlaces, {fetch, timeoutMs: 10_000});
    return result.places.filter(place => /^[A-Za-z0-9_-]{3,400}$/.test(place.id)).slice(0, 8).map(place => ({placeId: place.id, label: (place.displayLabel || place.name || "").slice(0, 300)})).filter(place => place.label.length >= 2);
  } catch (error) { throw unavailable(error); }
}

/** Vehicle options with customer prices. The TripJack quote is kept server-side for booking. */
export async function searchCabQuotes(search: CabSearch, actor: Actor, options: Options = {}) {
  const {config, fetch, db} = settings(options);
  if (!config) throw new HttpError(503, "Cab booking is not available right now.");
  const timing = cabTimingProblem(search, options.now ?? Date.now());
  if (timing) throw new HttpError(400, timing);
  await requestLimit(actor.userId, "cab-search", 20);
  let data: CabQuoteData;
  try {
    // Coordinates always come from TripJack for the chosen place, never from the browser.
    const [origin, destination] = await Promise.all([search.pickup, search.drop].map(place => cabs(config, "POST", "/cabs/v1/get-lat-long", {placeId: place.placeId}, cabLatLong, {fetch, timeoutMs: 10_000})));
    data = await cabs(config, "POST", "/cabs/v2/quotes", cabQuoteRequest(search, cabPoint(search.pickup.label, origin.location, origin.address), cabPoint(search.drop.label, destination.location, destination.address)), cabQuotes, {fetch}) as CabQuoteData;
  } catch (error) { throw unavailable(error); }
  const rule = await cabRule(actor, db);
  const cabOptionsList = cabOptions(data, supplier => customerTotal(supplier, rule));
  const id = randomUUID();
  const saved = await db.query("INSERT INTO supplier_searches(id,user_id,company_id,product,criteria,results,correlation_id,expires_at,provider_environment) VALUES($1,$2,$3,'CAB',$4,$5,$6,now()+interval '20 minutes',$7) RETURNING expires_at",
    [id, actor.userId, actor.companyId, search, {quotes: data}, randomUUID(), config.host.includes("apitest") ? "uat" : "production"]);
  return {searchId: id, expiresAt: saved.rows[0].expires_at, journey: {distance: data.journeyInfo.distance ?? null, durationMinutes: data.journeyInfo.duration ?? null, pickup: data.routeDetails.origin.displayAddress, drop: data.routeDetails.destination.displayAddress}, options: cabOptionsList};
}

const passengerGuests = (passenger: CabPassenger): Guests => {
  const phone = bookingPhoneParts(passenger.phone);
  if (!phone) throw new HttpError(400, "Enter a valid mobile number.");
  return guestSchema.parse({travellers: [{ti: passenger.title, pt: "ADULT", fN: passenger.firstName, lN: passenger.lastName}], email: passenger.email, phone: phone.international});
};

/** Create (or reopen) the order and its Razorpay payment for one cab option. */
export async function startCabCheckout(input: {searchId: string; optionId: string; passenger: CabPassenger; acceptedTotalMinor: number}, actor: Actor, options: Options = {}) {
  const {config} = settings(options);
  if (!config) throw new HttpError(503, "Cab booking is not available right now.");
  const search = await owned("supplier_searches", input.searchId, actor);
  if (search.product !== "CAB") throw new HttpError(404, "Record not found.");
  assertFresh(search.expires_at);
  const criteria = search.criteria as CabSearch, data = search.results.quotes as CabQuoteData;
  const timing = cabTimingProblem(criteria, options.now ?? Date.now());
  if (timing) throw new HttpError(409, `${timing} Search again to continue.`);
  const rule = await cabRule(actor, database() as unknown as Db);
  const priced: CabOption | undefined = cabOptions(data, supplier => customerTotal(supplier, rule)).find(item => item.id === input.optionId);
  if (!priced) throw new HttpError(409, "This cab is no longer available. Search again to continue.");
  if (priced.totalMinor !== input.acceptedTotalMinor) throw new HttpError(409, "Price changed. Check the latest price before paying.");
  const guests = passengerGuests(input.passenger);
  const key = razorpayKey();
  const ownership = [input.searchId, input.optionId, actor.userId, actor.companyId];
  const intent = await transaction(async tx => {
    // One checkout per search and cab: a repeated click reopens the same payment.
    const existing = await tx.query(`SELECT o.id,o.status,o.guests_encrypted,g.gateway_order_id,g.provider FROM orders o JOIN supplier_quotes q ON q.id=o.quote_id JOIN gateway_intents g ON g.order_id=o.id
      WHERE q.search_id=$1 AND q.selection->>'optionId'=$2 AND o.user_id=$3 AND o.company_id IS NOT DISTINCT FROM $4::uuid FOR UPDATE OF o`, ownership);
    const prior = existing.rows[0];
    if (prior) {
      if (!isDeepStrictEqual(unseal(prior.guests_encrypted, prior.id), guests)) throw new HttpError(409, "This cab checkout already has different passenger details. Open My trips to check it before paying.");
      if (prior.status !== "PAYMENT_PENDING" || prior.provider !== "RAZORPAY") throw new HttpError(409, "This checkout cannot be reopened. Check My trips before paying again.");
      return {id: prior.id as string, created: false, gatewayOrderId: prior.gateway_order_id as string | null};
    }
    const fresh = await tx.query("SELECT expires_at>clock_timestamp() AS fresh FROM supplier_searches WHERE id=$1", [input.searchId]);
    if (!fresh.rows[0]?.fresh) throw new HttpError(409, "This quote or search expired. Search and review again.");
    const quoteId = randomUUID(), id = randomUUID(), found = findCabQuote(data, input.optionId)!;
    const extras = {...(input.passenger.flightNumber ? {flightNumber: input.passenger.flightNumber} : {}), ...(input.passenger.serviceRequest ? {serviceRequest: input.passenger.serviceRequest} : {})};
    await tx.query("INSERT INTO supplier_quotes(id,search_id,user_id,company_id,product,selection,review,supplier_booking_id,supplier_minor,total_minor,expires_at) VALUES($1,$2,$3,$4,'CAB',$5,$6,$7,$8,$9,$10)",
      [quoteId, input.searchId, actor.userId, actor.companyId, {optionId: input.optionId, ...extras}, {option: priced, journeyInfo: data.journeyInfo}, found.quote.quotationId, priced.supplierMinor, priced.totalMinor, search.expires_at]);
    await tx.query("INSERT INTO orders(id,reference,user_id,company_id,product,status,total_minor,supplier_minor,quote_id,guests_encrypted,policy_snapshot,itinerary_summary) VALUES($1,$2,$3,$4,'CAB','PAYMENT_PENDING',$5,$6,$7,$8,$9,$10)",
      [id, `MT-${id.slice(0, 8).toUpperCase()}`, actor.userId, actor.companyId, priced.totalMinor, priced.supplierMinor, quoteId, seal(guests, id), {cancellation: priced.cancellation}, cabItinerary(criteria, priced, data)]);
    if (isGuestActor(actor)) await tx.query("UPDATE orders SET guest_contact_hash=$2 WHERE id=$1", [id, guestContactHash(guests.email)]);
    await tx.query("INSERT INTO gateway_intents(order_id,provider) VALUES($1,'RAZORPAY')", [id]);
    return {id, created: true, gatewayOrderId: null};
  });
  if (!intent.created) {
    if (!intent.gatewayOrderId) throw new HttpError(409, "Payment order creation is pending reconciliation. Do not create another payment.");
    return {bookingId: intent.id, orderId: intent.gatewayOrderId, keyId: key.id, amount: priced.totalMinor, currency: "INR"};
  }
  try {
    const gateway = await razorpay("/orders", {amount: priced.totalMinor, currency: "INR", receipt: intent.id, partial_payment: false});
    if (!gateway.id || gateway.amount !== priced.totalMinor || gateway.currency !== "INR") throw new Error("Gateway contract mismatch");
    await transaction(tx => persistGatewayOrder(tx, intent.id, gateway, "CREATE"));
    return {bookingId: intent.id, orderId: gateway.id as string, keyId: key.id, amount: priced.totalMinor, currency: "INR"};
  } catch (error) { await transaction(tx => markGatewayIntentUnknown(tx, intent.id)); throw error; }
}

/** Called by the booking worker once a cab order is paid: hand it to the cab job. */
export async function queueCabBooking(tx: Db, orderId: string, lease: string) {
  await tx.query("INSERT INTO cab_bookings(order_id) VALUES($1) ON CONFLICT(order_id) DO NOTHING", [orderId]);
  await tx.query("UPDATE booking_jobs SET state='DONE',lease_until=NULL,lease_token=NULL WHERE order_id=$1 AND lease_token=$2", [orderId, lease]);
}

// ── Booking and paying TripJack after the customer has paid ─────────────────────────
const rejected = (error: unknown) => error instanceof CabsError && error.httpStatus !== null && error.httpStatus >= 400 && error.httpStatus < 500;
const confirmed = (order: {status?: string | null; paymentStatus?: string | null}) => order.paymentStatus === "SUCCESS" || order.status === "PAYMENT_SUCCESS" || order.status === "CONFIRMED";
const failedStatuses = new Set(["FAILED", "PAYMENT_FAILED", "CANCELLED", "ABORTED"]);

/** One cab job: book once and pay once (each attempt is recorded first), then read the booking until confirmed. */
export async function runCabJob(options: Options = {}) {
  const {config, fetch, db, inTransaction} = settings(options);
  if (!config) return false;
  const lease = randomUUID();
  const claim = await db.query(`UPDATE cab_bookings SET lease_token=$1,lease_until=now()+interval '120 seconds'
    WHERE order_id=(SELECT order_id FROM cab_bookings WHERE status IN ('PENDING','BOOKED','PAYING') AND next_attempt<=now() AND (lease_until IS NULL OR lease_until<now()) ORDER BY next_attempt FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`, [lease]);
  const job = claim.rows[0]; if (!job) return false;
  type Outcome = "CONFIRMED" | "FAILED" | "REVIEW" | "BOOKED" | "PAYING";
  const finish = (status: Outcome, values: {details?: unknown; reason?: string; trackingLink?: string | null; rideStatus?: string | null} = {}) => inTransaction(async tx => {
    const terminal = status === "CONFIRMED" || status === "FAILED" || status === "REVIEW";
    const updated = await tx.query(`UPDATE cab_bookings SET status=$3,details_encrypted=COALESCE($4,details_encrypted),failure_reason=COALESCE($5,failure_reason),tracking_link=COALESCE($6,tracking_link),ride_status=COALESCE($7,ride_status),
      checks=checks+1,next_attempt=now()+interval '10 seconds',lease_token=NULL,lease_until=NULL,updated_at=now() WHERE order_id=$1 AND lease_token=$2 RETURNING order_id`,
    [job.order_id, lease, status, values.details === undefined ? null : seal(values.details, `cab:${job.order_id}`), values.reason ?? null, values.trackingLink?.startsWith("https://") ? values.trackingLink.slice(0, 1000) : null, values.rideStatus?.slice(0, 60) ?? null]);
    if (!updated.rowCount || !terminal) return;
    const orderStatus = status === "CONFIRMED" ? "CONFIRMED" : status === "FAILED" ? "BOOKING_FAILED" : "MANUAL_REVIEW";
    await tx.query("UPDATE orders SET status=$2,supplier_status=$3,revision=revision+1,updated_at=now() WHERE id=$1 AND status IN ('PAID','BOOKING_PENDING')", [job.order_id, orderStatus, status]);
    await tx.query("INSERT INTO outbox_events(id,aggregate_id,event_type,payload) VALUES($1,$2,$3,$4)", [randomUUID(), job.order_id, status === "CONFIRMED" ? "booking.confirmed" : status === "FAILED" ? "booking.failed" : "booking.review_required",
      {bookingId: job.order_id, supplierBookingId: job.supplier_booking_id ?? null, status: orderStatus, ...(values.reason ? {reason: values.reason} : {})}]);
  });
  try {
    const order = (await db.query("SELECT o.id,o.status,o.guests_encrypted,o.supplier_minor,o.total_minor,q.selection,s.results FROM orders o JOIN supplier_quotes q ON q.id=o.quote_id JOIN supplier_searches s ON s.id=q.search_id WHERE o.id=$1", [job.order_id])).rows[0];
    if (!order) { await finish("REVIEW", {reason: "The cab order is missing."}); return true; }
    if (!job.book_attempted) {
      if (order.status !== "PAID") { await finish("FAILED", {reason: "The order is not paid."}); return true; }
      const paid = await db.query("SELECT id FROM payments WHERE order_id=$1 AND status='CAPTURED' AND amount_minor=$2", [order.id, order.total_minor]);
      if (!paid.rows.length) { await finish("REVIEW", {reason: "No verified payment for this cab."}); return true; }
      const guests = guestSchema.parse(unseal(order.guests_encrypted, order.id)), traveller = guests.travellers[0];
      const body = cabBookingBody(order.results.quotes, order.selection.optionId, {firstName: traveller.fN, lastName: traveller.lN, email: guests.email, phone: guests.phone, flightNumber: order.selection.flightNumber, serviceRequest: order.selection.serviceRequest}, {payUserId: config.payUserId, email: config.agentEmail, phone: config.agentPhone});
      // Record the attempt before calling TripJack; a lost reply is never booked a second time.
      const marked = await inTransaction(async tx => {
        const updated = await tx.query("UPDATE cab_bookings SET book_attempted=true,status='BOOKING' WHERE order_id=$1 AND lease_token=$2 AND book_attempted=false RETURNING order_id", [job.order_id, lease]);
        if (updated.rowCount) await tx.query("UPDATE orders SET status='BOOKING_PENDING',revision=revision+1,updated_at=now() WHERE id=$1 AND status='PAID'", [job.order_id]);
        return Boolean(updated.rowCount);
      });
      if (!marked) return true;
      let booked;
      try { booked = await cabs(config, "POST", "/cabs/v2/booking", body, cabBooked, {fetch}); }
      catch (error) {
        await finish(rejected(error) ? "FAILED" : "REVIEW", {reason: rejected(error) ? `TripJack rejected the cab booking (${error instanceof CabsError ? error.code ?? error.httpStatus : "error"}).` : "The cab booking response was not received."});
        return true;
      }
      const amountMinor = booked.totalPrice == null ? Number(order.supplier_minor) : supplierFareMinor(booked.totalPrice);
      await db.query("UPDATE cab_bookings SET supplier_booking_id=$2,supplier_amount_minor=$3,tracking_link=$4 WHERE order_id=$1 AND lease_token=$5", [job.order_id, booked.id, amountMinor, booked.trackingLink?.startsWith("https://") ? booked.trackingLink.slice(0, 1000) : null, lease]);
      await db.query("UPDATE orders SET supplier_booking_id=$2,updated_at=now() WHERE id=$1", [job.order_id, booked.id]);
      Object.assign(job, {supplier_booking_id: booked.id, supplier_amount_minor: amountMinor});
      // Never pay TripJack more than the fare the customer was charged for.
      if (amountMinor > Number(order.supplier_minor)) { await finish("FAILED", {reason: "The cab fare increased at booking; it was not paid."}); return true; }
    }
    if (!job.supplier_booking_id) { await finish("REVIEW", {reason: "The cab booking reference was not recorded."}); return true; }
    if (!job.pay_attempted) {
      const marked = await db.query("UPDATE cab_bookings SET pay_attempted=true,status='PAYING' WHERE order_id=$1 AND lease_token=$2 AND pay_attempted=false RETURNING order_id", [job.order_id, lease]);
      if (!marked.rowCount) return true;
      try { await cabs(config, "POST", "/cabs/v1/payment/create", cabPaymentBody(job.supplier_booking_id, Number(job.supplier_amount_minor) / 100, config.payUserId), z.unknown(), {fetch}); }
      catch (error) {
        if (rejected(error)) { await finish("FAILED", {reason: `TripJack did not take the wallet payment (${error instanceof CabsError ? error.code ?? error.httpStatus : "error"}).`}); return true; }
        // Otherwise the payment may have gone through: read the booking below.
      }
    }
    const details = await cabs(config, "GET", "/cabs/v1/booking/details", undefined, cabDetails, {fetch, query: {bookingIds: job.supplier_booking_id}});
    const record = details.find(item => item.order.bookingId === job.supplier_booking_id)?.order;
    if (!record) { await finish(Number(job.checks) >= 30 ? "REVIEW" : "PAYING", {reason: "TripJack returned no details for the cab booking."}); return true; }
    const values = {details: record, trackingLink: record.trackingLink ?? null, rideStatus: record.rideStatus ?? null};
    if (confirmed(record)) await finish("CONFIRMED", values);
    else if (failedStatuses.has(record.status ?? "") || record.paymentStatus === "FAILED") await finish("FAILED", {...values, reason: `TripJack status ${record.status ?? record.paymentStatus}.`});
    else if (Number(job.checks) >= 30) await finish("REVIEW", {...values, reason: `TripJack status ${record.status ?? "unknown"} after repeated checks.`});
    else await finish("PAYING", values);
  } catch (error) {
    console.warn("[cabs:job-failed]", {orderId: job.order_id, code: error instanceof CabsError ? error.code : "OPERATION_FAILED"});
    if (Number(job.checks) >= 30 || (job.book_attempted && !job.supplier_booking_id)) await finish("REVIEW", {reason: "The cab booking could not be confirmed after repeated attempts."});
    else await db.query("UPDATE cab_bookings SET checks=checks+1,next_attempt=now()+interval '30 seconds',lease_token=NULL,lease_until=NULL WHERE order_id=$1 AND lease_token=$2", [job.order_id, lease]);
  }
  return true;
}

/** Customer view of the cab, read after the order's own ownership check. */
export async function cabView(orderId: string, db: Db = database() as unknown as Db) {
  const row = (await db.query("SELECT status,supplier_booking_id,tracking_link,ride_status,refund_due_minor::text,details_encrypted FROM cab_bookings WHERE order_id=$1", [orderId])).rows[0];
  if (!row) return null;
  let helpline: string | null = null;
  try { helpline = row.details_encrypted ? (unseal(row.details_encrypted, `cab:${orderId}`) as {helpline?: string}).helpline?.trim().slice(0, 200) ?? null : null; } catch { helpline = null; }
  return {status: row.status as string, supplierBookingId: row.supplier_booking_id as string | null, trackingLink: row.status === "CONFIRMED" ? row.tracking_link as string | null : null, rideStatus: row.ride_status as string | null,
    refundDueMinor: row.refund_due_minor === null ? null : Number(row.refund_due_minor), helpline};
}

// ── Cancellation (TripJack allows cancellation only, no other amendments) ────────────
async function cancellableCab(orderId: string, actor: Actor, db: Db) {
  const order = await owned("orders", orderId, actor);
  if (order.product !== "CAB") throw new HttpError(404, "Record not found.");
  const cab = (await db.query("SELECT * FROM cab_bookings WHERE order_id=$1", [orderId])).rows[0];
  if (order.status !== "CONFIRMED" || cab?.status !== "CONFIRMED" || !cab.supplier_booking_id) throw new HttpError(409, "This cab booking can no longer be cancelled online. Contact support for help.");
  const pickupAt = Date.parse(`${order.itinerary_summary?.pickupAt}:00+05:30`);
  if (Number.isFinite(pickupAt) && pickupAt <= Date.now()) throw new HttpError(409, "The pickup time has passed. Contact support for help.");
  return {order, cab};
}
async function supplierRefund(config: CabsConfig, cab: {supplier_booking_id: string; supplier_amount_minor: string | null}, totalMinor: number, fetchFn?: typeof globalThis.fetch) {
  const charges = await cabs(config, "GET", "/cabs/v1/amendment", undefined, cabAmendment, {fetch: fetchFn, query: {bookingId: cab.supplier_booking_id, type: "CANCELLATION"}});
  const paid = charges.amendment.amountPaid ?? Number(cab.supplier_amount_minor) / 100;
  return {refundMinor: cabCustomerRefundMinor(totalMinor, charges.amendment.refundAmount ?? 0, paid), description: charges.amendment.description?.trim() || null};
}
/** What the customer would get back if they cancelled now. */
export async function cabCancellationQuote(orderId: string, actor: Actor, options: Options = {}) {
  const {config, fetch, db} = settings(options);
  if (!config) throw new HttpError(503, "Cab cancellation is not available right now. Contact support for help.");
  const {order, cab} = await cancellableCab(orderId, actor, db);
  try { return {...await supplierRefund(config, cab, Number(order.total_minor), fetch), paidMinor: Number(order.total_minor)}; }
  catch (error) { throw error instanceof CabsError ? new HttpError(502, "We could not get the cancellation charges right now. Please try again.") : error; }
}
/** Cancel at TripJack for the refund the customer accepted. Refunds are paid by our team. */
export async function cancelCab(orderId: string, acceptedRefundMinor: number, actor: Actor, options: Options = {}) {
  const {config, fetch, db, inTransaction} = settings(options);
  if (!config) throw new HttpError(503, "Cab cancellation is not available right now. Contact support for help.");
  await requestLimit(actor.userId, "cab-cancel", 10);
  const {order, cab} = await cancellableCab(orderId, actor, db);
  let quote;
  try { quote = await supplierRefund(config, cab, Number(order.total_minor), fetch); }
  catch (error) { throw error instanceof CabsError ? new HttpError(502, "We could not get the cancellation charges right now. Please try again.") : error; }
  if (quote.refundMinor !== acceptedRefundMinor) throw new HttpError(409, "The refund amount changed. Check the latest amount before cancelling.");
  const locked = await db.query("UPDATE cab_bookings SET status='CANCELLING',updated_at=now() WHERE order_id=$1 AND status='CONFIRMED' RETURNING order_id", [orderId]);
  if (!locked.rowCount) throw new HttpError(409, "This cab booking is already being cancelled.");
  let result;
  try { result = await cabs(config, "POST", "/cabs/v1/amendment", {bookingId: cab.supplier_booking_id, amendmentType: "CANCELLATION"}, cabCancelled, {fetch}); }
  catch (error) {
    if (rejected(error)) {
      await db.query("UPDATE cab_bookings SET status='CONFIRMED',updated_at=now() WHERE order_id=$1 AND status='CANCELLING'", [orderId]);
      throw new HttpError(409, "TripJack could not cancel this cab. Contact support for help.");
    }
    result = null;
  }
  if (result?.amendStatus !== "SUCCESS") {
    // The outcome is unknown or still pending: our team confirms it with TripJack.
    await db.query("INSERT INTO outbox_events(id,aggregate_id,event_type,payload) VALUES($1,$2,'booking.review_required',$3)", [randomUUID(), orderId, {bookingId: orderId, reason: "Cab cancellation outcome needs checking."}]);
    return {status: "CANCELLING" as const, refundMinor: acceptedRefundMinor};
  }
  await inTransaction(async tx => {
    await tx.query("UPDATE cab_bookings SET status='CANCELLED',refund_due_minor=$2,updated_at=now() WHERE order_id=$1", [orderId, acceptedRefundMinor]);
    await tx.query("UPDATE orders SET status='CANCELLED',revision=revision+1,updated_at=now() WHERE id=$1 AND status='CONFIRMED'", [orderId]);
    await tx.query("INSERT INTO audit_events(id,actor_id,action,entity_id,detail) VALUES($1,$2,'CAB_CANCELLED',$3,$4)", [randomUUID(), actor.userId, orderId, {refundDueMinor: acceptedRefundMinor, amendmentId: result!.id ?? null}]);
    await tx.query("INSERT INTO outbox_events(id,aggregate_id,event_type,payload) VALUES($1,$2,'booking.cancelled',$3)", [randomUUID(), orderId, {bookingId: orderId, refundDueMinor: acceptedRefundMinor}]);
  });
  return {status: "CANCELLED" as const, refundMinor: acceptedRefundMinor};
}
