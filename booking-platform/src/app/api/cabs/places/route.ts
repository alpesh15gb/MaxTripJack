import { z } from "zod";
import { shoppingAccess } from "@/lib/guest-shopping";
import { cabPlaceSuggestions } from "@/lib/cab-booking";
import { json, failure } from "@/lib/http";

/** Pickup and drop-off suggestions (TripJack's place search). */
export async function GET(request: Request) {
  try {
    const {actor} = await shoppingAccess(request, "catalogue");
    const query = z.string().trim().min(2).max(80).parse(new URL(request.url).searchParams.get("q"));
    return json({places: await cabPlaceSuggestions(query, actor)});
  } catch (error) { return failure(error); }
}
