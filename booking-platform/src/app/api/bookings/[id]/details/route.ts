import {supplierConfirmation} from '@/lib/supplier-confirmation';
import type {BookingStatusDetails} from '@/lib/booking-status';
import { z } from "zod";
import { checkoutAccess, shoppingResponse } from "@/lib/guest-shopping";
import { claimGuestBookings } from "@/lib/guest-checkout";
import { owned } from "@/lib/supplier-flow";
import { database } from "@/lib/db";
import { unseal } from "@/lib/vault";
import { json, failure } from "@/lib/http";
import {isBookingConfirmed,supplierTicketReferences} from "@/lib/booking-status";
import {bookingReceiptPrice} from "@/lib/booking-price-breakdown";
import {readStoredHotelProperties} from "@/lib/hotel-content";
import {hotelObject, hotelPropertyDetails, hotelRateContent, hotelRoomInfo, hotelText} from "@/lib/hotel-presentation";
import {mergeHotelPropertyDetails} from "@/lib/hotel-property-merge";
import {insuranceView} from "@/lib/checkout-insurance";
import {cabView} from "@/lib/cab-booking";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    // A guest sees its own booking for the session; a verified account first claims
    // guest bookings made with the same email.
    const access = await checkoutAccess(request), actor = access.actor;
    await claimGuestBookings(actor, access.user);
    const id = z.string().uuid().parse((await context.params).id);
    // Establish ownership before reading payment, traveller or supplier data.
    const order = await owned("orders", id, actor);
    const [payload, payments, refunds, quotes] = await Promise.all([
      database().query("SELECT encrypted_payload FROM supplier_booking_payloads WHERE order_id=$1", [id]),
      database().query("SELECT status FROM payments WHERE order_id=$1 AND amount_minor=$2 AND currency=$3 ORDER BY (status='CAPTURED') DESC,created_at DESC LIMIT 1", [id, order.total_minor, order.currency]),
      database().query('SELECT r.id,r.amount_minor::text AS "amountMinor",r.status FROM refunds r JOIN payments p ON p.id=r.payment_id WHERE p.order_id=$1 ORDER BY r.created_at', [id]),
      database().query("SELECT review, service_payload, selection->>'hid' AS hid FROM supplier_quotes WHERE id=$1", [order.quote_id]).catch(() => ({rows: []})),
    ]);
    const source = payload.rows[0] ? unseal(payload.rows[0].encrypted_payload, id) : {};
    const {passengers:confirmedPassengers} = supplierConfirmation(source);
    const passengers: BookingStatusDetails["passengers"] = confirmedPassengers.map(({name,pnrs,tickets}) => ({name,pnrs,tickets:supplierTicketReferences(tickets)}));
    // Hotel guests do not have airline PNR/ticket fields. Project only their
    // names and saved room assignment, after the same order ownership check.
    if ((order.product === "HOTEL" || order.product === "CAB") && passengers.length === 0) {
      // Guest enrichment is optional for legacy records; it must not hide the
      // authoritative payment/booking state if an old payload cannot be opened.
      const saved = (() => { try { return order.guests_encrypted ? unseal(order.guests_encrypted, id) : null; } catch { return null; } })();
      const roomCount = Array.isArray(order.itinerary_summary?.rooms) ? order.itinerary_summary.rooms.length : 0;
      for (const guest of Array.isArray(saved?.travellers) ? saved.travellers : []) {
        if (!guest || typeof guest !== "object" || Array.isArray(guest)) continue;
        const name = [guest.fN, guest.lN].filter((part): part is string => typeof part === "string").map(part => part.trim()).filter(Boolean).join(" ");
        passengers.push({ name, pnrs: [], tickets: [], ...(Number.isInteger(guest.roomIndex) && guest.roomIndex >= 0 && guest.roomIndex < roomCount ? { roomIndex: guest.roomIndex } : {}) });
      }
    }
    const quote = quotes.rows[0];
    const service = order.service_kind ? quote?.service_payload : null;
    const priceLines = bookingReceiptPrice(order.product,quote?.review,order.total_minor,order.promo_snapshot,Boolean(order.itinerary_summary?.checkoutExtras?.length));
    let stay;
    if (order.product === 'HOTEL' && isBookingConfirmed(order.product, order.status)) {
      // The confirmed record remains available when optional quote or catalogue metadata is missing.
      const option = hotelObject(hotelObject(quote?.review).option);
      const rate = hotelRateContent(option.inclusions,option.bookingNotes);
      const recordProperty = hotelPropertyDetails(source.itemInfos?.HOTEL?.hInfo);
      const cached = quote?.hid ? await readStoredHotelProperties([quote.hid]).then(properties => properties[quote.hid]).catch(() => undefined) : undefined;
      stay = {
        property: mergeHotelPropertyDetails(recordProperty, cached),
        rooms: hotelRoomInfo(option.roomInfo).map(room => room.name),
        meal: hotelText(option.mealBasis)?.replaceAll('_', ' '),
        inclusions: rate.inclusions,
        bookingNotes: rate.bookingNotes ?? undefined,
      };
    }
    return shoppingResponse(json({
      id, reference: order.reference, product: order.product, status: order.status,
      currency: order.currency, totalMinor: String(order.total_minor),
      ...(priceLines.length && {priceLines}),
      createdAt: order.created_at, itinerary: order.itinerary_summary ?? {},
      paymentStatus: payments.rows[0]?.status ?? null, refunds: refunds.rows,
      supplierBookingId: service?.oldBookingId ?? order.supplier_booking_id,
      serviceKind: order.service_kind,
      extras: service?.summary ?? (order.itinerary_summary?.checkoutExtras ?? []).map((extra: { travellerIndex: number; segment: string; kind: string; label: string }) => {
        const guest = unseal(order.guests_encrypted, id).travellers[extra.travellerIndex];
        return { ...extra, passenger: guest ? guest.fN + " " + guest.lN : "Traveller " + (extra.travellerIndex + 1) };
      }),
      passengers, hotelName: source.itemInfos?.HOTEL?.hInfo?.name ?? null, ...(stay && {stay}),
      insurance: order.product === "FLIGHT" ? await insuranceView(id) : null,
      cab: order.product === "CAB" ? await cabView(id) : null,
    }), access);
  } catch (error) { return failure(error); }
}
