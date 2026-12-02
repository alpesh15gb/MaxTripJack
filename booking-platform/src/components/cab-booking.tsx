"use client";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { displayMoney } from "@/lib/display-money";
import { CAB_JOURNEYS, CAB_MIN_NOTICE_MS, cabJourneyLabel, cabTimingProblem, type CabJourney, type CabOption } from "@/lib/cab-contract";
import { loadRazorpayCheckout, RazorpayCheckoutLoadError } from "@/lib/razorpay-checkout-loader";
import { TravelIcon } from "./travel-icon";

type Place = {placeId: string; label: string};
type Results = {searchId: string; expiresAt: string; journey: {distance: string | number | null; durationMinutes: number | null; pickup: string; drop: string}; options: CabOption[]};
type Checkout = {bookingId: string; orderId: string; keyId: string; amount: number; currency: string};

/** Indian wall-clock time as yyyy-MM-ddTHH:mm, rounded up to 15 minutes. */
function istLocal(ms: number) {
  const step = 15 * 60_000, rounded = Math.ceil(ms / step) * step;
  return new Date(rounded + 5.5 * 3_600_000).toISOString().slice(0, 16);
}
const timeLabel = (value: string) => new Intl.DateTimeFormat("en-IN", {weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata"}).format(new Date(`${value}:00+05:30`));
async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {credentials: "same-origin", ...init, headers: {"Content-Type": "application/json", ...init?.headers}, signal: init?.signal ?? AbortSignal.timeout(45_000)});
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(Error(typeof data.error === "string" ? data.error : "Something went wrong. Please try again."), {status: response.status});
  return data as T;
}

