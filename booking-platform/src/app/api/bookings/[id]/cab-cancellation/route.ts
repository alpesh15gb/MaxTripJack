import { z } from "zod";
import { principal } from "@/lib/access";
import { cabCancellationQuote, cancelCab } from "@/lib/cab-booking";
import { body, sameOrigin, json, failure } from "@/lib/http";

/** Refund TripJack would give if the cab were cancelled now. Signed-in owners only. */
export async function GET(request: Request, context: {params: Promise<{id: string}>}) {
  try {
    const actor = await principal(request);
    const id = z.string().uuid().parse((await context.params).id);
    return json(await cabCancellationQuote(id, {userId: actor.userId, companyId: actor.companyId}));
  } catch (error) { return failure(error); }
}

/** Cancel the cab for the refund the customer saw. */
export async function POST(request: Request, context: {params: Promise<{id: string}>}) {
  try {
    sameOrigin(request);
    const actor = await principal(request);
    const id = z.string().uuid().parse((await context.params).id);
    const data = await body(request, z.object({acceptedRefundMinor: z.number().int().nonnegative()}).strict());
    return json(await cancelCab(id, data.acceptedRefundMinor, {userId: actor.userId, companyId: actor.companyId}));
  } catch (error) { return failure(error); }
}
