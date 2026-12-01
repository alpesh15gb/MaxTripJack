import { z } from "zod";
import { checkoutAccess, shoppingResponse } from "@/lib/guest-shopping";
import { body, sameOrigin, json, failure } from "@/lib/http";
import { checkoutInsuranceOffer, saveCheckoutInsurance } from "@/lib/checkout-insurance";

/** Whether TripSafe can be offered for this quote, the cover dates, and any current selection. */
export async function GET(request: Request) {
  try {
    const access = await checkoutAccess(request), actor = access.actor;
    const quoteId = z.string().uuid().parse(new URL(request.url).searchParams.get("quoteId"));
    return shoppingResponse(json(await checkoutInsuranceOffer(quoteId, actor)), access);
  } catch (error) { return failure(error); }
}

/** Add TripSafe to a flight quote (dates of birth) or remove it (null). The server prices it. */
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const access = await checkoutAccess(request), actor = access.actor;
    const input = await body(request, z.object({quoteId: z.string().uuid(), dobs: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).min(1).max(10).nullable()}).strict());
    return shoppingResponse(json(await saveCheckoutInsurance(input.quoteId, input.dobs, actor)), access);
  } catch (error) { return failure(error); }
}
