import "server-only";
import { z } from "zod";
import { HttpError } from "../http";

/** TripSafe v2 (TripJack travel insurance). Server-owned key and host; never browser input.
 * https://apitest.tripjack.com/insurance/v2 (UAT) · https://tripjack.com/insurance/v2 (production). */
const hosts = new Set(["https://apitest.tripjack.com", "https://tripjack.com"]);
export type TripsafeConfig = {key: string; host: string; payUserId?: string};
export function tripsafeConfig(env: Readonly<Record<string, string | undefined>> = process.env): TripsafeConfig | null {
  const key = env.TRIPSAFE_API_KEY?.trim(), host = (env.TRIPSAFE_BASE_URL?.trim() || "https://apitest.tripjack.com").replace(/\/+$/, "");
  if (!key || key.length > 512 || /[\s\0]/.test(key) || !hosts.has(host)) return null;
  const payUserId = env.TRIPSAFE_PAY_USER_ID?.trim();
  return {key, host, ...(payUserId && /^\d{1,20}$/.test(payUserId) ? {payUserId} : {})};
}

export class TripsafeError extends HttpError {
  constructor(status: number, message: string, public readonly code: string | null, public readonly httpStatus: number | null) { super(status, message); }
}

const money = z.number().finite().nonnegative();
const benefit = z.object({name: z.string().max(300), type: z.string().max(40).optional(), visibility: z.string().max(20).optional(), sumInsured: z.string().max(120).optional(), description: z.string().max(2000).optional(), iconCategory: z.string().max(80).optional()}).passthrough();
export const tripsafePlan = z.object({
  productId: z.string().min(1).max(200), productName: z.string().max(120).optional(), planCoverage: z.string().max(60).optional(),
  insuranceProvider: z.string().max(80).optional(), regionName: z.string().max(80).optional(), planType: z.string().max(20).optional(),
  fareDetails: z.object({totalFare: money}).passthrough(), productBenefits: z.array(benefit).max(80).optional(),
}).passthrough();
const tnc = z.object({assistance: z.string().url().max(500).optional(), insurance: z.string().url().max(500).optional(), tripjack: z.string().url().max(500).optional()}).passthrough();
export const tripsafeSearchResult = z.object({searchId: z.string().min(1).max(100), productInfo: z.array(tripsafePlan).max(40), tnc: tnc.optional()}).passthrough();
export type TripsafePlan = z.infer<typeof tripsafePlan>;
export type TripsafeSearchResult = z.infer<typeof tripsafeSearchResult>;
export const tripsafeBookingResult = z.object({bookingId: z.string().min(1).max(100), status: z.string().max(40), paymentResult: z.object({status: z.string().max(20), errorCode: z.string().max(40).optional()}).passthrough().optional()}).passthrough();
const traveller = z.object({id: z.number().int().optional(), firstName: z.string().max(100).optional(), lastName: z.string().max(100).optional(), policyId: z.string().max(60).optional(), coiUrl: z.string().url().max(4000).optional(), dob: z.string().max(10).optional()}).passthrough();
export const tripsafeBookingDetail = z.object({
  status: z.string().max(40), bookingId: z.string().max(100), productId: z.string().max(200).optional(), productIdentifier: z.string().max(120).optional(),
  startDate: z.string().max(10).optional(), endDate: z.string().max(10).optional(), totalAmount: money.optional(),
  productInfo: z.object({insuranceTravellerInfos: z.array(traveller).max(10).optional(), productName: z.string().max(120).optional(), insuranceProvider: z.string().max(80).optional()}).passthrough().optional(),
  tnc: tnc.optional(),
}).passthrough();
export type TripsafeBookingDetail = z.infer<typeof tripsafeBookingDetail>;

type Fetch = typeof fetch;
/** One TripSafe call. Errors keep only the HTTP status and TripSafe's code, never the body. */
export async function tripsafe<T>(config: TripsafeConfig | null, method: "GET" | "POST", path: string, payload: unknown, schema: z.ZodType<T>, options: {fetch?: Fetch; signal?: AbortSignal; envelope?: boolean} = {}): Promise<T> {
  if (!config) throw new TripsafeError(503, "Travel insurance is not available right now.", "NOT_CONFIGURED", null);
  if (!/^\/insurance\/v2\/[a-z/]+(?:\/[A-Za-z0-9_-]{1,100})?$/.test(path)) throw new TripsafeError(500, "Invalid insurance request.", "INVALID_PATH", null);
  const timeout = AbortSignal.timeout(30_000);
  let response: Response;
  try {
    // TripSafe rejects a trailing slash; paths here never end with one.
    response = await (options.fetch ?? fetch)(config.host + path, {method, headers: {apikey: config.key, Accept: "application/json", ...(payload === undefined ? {} : {"Content-Type": "application/json"})},
      body: payload === undefined ? undefined : JSON.stringify(payload), signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout, redirect: "error", cache: "no-store"});
  } catch {
    options.signal?.throwIfAborted();
    throw new TripsafeError(502, "The insurance service did not respond. Please try again.", "TRANSPORT", null);
  }
  const data = await response.json().catch(() => null) as {success?: boolean; data?: unknown; error?: {code?: unknown}} | null;
  const code = typeof data?.error?.code === "string" ? data.error.code.slice(0, 60) : null;
  // Amendment calls answer without the envelope on success; everything else uses {success, data}.
  const body = options.envelope === false && response.ok && data && data.success === undefined ? data : data?.success === true ? data.data : undefined;
  if (!response.ok || body === undefined) {
    console.warn("[tripsafe:request-failed]", {path: path.replace(/\/[A-Za-z0-9_-]{8,}$/, "/:id"), httpStatus: response.status, code});
    throw new TripsafeError(response.status === 401 || response.status === 403 ? 503 : 502, code === "INS_8353" ? "No insurance plan is available for this trip." : "The insurance service could not complete this request.", code, response.status);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new TripsafeError(502, "The insurance service returned an incomplete answer.", "RESPONSE", response.status);
  return parsed.data;
}

export type TripsafeSearch = {startDate: string; endDate: string; travellerDobs: string[]; destinations: {key: string; type: "COUNTRY"}[]; journeyType: "DOMESTIC" | "INTERNATIONAL"; funnelType: "EMBEDDED"};
export const searchTripsafe = (config: TripsafeConfig | null, search: TripsafeSearch, options?: {fetch?: Fetch; signal?: AbortSignal}) =>
  tripsafe(config, "POST", "/insurance/v2/search", search, tripsafeSearchResult, options);
export const bookTripsafe = (config: TripsafeConfig | null, payload: unknown, options?: {fetch?: Fetch; signal?: AbortSignal}) =>
  tripsafe(config, "POST", "/insurance/v2/booking", payload, tripsafeBookingResult, options);
export function tripsafeDetail(config: TripsafeConfig | null, bookingId: string, options?: {fetch?: Fetch; signal?: AbortSignal}) {
  if (!/^[A-Za-z0-9_-]{6,60}$/.test(bookingId)) throw new TripsafeError(400, "Invalid insurance booking reference.", "INVALID_ID", null);
  return tripsafe(config, "GET", `/insurance/v2/booking/${bookingId}`, undefined, tripsafeBookingDetail, options);
}
