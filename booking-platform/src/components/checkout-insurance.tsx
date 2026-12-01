"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { displayMoney } from "@/lib/display-money";
import { TravelIcon } from "./travel-icon";

type Selected = {planName: string; coverage: string | null; insurer: string | null; priceMinor: number; startDate: string; endDate: string; travellers: number; benefits: {name: string; sumInsured?: string}[]; tnc: {insurance?: string; tripjack?: string; assistance?: string} | null};
type Offer = {available: false; reason?: string} | {available: true; travellers: number; startDate: string; endDate: string; journeyType: string; selected: Selected | null};
const dateLabel = (value: string) => new Intl.DateTimeFormat("en-IN", {day: "numeric", month: "short", year: "numeric", timeZone: "UTC"}).format(new Date(`${value}T00:00:00Z`));

/** TripSafe travel insurance at flight checkout. Priced by the server from each traveller's date of
 * birth; the total updates as soon as it is added, and it can be removed until payment. */
export default function CheckoutInsurance({quoteId, form, disabled, onSaved, onOptedChange}: {
  quoteId: string; form: React.RefObject<HTMLFormElement | null>; disabled: boolean;
  onSaved: (totalMinor: number, insured: boolean) => void; onOptedChange: (opted: boolean) => void;
}) {
  const [offer, setOffer] = useState<Offer | null>(null);
  const [opted, setOpted] = useState(false), [selected, setSelected] = useState<Selected | null>(null);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(""), [error, setError] = useState("");
  const priced = useRef<string>("");
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/travel/checkout-insurance?quoteId=${encodeURIComponent(quoteId)}`, {credentials: "same-origin", signal: controller.signal})
      .then(response => response.ok ? response.json() : {available: false})
      .then((value: Offer) => {
        if (controller.signal.aborted) return;
        setOffer(value);
        if (value.available && value.selected) { setSelected(value.selected); setOpted(true); onOptedChange(true); }
      }).catch(() => { if (!controller.signal.aborted) setOffer({available: false}); });
    return () => controller.abort();
    // One check per quote.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteId]);

  const travellers = offer?.available ? offer.travellers : 0;
  const save = useCallback(async (dobs: string[] | null) => {
    setBusy(true); setError(""); setMessage(dobs ? "Checking the insurance price…" : "Removing insurance…");
    try {
      const response = await fetch("/api/travel/checkout-insurance", {method: "POST", credentials: "same-origin", headers: {"Content-Type": "application/json"}, body: JSON.stringify({quoteId, dobs}), signal: AbortSignal.timeout(20_000)});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(typeof data.error === "string" ? data.error : "Travel insurance could not be updated. Try again.");
      if (!mounted.current) return;
      priced.current = dobs ? dobs.join(",") : "";
      setSelected(data.insurance ?? null);
      setMessage(dobs ? "Travel insurance added. Your total is updated." : "Travel insurance removed. Your total is updated.");
      onSaved(Number(data.totalMinor), Boolean(data.insurance));
    } catch (cause) {
      if (!mounted.current) return;
      setMessage(""); setError(cause instanceof Error && cause.name === "Error" ? cause.message : "Travel insurance could not be updated. Try again.");
    } finally { if (mounted.current) setBusy(false); }
  }, [quoteId, onSaved]);

  // Once opted in, price as soon as every date of birth is entered, and again if one changes.
  useEffect(() => {
    const node = form.current;
    if (!opted || !node) return;
    const check = () => {
      const values = Array.from({length: travellers}, (_, index) => (node.elements.namedItem(`dob-${index}`) as HTMLInputElement | null)?.value ?? "");
      if (!values.every(value => /^\d{4}-\d{2}-\d{2}$/.test(value))) { if (!selected) setMessage("Enter a date of birth for each traveller above to see the price."); return; }
      if (values.join(",") !== priced.current && !busy) void save(values);
    };
    const timer = setTimeout(check, 0);
    node.addEventListener("change", check);
    return () => { clearTimeout(timer); node.removeEventListener("change", check); };
  }, [opted, form, travellers, save, selected, busy]);

  if (!offer?.available) return null;
  const toggle = (next: boolean) => {
    setOpted(next); onOptedChange(next); setError("");
    if (!next) { setMessage(""); if (selected) void save(null); }
  };
  return <section className="checkout-insurance" aria-labelledby="checkout-insurance-title">
    <div className="checkout-insurance-head">
      <span className="checkout-insurance-icon" aria-hidden="true"><TravelIcon name="shield" size={20}/></span>
      <div><h3 id="checkout-insurance-title">Travel insurance <small>Optional</small></h3>
        <p className="muted">TripSafe cover for medical emergencies, trip delays, and lost passports or baggage, {dateLabel(offer.startDate)}{offer.endDate !== offer.startDate ? ` to ${dateLabel(offer.endDate)}` : ""}.</p></div>
    </div>
    <label className="checkout-insurance-toggle"><input type="checkbox" checked={opted} disabled={disabled || busy} onChange={event => toggle(event.target.checked)}/>
      <span>Add travel insurance for {offer.travellers === 1 ? "this traveller" : `all ${offer.travellers} travellers`}{selected ? ` · ${displayMoney(selected.priceMinor)}` : ""}</span></label>
    {opted && selected && <div className="checkout-insurance-plan">
      <p><strong>{selected.planName}</strong>{selected.coverage ? ` · cover up to ${selected.coverage}` : ""}{selected.insurer ? ` · underwritten by ${selected.insurer}` : ""}</p>
      {selected.benefits.length > 0 && <ul>{selected.benefits.map(item => <li key={item.name}><TravelIcon name="check" size={14}/>{item.name}{item.sumInsured ? ` (${item.sumInsured})` : ""}</li>)}</ul>}
      {selected.tnc && <p className="checkout-insurance-terms">By adding insurance you accept the {selected.tnc.insurance && <a href={selected.tnc.insurance} target="_blank" rel="noopener noreferrer">insurer’s terms</a>}{selected.tnc.insurance && selected.tnc.tripjack ? " and " : ""}{selected.tnc.tripjack && <a href={selected.tnc.tripjack} target="_blank" rel="noopener noreferrer">TripSafe terms</a>}. Policies are issued after your flight is ticketed.</p>}
    </div>}
    {message && <p className="muted checkout-insurance-status" role="status">{message}</p>}
    {error && <p className="info-message" role="alert">{error}</p>}
  </section>;
}