/** Pickup or drop-off: TripJack place search with keyboard-friendly suggestions. */
function PlaceField({label, value, onChange, disabled}: {label: string; value: Place | null; onChange: (place: Place | null) => void; disabled?: boolean}) {
  const id = useId(), list = `${id}-list`;
  const [text, setText] = useState(value?.label ?? ""), [places, setPlaces] = useState<Place[]>([]), [open, setOpen] = useState(false), [active, setActive] = useState(-1), [note, setNote] = useState("");
  const typed = useRef(false);
  useEffect(() => {
    const query = text.trim();
    if (!typed.current || query.length < 2 || query === value?.label) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/cabs/places?q=${encodeURIComponent(query)}`, {credentials: "same-origin", signal: controller.signal})
        .then(response => response.ok ? response.json() : Promise.reject(Error("unavailable")))
        .then((data: {places: Place[]}) => { setPlaces(data.places); setOpen(true); setActive(-1); setNote(data.places.length ? "" : "No matching places. Try a landmark, area or airport name."); })
        .catch(() => { if (!controller.signal.aborted) { setPlaces([]); setNote("Place search is unavailable right now. Try again shortly."); } });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [text, value?.label]);
  const choose = (place: Place) => { typed.current = false; setText(place.label); onChange(place); setOpen(false); setPlaces([]); setNote(""); };
  return <div className="cab-field cab-place">
    <label htmlFor={id}>{label}</label>
    <input id={id} role="combobox" aria-autocomplete="list" aria-expanded={open && places.length > 0} aria-controls={list} aria-activedescendant={active >= 0 ? `${list}-${active}` : undefined}
      autoComplete="off" placeholder="Area, landmark or airport" value={text} disabled={disabled} required
      onChange={event => { typed.current = true; setText(event.target.value); if (value) onChange(null); }}
      onKeyDown={event => {
        if (!open || !places.length) return;
        if (event.key === "ArrowDown") { event.preventDefault(); setActive(index => Math.min(places.length - 1, index + 1)); }
        else if (event.key === "ArrowUp") { event.preventDefault(); setActive(index => Math.max(0, index - 1)); }
        else if (event.key === "Enter" && active >= 0) { event.preventDefault(); choose(places[active]); }
        else if (event.key === "Escape") setOpen(false);
      }}
      onBlur={() => setTimeout(() => setOpen(false), 150)} onFocus={() => places.length && setOpen(true)}/>
    {open && places.length > 0 && <ul id={list} role="listbox" aria-label={`${label} suggestions`} className="cab-place-list">
      {places.map((place, index) => <li key={place.placeId} id={`${list}-${index}`} role="option" aria-selected={index === active} onMouseDown={event => { event.preventDefault(); choose(place); }}><TravelIcon name="pin" size={16}/>{place.label}</li>)}
    </ul>}
    {note && <small className="cab-field-note" role="status">{note}</small>}
  </div>;
}

/** TripJack vehicle pictures are small static files from one host; no image optimiser needed. */
function VehicleImage({src}: {src: string | null}) {
  if (!src) return <span className="cab-option-art" aria-hidden="true"><TravelIcon name="bus" size={34}/></span>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" width={120} height={72} loading="lazy"/>;
}

export default function CabBooking({available}: {available: boolean}) {
  const router = useRouter();
  const [journeyType, setJourneyType] = useState<CabJourney>("airport_transfer");
  const [tripType, setTripType] = useState<"oneway" | "roundtrip">("oneway");
  const [pickup, setPickup] = useState<Place | null>(null), [drop, setDrop] = useState<Place | null>(null);
  const [pickupAt, setPickupAt] = useState(""), [returnAt, setReturnAt] = useState(""), [passengers, setPassengers] = useState(1);
  const [minimum, setMinimum] = useState("");
  const [results, setResults] = useState<Results | null>(null), [chosen, setChosen] = useState<CabOption | null>(null);
  const [busy, setBusy] = useState<"" | "search" | "pay">(""), [error, setError] = useState(""), [status, setStatus] = useState("");
  const details = useRef<HTMLFormElement>(null), resultsHeading = useRef<HTMLHeadingElement>(null);

  // Times depend on the clock, so they are set after the page loads.
  useEffect(() => { const timer = setTimeout(() => { const min = istLocal(Date.now() + CAB_MIN_NOTICE_MS); setMinimum(min); setPickupAt(value => value || istLocal(Date.now() + 3 * 3_600_000)); }, 0); return () => clearTimeout(timer); }, []);
  useEffect(() => { if (results) resultsHeading.current?.focus(); }, [results]);

  if (!available) return <main className="page-shell cab-page" id="main-content">
    <section className="cab-hero"><p className="eyebrow">CABS &amp; AIRPORT TRANSFERS</p><h1>Cab booking opens soon.</h1>
      <p>Online booking for airport transfers, outstation trips and local cabs isn’t switched on yet. Our team can arrange a cab for you in the meantime.</p>
      <Link className="primary" href="/contact?topic=cab#office-enquiry">Ask us to arrange a cab</Link></section>
  </main>;

  async function search(event: React.FormEvent) {
    event.preventDefault();
    setError(""); setStatus(""); setChosen(null);
    if (!pickup || !drop) { setError("Choose the pickup and drop-off from the suggestions."); return; }
    const problem = cabTimingProblem({pickupAt, returnAt: tripType === "roundtrip" ? returnAt : undefined});
    if (problem) { setError(problem); return; }
    setBusy("search");
    try {
      const data = await api<Results>("/api/cabs/quotes", {method: "POST", body: JSON.stringify({journeyType, tripType, pickup, drop, pickupAt, ...(tripType === "roundtrip" ? {returnAt} : {}), passengers})});
      setResults(data);
      if (!data.options.length) setStatus("No cabs are available for this trip. Try another time or vehicle type.");
    } catch (cause) { setResults(null); setError(cause instanceof Error ? cause.message : "We could not get cab options. Please try again."); }
    finally { setBusy(""); }
  }

  async function pay(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!results || !chosen) return;
    const form = new FormData(event.currentTarget), field = (name: string) => String(form.get(name) ?? "").trim();
    const passenger = {title: field("title"), firstName: field("firstName"), lastName: field("lastName"), email: field("email"), phone: field("phone").replace(/[\s()-]/g, ""),
      ...(field("flightNumber") ? {flightNumber: field("flightNumber")} : {}), ...(field("serviceRequest") ? {serviceRequest: field("serviceRequest")} : {})};
    setBusy("pay"); setError(""); setStatus("Starting secure payment…");
    let order: Checkout;
    try { order = await api<Checkout>("/api/cabs/checkout", {method: "POST", body: JSON.stringify({searchId: results.searchId, optionId: chosen.id, passenger, acceptedTotalMinor: chosen.totalMinor})}); }
    catch (cause) { setBusy(""); setStatus(""); setError(cause instanceof Error ? cause.message : "Payment could not start. Please try again."); return; }
    try {
      const Razorpay = await loadRazorpayCheckout();
      const checkout = new Razorpay({key: order.keyId, amount: order.amount, currency: order.currency, order_id: order.orderId, name: "MaxTravel", theme: {color: "#0a6b73"},
        description: `Cab booking${order.keyId.startsWith("rzp_test_") ? " · test mode" : ""}`, prefill: {email: passenger.email, contact: passenger.phone},
        handler: async result => {
          setStatus("Verifying your payment…");
          try { await api("/api/payments/verify", {method: "POST", body: JSON.stringify({bookingId: order.bookingId, ...result})}); }
          catch { /* The booking page reconciles the payment; never ask to pay again. */ }
          router.push(`/my-trips/${order.bookingId}`);
        },
        modal: {ondismiss: () => { setBusy(""); setStatus("Payment was not completed. Your cab is not booked. You can try again."); }}});
      checkout.on("payment.failed", () => setStatus("The payment did not go through. Your cab is not booked. You can try again or use another method."));
      checkout.open();
    } catch (cause) {
      setBusy(""); setStatus("");
      setError(`${cause instanceof RazorpayCheckoutLoadError ? cause.message : "Secure checkout could not open."} No payment was taken. Try again, or check My trips.`);
    }
  }

  const disabled = busy !== "";
  return <main className="page-shell cab-page" id="main-content">
    <section className="cab-hero">
      <p className="eyebrow">CABS &amp; AIRPORT TRANSFERS</p>
      <h1>Book a cab for your trip.</h1>
      <p>Airport pickups and drops, outstation trips and local rides, with all-inclusive fares and free waiting time.</p>
      <form className="cab-search" onSubmit={search} aria-label="Search cabs">
        <div className="cab-tabs" role="radiogroup" aria-label="Trip type">
          {CAB_JOURNEYS.map(type => <label key={type} className={journeyType === type ? "is-active" : ""}><input type="radio" name="journeyType" value={type} checked={journeyType === type} onChange={() => { setJourneyType(type); setResults(null); }} disabled={disabled}/>{cabJourneyLabel[type]}</label>)}
        </div>
        <div className="cab-tabs cab-tabs-small" role="radiogroup" aria-label="One way or round trip">
          {(["oneway", "roundtrip"] as const).map(type => <label key={type} className={tripType === type ? "is-active" : ""}><input type="radio" name="tripType" value={type} checked={tripType === type} onChange={() => { setTripType(type); setResults(null); }} disabled={disabled}/>{type === "oneway" ? "One way" : "Round trip"}</label>)}
        </div>
        <div className="cab-search-grid">
          <PlaceField label="Pickup" value={pickup} onChange={place => { setPickup(place); setResults(null); }} disabled={disabled}/>
          <PlaceField label="Drop-off" value={drop} onChange={place => { setDrop(place); setResults(null); }} disabled={disabled}/>
          <div className="cab-field"><label htmlFor="cab-pickup-at">Pickup date &amp; time</label><input id="cab-pickup-at" type="datetime-local" required min={minimum || undefined} step={900} value={pickupAt} onChange={event => { setPickupAt(event.target.value); setResults(null); }} disabled={disabled}/></div>
          {tripType === "roundtrip" && <div className="cab-field"><label htmlFor="cab-return-at">Return pickup</label><input id="cab-return-at" type="datetime-local" required min={pickupAt || minimum || undefined} step={900} value={returnAt} onChange={event => { setReturnAt(event.target.value); setResults(null); }} disabled={disabled}/></div>}
          <div className="cab-field"><label htmlFor="cab-passengers">Passengers</label><select id="cab-passengers" value={passengers} onChange={event => { setPassengers(Number(event.target.value)); setResults(null); }} disabled={disabled}>{Array.from({length: 10}, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select></div>
        </div>
        <p className="cab-search-note">Times are Indian time. Pickups can be booked from two hours ahead.</p>
        <button className="primary" type="submit" disabled={disabled}>{busy === "search" ? "Finding cabs…" : "Search cabs"}</button>
      </form>
    </section>
    {error && <p className="cab-alert" role="alert">{error}</p>}
    {results && <section className="cab-results" aria-labelledby="cab-results-title">
      <h2 id="cab-results-title" ref={resultsHeading} tabIndex={-1}>{results.options.length} cab{results.options.length === 1 ? "" : "s"} for your trip</h2>
      <p className="cab-route">{results.journey.pickup} → {results.journey.drop}{results.journey.distance ? ` · ${results.journey.distance}` : ""}{results.journey.durationMinutes ? ` · about ${Math.round(results.journey.durationMinutes)} min` : ""} · {timeLabel(pickupAt)}</p>
      {status && !chosen && <p role="status">{status}</p>}
      <ul className="cab-options">{results.options.map(option => <li key={option.id} className={chosen?.id === option.id ? "is-chosen" : ""}>
        <article aria-label={option.label}>
          <VehicleImage src={option.image}/>
          <div className="cab-option-body">
            <h3>{option.label}</h3>
            {option.similar && <p className="cab-option-similar">{option.similar}</p>}
            <p className="cab-option-facts">{option.seats ? <span>{option.seats} seats</span> : null}{option.bags ? <span>{option.bags} bags</span> : null}{option.waitingTime ? <span>{option.waitingTime}</span> : null}</p>
            {option.cancellation[0] && <p className="cab-option-policy">{option.cancellation[0].description}</p>}
          </div>
          <div className="cab-option-price"><strong>{displayMoney(option.totalMinor)}</strong><small>All inclusive</small>
            <button type="button" className={chosen?.id === option.id ? "secondary" : "primary"} disabled={disabled} aria-pressed={chosen?.id === option.id} onClick={() => { setChosen(option); setStatus(""); setTimeout(() => details.current?.scrollIntoView({behavior: "smooth", block: "start"}), 0); }}>{chosen?.id === option.id ? "Selected" : "Select"}</button></div>
        </article>
      </li>)}</ul>
    </section>}
    {results && chosen && <form ref={details} className="cab-checkout" onSubmit={pay} aria-labelledby="cab-checkout-title">
      <h2 id="cab-checkout-title">Passenger details</h2>
      <div className="cab-checkout-grid">
        <div className="cab-field"><label htmlFor="cab-title">Title</label><select id="cab-title" name="title" required defaultValue="Mr"><option>Mr</option><option>Mrs</option><option>Ms</option></select></div>
        <div className="cab-field"><label htmlFor="cab-first">First name</label><input id="cab-first" name="firstName" required maxLength={60} autoComplete="given-name"/></div>
        <div className="cab-field"><label htmlFor="cab-last">Last name</label><input id="cab-last" name="lastName" required maxLength={60} autoComplete="family-name"/></div>
        <div className="cab-field"><label htmlFor="cab-email">Email</label><input id="cab-email" name="email" type="email" required maxLength={254} autoComplete="email"/></div>
        <div className="cab-field"><label htmlFor="cab-phone">Mobile number</label><input id="cab-phone" name="phone" type="tel" required maxLength={20} autoComplete="tel" placeholder="98765 43210 or +971…"/><small>The driver calls this number.</small></div>
        {journeyType === "airport_transfer" && <div className="cab-field"><label htmlFor="cab-flight">Flight number <span>(optional)</span></label><input id="cab-flight" name="flightNumber" maxLength={10} placeholder="6E 2134"/><small>Helps the driver track delays.</small></div>}
        <div className="cab-field cab-field-wide"><label htmlFor="cab-request">Request for the driver <span>(optional)</span></label><input id="cab-request" name="serviceRequest" maxLength={200} placeholder="For example: child seat, extra luggage"/></div>
      </div>
      <div className="cab-summary">
        <div><h3>{chosen.label}</h3><p>{results.journey.pickup} → {results.journey.drop}</p><p>{timeLabel(pickupAt)}{tripType === "roundtrip" && returnAt ? ` · return ${timeLabel(returnAt)}` : ""} · {passengers} passenger{passengers === 1 ? "" : "s"}</p></div>
        {chosen.inclusions.length > 0 && <div><h4>Included</h4><ul>{chosen.inclusions.map(item => <li key={item}><TravelIcon name="check" size={14}/>{item}</li>)}</ul></div>}
        {chosen.cancellation.length > 0 && <div><h4>Cancellation</h4><ul>{chosen.cancellation.map(rule => <li key={rule.minHours}>{rule.description}</li>)}</ul></div>}
        {chosen.exclusions.length > 0 && <div><h4>Not included</h4><ul>{chosen.exclusions.map(item => <li key={item}>{item}</li>)}</ul></div>}
      </div>
      <p className="cab-terms">By paying you agree to the cab supplier’s policies shown above. Your cab is booked with TripJack once payment is verified.</p>
      {status && <p role="status">{status}</p>}
      <button className="primary cab-pay" type="submit" disabled={disabled}>{busy === "pay" ? "Opening secure payment…" : `Pay ${displayMoney(chosen.totalMinor)}`}</button>
    </form>}
  </main>;
}
