import "server-only";
import { z } from "zod";
import { HttpError } from "../http";

/** TripJack Cabs (v1/v2). Server-owned key and host; never browser input.
 * https://apitest-cabs.tripjack.com (UAT) · https://tripjack.com (production). */
const hosts = new Set(["https://apitest-cabs.tripjack.com", "https://tripjack.com"]);
export type CabsConfig = {key: string; host: string; payUserId: string; agentEmail?: string; agentPhone?: string};
export function cabsConfig(env: Readonly<Record<string, string | undefined>> = process.env): CabsConfig | null {
  const key = env.TRIPJACK_CABS_API_KEY?.trim(), host = (env.TRIPJACK_CABS_BASE_URL?.trim() || "https://apitest-cabs.tripjack.com").replace(/\/+$/, "");
  const payUserId = env.TRIPJACK_CABS_PAY_USER_ID?.trim();
  // The booking is paid from the TripJack wallet of this user, so both are required.
  if (!key || key.length > 512 || /[\s\0]/.test(key) || !hosts.has(host) || !payUserId || !/^\d{1,20}$/.test(payUserId)) return null;
  const agentEmail = env.TRIPJACK_CABS_AGENT_EMAIL?.trim(), agentPhone = env.TRIPJACK_CABS_AGENT_PHONE?.trim();
  return {key, host, payUserId, ...(agentEmail && z.string().email().safeParse(agentEmail).success ? {agentEmail} : {}), ...(agentPhone && /^\+?\d{8,15}$/.test(agentPhone) ? {agentPhone} : {})};
}

export class CabsError extends HttpError {
  constructor(status: number, message: string, public readonly code: string | null, public readonly httpStatus: number | null) { super(status, message); }
}

const text = (max: number) => z.string().max(max);
const coordinate = z.union([z.string().regex(/^-?\d{1,3}(?:\.\d{1,20})?$/), z.number().finite()]).transform(String);
export const cabAddress = z.object({subLocality: text(200).nullish(), city: text(120).nullish(), state: text(120).nullish(), country: text(120).nullish(), postalCode: text(20).nullish()}).passthrough();
export const cabLocation = z.object({displayAddress: text(400), lat: coordinate, long: coordinate, type: text(40).optional(), address: cabAddress.optional()}).passthrough();
export type CabLocation = z.infer<typeof cabLocation>;

export const cabPlaces = z.object({places: z.array(z.object({id: text(400), displayLabel: text(400).optional(), name: text(400).optional(), value: text(400).optional()}).passthrough()).max(40)}).passthrough();
export const cabLatLong = z.object({location: z.object({lat: z.number().finite(), lng: z.number().finite()}), address: cabAddress.optional()}).passthrough();

