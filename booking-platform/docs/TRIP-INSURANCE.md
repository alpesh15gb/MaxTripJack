# TripSafe travel insurance at flight checkout

TripJack's TripSafe v2 API (embedded plan, "Classic Super") is offered on the flight review page.

## Customer flow

1. On a flight quote, the **Travel insurance** card offers cover for every traveller from the first departure to the last arrival.
   - The countries come from the reviewed itinerary.
   - It is hidden for destinations TripSafe does not cover (Myanmar, Iran, North Korea), domestic trips over 30 days, international trips over 90 days, and more than 10 travellers.
2. Ticking it makes each traveller's date of birth required. Once all are entered, the server prices the plan with TripSafe and adds it to the total.
   - The browser never sends a price.
   - Changing a date of birth re-prices it. Unticking removes it.
   - Like extras, a change clears any promo code. Promo discounts are calculated without the insurance amount.
3. Payment is one Razorpay payment for the flight and the policy. Payment checks that:
   - the dates of birth still match those the policy was priced for;
   - the TripJack wallet covers both.
4. When the flight is **ticketed**, the booking worker issues the policy:
   - It searches again (TripSafe search IDs expire). It stops if the plan is gone or the price went up.
   - It records the attempt, then books once with wallet payment.
   - It reads the booking until policies are issued.
5. My Trips shows the policy numbers. **Certificate (PDF)** fetches a fresh TripSafe certificate link each time, because the links expire after 15 minutes.

## When a policy is not issued

| Status | Meaning | Staff action |
| --- | --- | --- |
| `FAILED` | Nothing was booked (plan gone, price increased, TripSafe rejected the booking, or the flight was no longer ticketed). | Refund the insurance amount in Operations → Refunds. The customer is told it will be refunded. |
| `REVIEW` | The booking response was lost or the status never settled. It is never retried automatically, to avoid a second policy. | Check the TripSafe booking in the TripJack portal, then refund or contact the customer. |

Both send an outbox event (`insurance.failed` / `insurance.review_required`). An issued policy sends `insurance.issued`.

Flight cancellation offers cover the flight amount only; the policy is separate. Cancelling a TripSafe policy (raise and confirm, up to 24 hours before cover starts) is not built yet. Do it in the TripJack portal for now.

## Configuration

Migration `037-trip-insurance`. Settings (in `.env.production`; the feature is off until the key is set):

```dotenv
TRIPSAFE_API_KEY=...            # from TripJack, with TripSafe enabled and the server IPv4 whitelisted
TRIPSAFE_BASE_URL=https://apitest.tripjack.com   # https://tripjack.com after certification
TRIPSAFE_PAY_USER_ID=...        # TripJack user id whose wallet pays for policies
```

## Certification

TripJack requires UAT logs before granting production access:
- JSON request and response logs for each test case, unmodified and in separate files;
- real traveller names;
- the case list in the TripSafe v2 documentation.

This build covers the **embedded** journey. Cover matches the itinerary: a one-way trip is covered from departure to arrival, and a return or multi-city trip to the last arrival. TripSafe allows one-way cover of up to 180 days; a choice of longer cover for one-way trips is not built. Standalone, student and annual multi-trip plans are not offered.
