import {validateQuotePromo,PromoReviewRequired} from "@/lib/quote-promo";
import { assertInsuredTravellers } from "@/lib/checkout-insurance";
import { walletDueMinor } from "@/lib/checkout-insurance-contract";
import { serviceDisclosure } from "@/lib/service-conditions";
import { checkoutPaymentProvider, assertNewPaymentProviderReady } from "@/lib/payment-provider";
import {billingSchema,billingForProduct} from '@/lib/billing';
import {payGlocalTravelForQuote} from "@/lib/payglocal-travel-runtime";
import {createPayGlocalCheckout,payGlocalPayload} from '@/lib/payglocal-runtime';
import {payGlocalConfig} from '@/lib/providers/payglocal-config';
import { isDeepStrictEqual } from "node:util";
import { validateInitialExtras } from "@/lib/checkout-extras";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { checkoutAccess, shoppingResponse } from "@/lib/guest-shopping";
import { guestContactHash, isGuestActor } from "@/lib/guest-checkout";
import { body,sameOrigin,json as jsonResponse,failure,HttpError } from "@/lib/http";
import { transaction,database } from "@/lib/db";
import { owned,assertFresh } from "@/lib/supplier-flow";
import { guestSchema } from "@/lib/providers/contracts";
import { razorpay,razorpayKey } from "@/lib/providers/razorpay";
import { seal,unseal } from "@/lib/vault";
import { validateParty, validateGuestReview } from "@/lib/guest-validation";
import { tripjack } from "@/lib/providers/tripjack";
import { tripjackWalletCovers } from "@/lib/providers/tripjack-wallet";
import { markGatewayIntentUnknown, persistGatewayOrder } from "@/lib/payment-intent";
import { PAYMENT_RESUME_COLUMNS, PAYMENT_RESUME_TABLES, paymentResumeStatus, type PaymentResumeRecord } from "@/lib/payment-resume";
import { FareValidationBlockedError } from "@/lib/fare-validation";
import { compareCheckoutTrips, MAX_INTERRUPTED_CHECKOUTS, type CheckoutTripRecord } from "@/lib/checkout-trip-comparison";
export async function POST(request:Request){try{
 sameOrigin(request);const access=await checkoutAccess(request),actor=access.actor;const json=(data:unknown,status?:number)=>shoppingResponse(jsonResponse(data,status),access);const input=await body(request,z.object({quoteId:z.string().uuid(),interruptedQuoteIds:z.array(z.string().uuid()).max(MAX_INTERRUPTED_CHECKOUTS).optional(),guests:guestSchema.optional(),billingData:billingSchema.optional(),returnChannel:z.enum(["WEB","APP"]).optional(),acceptedTotalMinor:z.number().int().nonnegative()}).strict());
 const quote=await owned("supplier_quotes",input.quoteId,actor);assertFresh(quote.expires_at);
 if(Number(quote.total_minor)!==input.acceptedTotalMinor)throw new HttpError(409,"Price changed. Accept the latest review.");
 const search=await owned("supplier_searches",quote.search_id,actor);
 if(input.interruptedQuoteIds?.length){
  const interruptedIds=[...new Set(input.interruptedQuoteIds.map(id=>id.toLowerCase()))];
  const conflict=()=>json({code:"CHECKOUT_TRIP_CONFLICT",error:"A previous checkout may cover this trip. No new payment was started. Verify your earlier checkouts in My trips before paying for this journey again."},409);
  const unverified=()=>json({code:"CHECKOUT_TRIP_UNVERIFIED",error:"We could not verify that this trip is separate from your earlier checkouts. No new payment was started. Check those payments in My trips or contact support before trying again."},409);
  if(interruptedIds.includes(String(quote.id).toLowerCase()))return conflict();
  // Both owners are checked: a quote reference must never reveal another
  // account's search, or be accepted merely because the quote row is owned.
  const interrupted=await database().query<CheckoutTripRecord&{id:string}>(
   `SELECT q.id,q.product,q.selection,q.service_kind,s.product AS search_product,
    s.criteria,s.service_kind AS search_service_kind,s.parent_order_id
    FROM supplier_quotes q JOIN supplier_searches s ON s.id=q.search_id
    WHERE q.id=ANY($1::uuid[]) AND q.user_id=$2 AND q.company_id IS NOT DISTINCT FROM $3::uuid
      AND s.user_id=$2 AND s.company_id IS NOT DISTINCT FROM $3::uuid`,
   [interruptedIds,actor.userId,actor.companyId]);
  if(interrupted.rows.length!==interruptedIds.length)return unverified();
  const current:CheckoutTripRecord={product:quote.product,search_product:search.product,criteria:search.criteria,selection:quote.selection,service_kind:quote.service_kind,search_service_kind:search.service_kind,parent_order_id:search.parent_order_id};
  for(const previous of interrupted.rows){const comparison=compareCheckoutTrips(current,previous);if(comparison==='conflict')return conflict();if(comparison==='unverified')return unverified();}
 }
 let guests=input.guests;
 // Guests book new trips only; amendments act on an owned booking after sign-in.
 if(isGuestActor(actor)&&quote.service_kind)throw new HttpError(401,"Sign in with your booking email to change this booking.");
 if(quote.service_kind){const parent=await owned("orders",search.parent_order_id,actor);if(parent.status!=="TICKETED")throw new HttpError(409,"Original booking is no longer active.");const original=guestSchema.parse(unseal(parent.guests_encrypted,parent.id));guests=quote.service_kind==="REISSUE"?{...original,travellers:quote.service_payload.travellerIndexes.map((i:number)=>original.travellers[i])}:original;}
 if(!guests)throw new HttpError(400,"Traveller details are required.");
 if(input.billingData)guests={...guests,billingData:input.billingData};
 if(quote.service_kind!=="ANCILLARY")validateParty(search.criteria,guests);
 const ownership=[quote.id,actor.userId,actor.companyId];
 const ownedOrder="o.quote_id=$1 AND o.user_id=$2 AND o.company_id IS NOT DISTINCT FROM $3::uuid";
 const findFreeOrder=`SELECT o.id FROM orders o WHERE ${ownedOrder} AND o.total_minor=0`;
 if(Number(quote.total_minor)===0){const freeExisting=await database().query(findFreeOrder,ownership);if(freeExisting.rowCount)return json({bookingId:freeExisting.rows[0].id,free:true,amount:0,currency:"INR"});}
 const existingIntent=await database().query(`SELECT o.id,o.guests_encrypted,g.provider FROM orders o JOIN gateway_intents g ON g.order_id=o.id WHERE ${ownedOrder}`,ownership);
 if(quote.service_kind&&serviceDisclosure(quote.review).blocked)return json({code:"SERVICE_TERMS_UNAVAILABLE",...(existingIntent.rowCount?{bookingId:existingIntent.rows[0].id}:{}),error:"Some supplier terms could not be safely displayed. Confirmation is unavailable. Check the linked booking in My trips or contact support; do not pay again."},409);
 validateGuestReview(guests,quote.review);
 const provider=Number(quote.total_minor)===0?"RAZORPAY":checkoutPaymentProvider(existingIntent.rows[0]?.provider);
 // Existing provider wins over configuration. Free services never contact a gateway.
 if(Number(quote.total_minor)>0){
  try{assertNewPaymentProviderReady(provider);}
  catch(error){
   // Only a proven NEW checkout may clear the browser's uncertainty marker.
   // Existing or unknown intents always retain reconciliation semantics.
   if(!existingIntent.rowCount && error instanceof HttpError && error.status===503)
    return json({code:"PAYMENT_PROVIDER_UNAVAILABLE",error:"Online payment is not available yet. No payment was started. You can keep comparing journeys."},503);
   throw error;
  }
 }
 const key=Number(quote.total_minor)>0&&provider==='RAZORPAY'?razorpayKey():null;
 if(Number(quote.total_minor)>0&&provider==='PAYGLOCAL'){
  const config=payGlocalConfig();
  payGlocalPayload({merchantTxnId:'00000000000000000000000000000000',merchantId:config.merchantId,gid:null,amountMinor:Number(quote.total_minor),currency:'INR'},quote.product, billingForProduct(quote.product).parse(guests.billingData),await payGlocalTravelForQuote(quote,search,guests,new Date()),input.returnChannel);
 }
 if(quote.product==="FLIGHT"&&!quote.service_kind&&((quote.fare_validation_state&&quote.fare_validation_state!=="SUCCEEDED")||quote.booking_validation_state)){if(existingIntent.rowCount)throw new HttpError(409,"Existing checkout requires reconciliation. Check My trips and do not pay again.");throw new FareValidationBlockedError();}
 if(existingIntent.rowCount&&!isDeepStrictEqual(unseal(existingIntent.rows[0].guests_encrypted,existingIntent.rows[0].id),guests))throw new HttpError(409,"Checkout already contains different traveller or contact details. Review the original order in My trips before paying.");
 if(quote.selection.checkoutExtras&&!existingIntent.rowCount)await validateInitialExtras(quote,guests);
 assertInsuredTravellers(quote.selection,guests);
 if(!existingIntent.rowCount){const account=await tripjack(quote.product,"/ums/v1/user-detail",undefined,false,"GET");if(!tripjackWalletCovers(account,walletDueMinor(quote.supplier_minor,quote.selection)))throw new HttpError(503,"Booking is temporarily unavailable. Please contact Max Travel before making payment.");assertFresh(quote.expires_at);}
 const intent=await transaction(async tx=>{
  const currentQuote=await tx.query("SELECT * FROM supplier_quotes WHERE id=$1 AND user_id=$2 AND company_id IS NOT DISTINCT FROM $3::uuid FOR UPDATE",ownership);
  const lockedQuote=currentQuote.rows[0];
  if(!lockedQuote)throw new HttpError(404,"Record not found.");
  assertFresh(lockedQuote.expires_at);
  if(Number(lockedQuote.total_minor)!==Number(quote.total_minor)||!isDeepStrictEqual(lockedQuote.selection,quote.selection))throw new HttpError(409,"Extras changed. Accept the updated total before paying.");
  if(Number(quote.total_minor)===0){const freeExisting=await tx.query(findFreeOrder,ownership);if(freeExisting.rowCount)return {id:freeExisting.rows[0].id,created:false,free:true,gateway_order_id:null};}
  const existing=await tx.query<PaymentResumeRecord & {provider:string|null;guests_encrypted:string}>(
   `SELECT ${PAYMENT_RESUME_COLUMNS},o.guests_encrypted ${PAYMENT_RESUME_TABLES} WHERE ${ownedOrder}`,ownership);
  const prior=existing.rows[0];
  if(prior){
   if(lockedQuote.service_kind&&serviceDisclosure(lockedQuote.review).blocked)throw new HttpError(409,"Supplier terms are unavailable. Check this booking in My trips; do not pay again.");
   if(prior.provider!==provider)throw new HttpError(409,"Existing payment provider cannot be changed.");
   if(!isDeepStrictEqual(unseal(prior.guests_encrypted,prior.id),guests))throw new HttpError(409,"Checkout already contains different traveller or contact details. Open My trips to review the original order; do not pay it for edited travellers.");
   if(provider==="RAZORPAY"&&!paymentResumeStatus(prior).canResume)throw new HttpError(409,"This checkout cannot be reopened safely. Check My trips for the original payment.");
   return {...prior,created:false};
  }
  if(currentQuote.rows[0].service_kind&&serviceDisclosure(currentQuote.rows[0].review).blocked)throw new HttpError(409,"Some supplier terms could not be safely displayed. Confirmation is unavailable; contact support to review the complete terms.");
  if(search.parent_order_id){const locked=await tx.query("SELECT status,service_kind FROM orders WHERE id=$1 FOR UPDATE",[search.parent_order_id]);if(locked.rows[0]?.status!=="TICKETED")throw new HttpError(409,"Original booking is no longer active.");const pending=await tx.query("SELECT id FROM orders WHERE parent_order_id=$1 AND status IN ('PAYMENT_PENDING','PAID','BOOKING_PENDING','MANUAL_REVIEW') UNION ALL SELECT id FROM cancellation_requests WHERE order_id=$1 AND status NOT IN ('CONFIRMED','REJECTED')",[search.parent_order_id]);if(pending.rowCount)throw new HttpError(409,"Another operation is pending. Complete it first.");if(quote.service_kind==="REISSUE"){const changed=await tx.query("SELECT id FROM orders WHERE parent_order_id=$1 AND service_kind='REISSUE' AND status='TICKETED'",[search.parent_order_id]);if(changed.rowCount||locked.rows[0].service_kind==="REISSUE")throw new HttpError(409,"This booking has already been reissued.");}}
  const promoSnapshot=await validateQuotePromo(tx,currentQuote.rows[0]);
  // Use the database clock after lock waits. Status uses the same expiry boundary
  // while holding the quote lock before declaring an absent order terminal.
  const freshness=await tx.query<{fresh:boolean}>("SELECT expires_at>clock_timestamp() AS fresh FROM supplier_quotes WHERE id=$1",[quote.id]);
  if(!freshness.rows[0]?.fresh)throw new HttpError(409,"This quote or search expired. Search and review again.");
  const id=randomUUID();await tx.query("INSERT INTO orders(id,reference,user_id,company_id,product,status,total_minor,supplier_minor,quote_id,guests_encrypted,policy_snapshot,itinerary_summary,parent_order_id,service_kind) VALUES($1,$2,$3,$4,$5,'PAYMENT_PENDING',$6,$7,$8,$9,$10,$11,$12,$13)",[id,`MT-${id.slice(0,8).toUpperCase()}`,actor.userId,actor.companyId,quote.product,quote.total_minor,quote.supplier_minor,quote.id,seal(guests,id),quote.product==="HOTEL"?quote.review.option?.cancellation??{}:{conditions:quote.review.conditions??{},fareRules:quote.review.fareRules??{}},{...search.criteria,...(quote.selection.checkoutExtras?{checkoutExtras:quote.selection.checkoutExtras.summary}:{})},search.parent_order_id??null,quote.service_kind??null]);
  if(promoSnapshot)await tx.query("UPDATE orders SET promo_snapshot=$2 WHERE id=$1",[id,promoSnapshot]);
  if(isGuestActor(actor))await tx.query("UPDATE orders SET guest_contact_hash=$2 WHERE id=$1",[id,guestContactHash(guests.email)]);
  if(Number(quote.total_minor)===0){if(!quote.service_kind)throw new HttpError(400,"Zero-price checkout is restricted to flight services.");await tx.query("UPDATE orders SET status='PAID' WHERE id=$1",[id]);await tx.query("INSERT INTO booking_jobs(order_id) VALUES($1)",[id]);return {id,created:true,free:true,gateway_order_id:null};}
  await tx.query("INSERT INTO gateway_intents(order_id,provider) VALUES($1,$2)",[id,provider]);return {id,created:true,gateway_order_id:null};
 });
 if("free" in intent&&intent.free)return json({bookingId:intent.id,free:true,amount:0,currency:"INR"});
 if(provider==="PAYGLOCAL")return json(await createPayGlocalCheckout(intent.id,quote.product,billingForProduct(quote.product).parse(guests.billingData),input.returnChannel));
 if(!intent.created){if(!intent.gateway_order_id)throw new HttpError(409,"Payment order creation is pending reconciliation. Do not create another payment.");return json({bookingId:intent.id,orderId:intent.gateway_order_id,keyId:key!.id,amount:Number(quote.total_minor),currency:"INR"});}
 try{const gateway=await razorpay("/orders",{amount:Number(quote.total_minor),currency:"INR",receipt:intent.id,partial_payment:false});
  if(!gateway.id||gateway.amount!==Number(quote.total_minor)||gateway.currency!=="INR")throw new Error("Gateway contract mismatch");
  await transaction(tx=>persistGatewayOrder(tx,intent.id,gateway,"CREATE"));
  return json({bookingId:intent.id,orderId:gateway.id,keyId:key!.id,amount:gateway.amount,currency:"INR"});
 }catch(e){await transaction(tx=>markGatewayIntentUnknown(tx,intent.id));throw e;}
}catch(e){if(e instanceof PromoReviewRequired)return jsonResponse({code:"PROMO_REVIEW_REQUIRED",error:e.message},409);return failure(e);}}