const fare = z.number().finite().nonnegative();
const policyList = z.array(text(1000)).max(40).nullish();
export const cabPolicies = z.object({
  amendmentPolicy: text(1000).nullish(),
  cancellationPolicy: z.array(z.object({minHours: z.number().finite(), refundPercentage: z.number().finite(), description: text(300).nullish()}).passthrough()).max(20).nullish(),
  inclusions: policyList, exclusions: policyList, baggagePolicy: policyList, termsAndPolicies: policyList, meetAndGreet: policyList,
  waitingTime: text(200).nullish(),
}).passthrough();
export const cabQuote = z.object({
  vendorId: z.union([z.number().int(), z.string().regex(/^\d{1,10}$/).transform(Number)]),
  quotationId: text(120).min(1), quoteChildId: z.union([text(120).min(1), z.number().int().transform(String)]),
  fareBreakup: z.object({totalFare: fare, totalTax: fare.nullish(), onwardFare: fare.nullish(), backwardFare: fare.nullish(), onwardTax: fare.nullish(), backwardTax: fare.nullish()}).passthrough(),
  policies: cabPolicies.nullish(), paxCount: z.number().int().min(0).max(60).nullish(), luggageCount: z.number().int().min(0).max(60).nullish(),
}).passthrough();
export const cabVehicle = z.object({
  vehicleType: text(80), vehicleCategory: text(80).nullish(), label: text(160).nullish(), modelName: text(160).nullish(),
  paxCapacity: z.union([text(10), z.number()]).nullish(), luggageCapacity: z.union([text(10), z.number()]).nullish(),
  vehicleImages: z.array(text(1000)).max(10).nullish(), similarType: text(200).nullish(), quotes: z.array(cabQuote).max(40),
}).passthrough();
export const cabJourney = z.object({journeyType: text(40), tripType: text(40), pickupDateTime: text(40), returnDateTime: text(40).nullish(), distance: z.union([text(40), z.number()]).nullish(), duration: z.number().finite().nullish()}).passthrough();
export const cabQuotes = z.object({
  journeyInfo: cabJourney,
  routeDetails: z.object({isDomestic: z.boolean().nullish(), origin: cabLocation, destination: cabLocation}).passthrough(),
  quotesInfo: z.array(cabVehicle).max(60),
}).passthrough();
export type CabQuotes = z.infer<typeof cabQuotes>;
export const cabBooked = z.object({id: text(80).min(1), status: text(60).nullish(), totalPrice: fare.nullish(), currency: text(8).nullish(), paymentStatus: text(40).nullish(), trackingLink: text(1000).nullish()}).passthrough();
export const cabDetails = z.array(z.object({order: z.object({bookingId: text(80), status: text(60).nullish(), paymentStatus: text(40).nullish(), amount: fare.nullish(), rideStatus: text(60).nullish(), trackingLink: text(1000).nullish(), helpline: text(400).nullish()}).passthrough()}).passthrough()).max(5);
export const cabAmendment = z.object({amendment: z.object({bookingId: text(80).nullish(), description: text(400).nullish(), refundAmount: fare.nullish(), amountPaid: fare.nullish(), tjAmendmentCharge: fare.nullish(), tjManagementFee: fare.nullish()}).passthrough()}).passthrough();
export const cabCancelled = z.object({id: text(80).nullish(), bookingId: text(80).nullish(), amendStatus: text(40).nullish(), refundAmount: fare.nullish(), description: text(400).nullish()}).passthrough();

type Fetch = typeof fetch;
const allowed = /^\/cabs\/v[12]\/(?:google-places|get-lat-long|quotes|booking|booking\/details|payment\/create|amendment)$/;
/** One Cabs call. Errors keep only the HTTP status and TripJack's code, never the body. */
export async function cabs<T>(config: CabsConfig | null, method: "GET" | "POST", path: string, payload: unknown, schema: z.ZodType<T>, options: {fetch?: Fetch; signal?: AbortSignal; query?: Record<string, string>; timeoutMs?: number} = {}): Promise<T> {
  if (!config) throw new CabsError(503, "Cab booking is not available right now.", "NOT_CONFIGURED", null);
  if (!allowed.test(path)) throw new CabsError(500, "Invalid cab request.", "INVALID_PATH", null);
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 30_000);
  const url = config.host + path + (options.query ? `?${new URLSearchParams(options.query)}` : "");
  let response: Response;
  try {
    response = await (options.fetch ?? fetch)(url, {method, headers: {apikey: config.key, Accept: "application/json", ...(payload === undefined ? {} : {"Content-Type": "application/json"})},
      body: payload === undefined ? undefined : JSON.stringify(payload), signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout, redirect: "error", cache: "no-store"});
  } catch {
    options.signal?.throwIfAborted();
    throw new CabsError(502, "The cab service did not respond. Please try again.", "TRANSPORT", null);
  }
  const data = await response.json().catch(() => null) as {success?: boolean; data?: unknown; error?: {code?: unknown} | string; errorCode?: unknown} | null;
  const raw = typeof data?.error === "object" && data.error ? data.error.code : data?.errorCode;
  const code = typeof raw === "string" ? raw.slice(0, 60) : null;
  if (!response.ok || data?.success !== true || data.data === undefined) {
    console.warn("[cabs:request-failed]", {path, httpStatus: response.status, code});
    throw new CabsError(response.status === 401 || response.status === 403 ? 503 : 502, "The cab service could not complete this request.", code, response.status);
  }
  const parsed = schema.safeParse(data.data);
  if (!parsed.success) throw new CabsError(502, "The cab service returned an incomplete answer.", "RESPONSE", response.status);
  return parsed.data;
}
