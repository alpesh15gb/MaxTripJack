# Cabs & airport transfers (TripJack Cabs)

Standalone cab booking at `/cabs`: airport transfers, outstation and local trips, one way or round trip,
for 1–10 passengers. It is **off** until `TRIPJACK_CABS_API_KEY` and `TRIPJACK_CABS_PAY_USER_ID` are set;
until then `/cabs` asks visitors to contact the desk. Run migration `038-cab-booking` before enabling.

## Flow

1. **Search** – places come from TripJack's place search (`/cabs/v1/google-places`). Coordinates for the
   chosen places are looked up server-side (`/cabs/v1/get-lat-long`), never taken from the browser.
   Quotes (`/cabs/v2/quotes`) are stored with the search for 20 minutes and priced with the active
   `CAB` pricing rule (none = TripJack's fare). Pickups need two hours' notice (India time).
2. **Checkout** – `/api/cabs/checkout` re-prices the chosen option from the stored quote, creates a `CAB`
   order and a Razorpay order. A repeated click reopens the same payment. Guests can book; payment is
   verified by the existing `/api/payments/verify` and webhook.
3. **Booking** – once paid, the booking worker hands the order to the cab job (`cab_bookings`):
   - records the attempt, then books once (`/cabs/v2/booking`); a lost reply goes to **REVIEW**, never rebooked;
   - refuses to pay if TripJack's price is above the fare charged (**FAILED**);
   - records the attempt, then pays once from the wallet (`/cabs/v1/payment/create`); a refused payment is **FAILED**,
     a lost reply is checked by reading the booking, never paid twice;
   - reads `/cabs/v1/booking/details` until payment succeeds → order **CONFIRMED**, tracking link saved.
   Failures and reviews raise `booking.failed` / `booking.review_required` outbox events; refunds are issued by staff.
4. **My Trips** – shows the cab, supplier reference, ride status and **Track your cab** link, and a cab PDF record.
5. **Cancellation** – signed-in owners check TripJack's refund (`GET /cabs/v1/amendment`) and confirm; the server
   re-checks the amount and cancels (`POST /cabs/v1/amendment`). The customer refund is the same share of what
   they paid as TripJack refunds. The order becomes **CANCELLED** with `refund_due_minor`; staff issue the refund
   from Operations (`booking.cancelled` event). Uncertain outcomes stay **CANCELLING** for the desk.

## Assumptions to confirm during UAT certification

- `pricingInfo`: `grossAmount` = quote `totalFare`, `netAmount` = `totalFare − totalTax`, `tjTaxAmount` = `totalTax`
  (matches the embedded sample; the standalone sample's figures don't reconcile).
- Payment amount = booking response `totalPrice`.
- Not built: embedded cabs with a flight booking (`/cabs/v2/embedded/booking`), add-ons, rentals.

Certification needs the UAT scenarios in TripJack's document (one way and round trip for airport, outstation
and local) with real passenger names and unmodified JSON request/response logs per call.
