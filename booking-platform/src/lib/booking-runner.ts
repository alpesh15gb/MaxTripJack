import "server-only";
import { checkoutExtrasFulfilled } from "./checkout-extras-contract";
import { initialFlightBody,validateFlightFare } from "./checkout-extras";
import { FareValidationBlockedError } from "./fare-validation";
import { randomUUID } from "node:crypto";
import { assertHotelPrebookReview,HotelPrebookReviewError } from "./hotel-prebook-review";
import { database,transaction } from "./db";
import { tripjack,paths,Product,TripjackRequestError } from "./providers/tripjack";
import { bookingBody,guestSchema } from "./providers/contracts";
import { seal,unseal } from "./vault";
import { runFlightServiceJob } from "./flight-service-runner";
import { insuranceMinor, insuranceSupplierMinor } from "./checkout-insurance-contract";
import { queueCabBooking } from "./cab-booking";
import type { PoolClient } from "pg";

const activeBooking = (status: string | undefined) => status === "PAID" || status === "BOOKING_PENDING";
async function finishInactiveJob(client: Pick<PoolClient,"query">, orderId: string, lease: string, status: string | undefined) {
 const final = ["TICKETED","CONFIRMED","BOOKING_FAILED","CANCELLED","CLOSED"].includes(status ?? "");
 await client.query("UPDATE booking_jobs SET state=$1,lease_until=NULL,lease_token=NULL WHERE order_id=$2 AND lease_token=$3",
  [final?"DONE":"REVIEW",orderId,lease]);
}
export async function runBookingJob(){
 const lease=randomUUID();
 const claim=await database().query("UPDATE booking_jobs SET lease_token=$1,lease_until=now()+interval '240 seconds' WHERE order_id=(SELECT order_id FROM booking_jobs WHERE state IN ('READY','POLLING') AND next_attempt<=now() AND (lease_until IS NULL OR lease_until<now()) ORDER BY next_attempt FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *",[lease]);
 const job=claim.rows[0];if(!job)return false;
 const result=await database().query("SELECT o.*,q.review,q.selection,q.service_payload,q.created_at AS quote_created_at,q.supplier_booking_id AS reviewed_booking_id FROM orders o JOIN supplier_quotes q ON q.id=o.quote_id WHERE o.id=$1",[job.order_id]);const order=result.rows[0];
 let stage='ELIGIBILITY';
 let rejectedSubmission:TripjackRequestError['upstream']|undefined;
 try{
 if(!activeBooking(order?.status)){
  await finishInactiveJob(database(),job.order_id,lease,order?.status);
  return true;
 }
 if(order.service_kind)return await runFlightServiceJob(job,order,lease);
 // Cab orders are booked and paid by the cab job (book, then pay from the TripJack wallet).
 if(order.product==="CAB"){await transaction(tx=>queueCabBooking(tx,order.id,lease));return true;}
 const product=order.product as Product;
 if(!job.attempted){
  stage='PAYMENT_CHECK';
  const captured=await database().query("SELECT id FROM payments WHERE order_id=$1 AND status='CAPTURED' AND amount_minor=$2",[order.id,order.total_minor]);if(!captured.rowCount)throw Error("No verified payment");
  stage='GUEST_VALIDATION';
  const guests=guestSchema.parse(unseal(order.guests_encrypted,order.id));
  let bookingId=order.reviewed_booking_id;
  if(product==="HOTEL"){
    stage='HOTEL_REVIEW';
    const review=await tripjack("HOTEL",paths.HOTEL.review,order.selection);
    bookingId=assertHotelPrebookReview(order.review,review,Number(order.supplier_minor),new Date(order.quote_created_at).getTime(),Date.now());
  }
  stage='BOOKING_PAYLOAD';
  const payload=product==="FLIGHT"?initialFlightBody(bookingId,Number(order.supplier_minor),guests,order.selection.checkoutExtras):bookingBody(product,bookingId,Number(order.supplier_minor),guests);
  if(product==="FLIGHT"){
   stage='FLIGHT_FARE_VALIDATION';
   await validateFlightFare(order.quote_id,payload,Number(order.supplier_minor),"PREBOOK");
  }
  // Persist the booking reference and attempt marker BEFORE calling the supplier.
  // On process crash, recovery queries this reference; it never resubmits Book.
  stage='ATTEMPT_MARKER';
  await transaction(async tx=>{
   const marked=await tx.query("UPDATE booking_jobs SET attempted=true,state='POLLING' WHERE order_id=$1 AND lease_token=$2 AND attempted=false RETURNING order_id",[order.id,lease]);if(!marked.rowCount)throw Error("Lease no longer owned");
   const active=await tx.query("UPDATE orders SET status='BOOKING_PENDING',supplier_booking_id=$1,updated_at=now() WHERE id=$2 AND status IN ('PAID','BOOKING_PENDING') RETURNING id",[bookingId,order.id]);
   if(!active.rowCount)throw Error("Order no longer eligible");
  });
  order.supplier_booking_id=bookingId;
  job.attempted=true;
  try{await tripjack(product,paths[product].book,payload,true);}catch(error){
   if(error instanceof TripjackRequestError){
    const {upstream}=error;
    console.warn('[booking:submit-error]',{reference:order.reference,...upstream});
    const rejectionCode=product==='FLIGHT'?'800':'810';
    if(upstream.httpStatus===400&&upstream.supplierErrorCodes.includes(rejectionCode))rejectedSubmission=upstream;
   }
   // Always try to read the existing supplier order. Never submit Book again.
  }
 }
 stage='SUPPLIER_DETAILS';
 const details=await tripjack(product,paths[product].details,{bookingId:order.supplier_booking_id, ...(product==="FLIGHT"?{requirePaxPricing:true}:{})},true);
 const status=details.order?.status;
 const supplierSuccess=product==="FLIGHT"?status==="SUCCESS":["SUCCESS","CONFIRMED"].includes(status);
 const reviewRequired=Boolean(supplierSuccess&&product==="FLIGHT"&&!checkoutExtrasFulfilled(details,guestSchema.parse(unseal(order.guests_encrypted,order.id)),order.selection.checkoutExtras));
 const success=supplierSuccess&&!reviewRequired;
 const failed=["FAILED","ABORTED","UNCONFIRMED","CANCELLED"].includes(status);
 await transaction(async tx=>{
  const current=await tx.query("SELECT o.id,o.status FROM orders o JOIN booking_jobs j ON j.order_id=o.id WHERE o.id=$1 AND j.lease_token=$2 FOR UPDATE OF o,j",[order.id,lease]);if(!current.rowCount)throw Error("Lease no longer owned");
  if(!activeBooking(current.rows[0].status)){
   await finishInactiveJob(tx,order.id,lease,current.rows[0].status);
   return;
  }
  const newState=success?(product==="FLIGHT"?"TICKETED":"CONFIRMED"):failed?"BOOKING_FAILED":reviewRequired||job.checks>=35?"MANUAL_REVIEW":"BOOKING_PENDING";
  await tx.query("UPDATE orders SET status=$1,supplier_status=$2,revision=revision+1,updated_at=now() WHERE id=$3",[newState,String(status??"UNKNOWN"),order.id]);
  await tx.query("INSERT INTO supplier_booking_payloads(order_id,encrypted_payload) VALUES($1,$2) ON CONFLICT(order_id) DO UPDATE SET encrypted_payload=excluded.encrypted_payload,updated_at=now()",[order.id,seal(details,order.id)]);
  await tx.query("UPDATE booking_jobs SET state=$1,checks=checks+1,next_attempt=now()+interval '5 seconds',lease_until=NULL,lease_token=NULL WHERE order_id=$2 AND lease_token=$3",[success||failed||reviewRequired||job.checks>=35?"DONE":"POLLING",order.id,lease]);
  if(success&&product==="FLIGHT"&&insuranceMinor(order.selection)>0)await tx.query("INSERT INTO insurance_policies(order_id,price_minor,supplier_minor) VALUES($1,$2,$3) ON CONFLICT(order_id) DO NOTHING",[order.id,insuranceMinor(order.selection),insuranceSupplierMinor(order.selection)]);
  if(success||failed||reviewRequired||job.checks>=35)await tx.query("INSERT INTO outbox_events(id,aggregate_id,event_type,payload) VALUES($1,$2,$3,$4)",[randomUUID(),order.id,success?"booking.confirmed":failed?"booking.failed":"booking.review_required",{bookingId:order.id,supplierBookingId:order.supplier_booking_id,status:newState}]);
 });
 }catch(error){
  // These observed submission rejections followed by a missing order need
  // immediate reconciliation. The captured payment still needs operator review.
  const missingAfterRejection=stage==='SUPPLIER_DETAILS'&&error instanceof TripjackRequestError
   &&error.upstream.httpStatus===400&&error.upstream.supplierErrorCodes.includes('2501')?rejectedSubmission:undefined;
  const failure=missingAfterRejection
   ?{stage:'BOOKING_SUBMIT',code:'TRIPJACK_BOOK_REJECTED',supplierErrorCodes:missingAfterRejection.supplierErrorCodes}
   :{stage,code:error instanceof HotelPrebookReviewError?error.code:'OPERATION_FAILED'};
  console.warn('[booking:job-failed]',{reference:order?.reference??null,attempted:Boolean(job.attempted),...failure});
  if(job.attempted&&job.checks<35&&!missingAfterRejection){await database().query("UPDATE booking_jobs SET checks=checks+1,next_attempt=now()+interval '5 seconds',lease_until=NULL,lease_token=NULL WHERE order_id=$1 AND lease_token=$2",[job.order_id,lease]);}
  else {await transaction(async tx=>{
   const current=await tx.query("SELECT o.id,o.status FROM orders o JOIN booking_jobs j ON j.order_id=o.id WHERE o.id=$1 AND j.lease_token=$2 FOR UPDATE OF o,j",[job.order_id,lease]);
   if(!current.rowCount)return;
   if(!activeBooking(current.rows[0].status)){
    await finishInactiveJob(tx,job.order_id,lease,current.rows[0].status);
    return;
   }
   const reviewRequired=job.attempted||error instanceof FareValidationBlockedError;
   const status=reviewRequired?"MANUAL_REVIEW":"BOOKING_FAILED";
   await tx.query("UPDATE orders SET status=$2,revision=revision+1,updated_at=now() WHERE id=$1",[job.order_id,status]);
   await tx.query("UPDATE booking_jobs SET state='REVIEW',lease_token=NULL,lease_until=NULL WHERE order_id=$1 AND lease_token=$2",[job.order_id,lease]);
   await tx.query("INSERT INTO outbox_events(id,aggregate_id,event_type,payload) VALUES($1,$2,$3,$4)",[randomUUID(),job.order_id,reviewRequired?"booking.review_required":"booking.failed",{bookingId:job.order_id,status,failure}]);
  });}
 }
 return true;
}
