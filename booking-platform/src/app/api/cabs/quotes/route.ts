import { shoppingAccess, shoppingResponse } from "@/lib/guest-shopping";
import { searchCabQuotes } from "@/lib/cab-booking";
import { cabSearchSchema } from "@/lib/cab-contract";
import { body, sameOrigin, json, failure } from "@/lib/http";

/** Cab options for a pickup, drop-off and time, priced for this customer. */
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const access = await shoppingAccess(request, "search");
    const search = await body(request, cabSearchSchema);
    return shoppingResponse(json(await searchCabQuotes(search, access.actor)), access);
  } catch (error) { return failure(error); }
}
