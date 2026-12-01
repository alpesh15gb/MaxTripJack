import { z } from "zod";
import { checkoutAccess } from "@/lib/guest-shopping";
import { owned } from "@/lib/supplier-flow";
import { database } from "@/lib/db";
import { HttpError, failure } from "@/lib/http";
import { tripsafeConfig, tripsafeDetail } from "@/lib/providers/tripsafe";

// TripSafe certificate links are pre-signed for 15 minutes, so each download fetches a fresh one.
const certificateHost = (host: string) => host === "static.tripjack.com" || /^static\.tripjack\.com\.s3\.[a-z0-9-]+\.amazonaws\.com$/.test(host);

export async function GET(request: Request, context: {params: Promise<{id: string}>}) {
  try {
    const access = await checkoutAccess(request), actor = access.actor;
    const id = z.string().uuid().parse((await context.params).id);
    const policyId = z.string().regex(/^[A-Za-z0-9-]{4,40}$/).parse(new URL(request.url).searchParams.get("policy"));
    await owned("orders", id, actor);
    const row = (await database().query("SELECT status,supplier_booking_id FROM insurance_policies WHERE order_id=$1", [id])).rows[0];
    if (!row || row.status !== "ISSUED" || !row.supplier_booking_id) throw new HttpError(404, "The insurance certificate is not available yet.");
    const detail = await tripsafeDetail(tripsafeConfig(), row.supplier_booking_id);
    const url = (detail.productInfo?.insuranceTravellerInfos ?? []).find(traveller => traveller.policyId === policyId)?.coiUrl;
    if (!url) throw new HttpError(404, "The insurance certificate is not available yet.");
    const target = new URL(url);
    if (target.protocol !== "https:" || !certificateHost(target.hostname)) throw new HttpError(502, "The insurance certificate link could not be verified.");
    return new Response(null, {status: 302, headers: {Location: target.toString(), "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer"}});
  } catch (error) { return failure(error); }
}
