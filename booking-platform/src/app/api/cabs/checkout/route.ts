import { z } from "zod";
import { checkoutAccess, shoppingResponse } from "@/lib/guest-shopping";
import { startCabCheckout } from "@/lib/cab-booking";
import { cabPassengerSchema } from "@/lib/cab-contract";
import { body, sameOrigin, json, failure, HttpError } from "@/lib/http";

const input = z.object({searchId: z.string().uuid(), optionId: z.string().min(3).max(260), passenger: cabPassengerSchema, acceptedTotalMinor: z.number().int().positive()}).strict();

/** Start (or reopen) the Razorpay payment for a cab. Booking happens after payment is verified. */
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const access = await checkoutAccess(request);
    const data = await body(request, input);
    return shoppingResponse(json(await startCabCheckout(data, access.actor)), access);
  } catch (error) {
    return failure(error instanceof HttpError && error.status === 404 ? new HttpError(409, "This search is no longer available in this browser. Search again to continue.") : error);
  }
}
