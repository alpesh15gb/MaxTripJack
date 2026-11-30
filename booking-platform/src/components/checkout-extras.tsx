"use client";

import {useState, useEffect, useMemo, useRef} from "react";
import type {CheckoutChoice, CheckoutSegment} from "@/lib/checkout-extras-contract";
import {displayMoney} from "@/lib/display-money";
import CheckoutSeatPicker from "./checkout-seat-picker";
import {TravelIcon} from "./travel-icon";

type Props = {
  quoteId: string;
  disabled: boolean;
  /** 'saving' while a choice is being priced, 'failed' when it could not be confirmed. */
  onPending: (value: false | "saving" | "failed") => void;
  onSaved: (total: number, count: number) => void;
};
const optionLabels = {BAGGAGE: "Extra baggage", MEAL: "Meal"} as const;

function sameChoices(a: CheckoutChoice[], b: CheckoutChoice[]) {
  return a.length === b.length && a.every(choice => b.some(other =>
    other.kind === choice.kind && other.segmentId === choice.segmentId
    && other.travellerIndex === choice.travellerIndex && other.code === choice.code));
}

export default function CheckoutExtras({quoteId, disabled, onPending, onSaved}: Props) {
  const mounted = useRef(true);
  const panel = useRef<HTMLElement>(null);
  const [segments, setSegments] = useState<CheckoutSegment[] | null>(null);
  const [types, setTypes] = useState<string[]>([]);
  const [choices, setChoices] = useState<CheckoutChoice[]>([]);
  const [confirmed, setConfirmed] = useState<CheckoutChoice[]>([]);
  const [seatPickerOpen, setSeatPickerOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [applied, setApplied] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  const changed = useMemo(() => choices !== confirmed && !sameChoices(choices, confirmed), [choices, confirmed]);
  const dirty = uncertain || changed;
  const seatSegments = segments?.filter(segment =>
    segment.options.some(option => option.kind === "SEAT" && !option.exitRow)
    || choices.some(choice => choice.kind === "SEAT" && choice.segmentId === segment.id)) ?? [];
  const savedSeatCount = confirmed.filter(choice => choice.kind === "SEAT").length;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/travel/checkout-extras?quoteId=${encodeURIComponent(quoteId)}`, {signal: AbortSignal.timeout(15000)});
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "Extras unavailable.");
      if (!mounted.current) return;
      setSegments(data.segments);
      setTypes(data.travellerTypes);
      setConfirmed(data.choices);
      setChoices(data.choices);
      onPending(false);
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error && cause.name === "Error" ? cause.message : "Airline options could not be loaded. Try again or continue without extras.");
    } finally {
      if (mounted.current) setLoading(false);
    }
  }

  function choose(segment: CheckoutSegment, travellerIndex: number, kind: CheckoutChoice["kind"], code: string) {
    const next = choices.filter(choice => {
      if (choice.travellerIndex !== travellerIndex || choice.kind !== kind) return true;
      if (kind === "BAGGAGE") return segments?.find(item => item.id === choice.segmentId)?.tripIndex !== segment.tripIndex;
      return choice.segmentId !== segment.id;
    });
    if (code) next.push({segmentId: segment.id, travellerIndex, kind, code});
    setChoices(next);
    setError("");
    // Each choice is priced straight away, as seats are; there is no separate apply step.
    if (uncertain || !sameChoices(next, confirmed)) void save(next);
    else onPending(false);
  }

  function discard() {
    if (uncertain || loading) return;
    setChoices(confirmed);
    setError("");
    onPending(false);
    panel.current?.closest("details")?.querySelector("summary")?.focus();
  }

  async function save(next = choices) {
    setLoading(true);
    setError("");
    onPending("saving");
    let rejected = false;
    try {
      const response = await fetch("/api/travel/checkout-extras", {
        method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({quoteId, choices: next}), signal: AbortSignal.timeout(15000),
      });
      // A validation rejection leaves the last confirmed total intact. A
      // timeout, a conflict with another update, or a broken reply may not.
      rejected = response.status === 400 || response.status === 422;
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "Could not review extras.");
      if (!Number.isSafeInteger(data.totalMinor) || data.totalMinor < 0 || (data.quoteId !== undefined && data.quoteId !== quoteId)) {
        throw Error("The updated total could not be confirmed.");
      }
      if (!mounted.current) return;
      setConfirmed(next);
      setApplied(true);
      setUncertain(false);
      onSaved(data.totalMinor, next.length);
      onPending(false);
    } catch (cause) {
      if (!mounted.current) return;
      if (!rejected) setUncertain(true);
      onPending("failed");
      setError(cause instanceof Error && cause.name === "Error" ? cause.message : "The updated total could not be confirmed.");
    } finally {
      if (mounted.current) setLoading(false);
    }
  }

  return <section className="checkout-extras" ref={panel}>
    <h3>Flight extras</h3>
    <p className="muted">Choose extras for each traveller. Extra baggage covers the whole journey; meals are chosen for each flight.</p>
    {segments === null ? <button type="button" className="secondary" disabled={disabled || loading} onClick={() => void load()}>
      {loading ? "Loading airline options…" : "Choose flight extras"}
    </button> : <>
      <p className="muted">Prices include applicable booking charges. Your total updates as soon as you choose.</p>
      {seatSegments.length > 0 && types.some(type => type !== "INFANT") && <div className="checkout-seat-entry">
        <span className="checkout-seat-entry-icon"><TravelIcon name="airplane" size={22}/></span>
        <div><strong>Seat selection <small>Optional</small></strong><p>{savedSeatCount ? `${savedSeatCount} seat${savedSeatCount === 1 ? '' : 's'} selected` : 'You can continue with airline-assigned seating.'}</p></div>
        <button type="button" className="secondary" disabled={disabled || loading || uncertain} onClick={() => setSeatPickerOpen(true)}>{savedSeatCount ? 'Change seats' : 'Choose seats'}</button>
      </div>}
      {seatPickerOpen && <CheckoutSeatPicker segments={seatSegments} types={types} choices={choices} hasOtherChanges={!sameChoices(choices.filter(choice => choice.kind !== "SEAT"), confirmed.filter(choice => choice.kind !== "SEAT"))}
        onClose={() => setSeatPickerOpen(false)} onConfirm={next => {
          setSeatPickerOpen(false);
          if (sameChoices(next, confirmed)) { setChoices(confirmed); onPending(false); return; }
          setChoices(next);
          void save(next);
        }}/>}
      {types.map((type, index) => type === "INFANT" ? null :
        <TravellerExtras key={index} index={index} type={type} segments={segments} choices={choices} disabled={disabled || loading || uncertain} onChoose={choose}/>)}
      {seatSegments.length === 0 && segments.every(segment => segment.options.every(option => option.kind === "SEAT")) && <p className="muted">No optional extras available for this flight.</p>}
      {types.includes("INFANT") && <p className="muted">Infants cannot select extras.</p>}
      {segments.some(segment => segment.options.some(option => option.exitRow)) && <p className="muted">Contact support for exit-row seats.</p>}
      {error && !uncertain && <button className="inline-link" type="button" disabled={disabled || loading} onClick={() => void load()}>Refresh airline options</button>}
      {loading && <p className="muted checkout-extras-status" role="status">Updating your total…</p>}
      {!loading && applied && !dirty && <p className="muted checkout-extras-status" role="status"><TravelIcon name="check" size={14}/> Total updated with your extras.</p>}
      {dirty && !loading && <div className="checkout-extras-actions">
        <button className="secondary" type="button" disabled={disabled} onClick={() => void save()}>Try again</button>
        {!uncertain && <button className="inline-link" type="button" disabled={disabled} onClick={discard}>Discard changes</button>}
      </div>}
    </>}
    {error && <p role="alert" className="info-message">{error}</p>}
  </section>;
}

/** One traveller's baggage (once per journey) and meals (one per flight). */
function TravellerExtras({index, type, segments, choices, disabled, onChoose}: {
  index: number; type: string; segments: CheckoutSegment[]; choices: CheckoutChoice[]; disabled: boolean;
  onChoose: (segment: CheckoutSegment, travellerIndex: number, kind: CheckoutChoice["kind"], code: string) => void;
}) {
  const ends = (label: string) => label.split(/\s+(?:→|to|-)\s+/);
  const rows = segments.flatMap(segment => (["BAGGAGE", "MEAL"] as const).flatMap(kind => {
    const trip = segments.filter(item => item.tripIndex === segment.tripIndex);
    // Baggage is booked on every flight of the journey, so a connection offers only the codes that
    // every one of its flights accepts, shown once on the first flight. Anything else cannot be booked.
    if (kind === "BAGGAGE" && trip[0] !== segment) return [];
    const options = segment.options.filter(option => option.kind === kind
      && (kind !== "BAGGAGE" || trip.every(item => item.options.some(other => other.kind === "BAGGAGE" && other.code === option.code))));
    if (!options.length) return [];
    const label = kind === "MEAL" ? `${optionLabels.MEAL} · ${segment.label}`
      : `${optionLabels.BAGGAGE} · ${trip.length > 1 ? `${ends(trip[0].label)[0]} to ${ends(trip.at(-1)!.label).at(-1)}` : segment.label}`;
    const selected = choices.find(choice => choice.kind === kind && choice.travellerIndex === index
      && (kind === "BAGGAGE" ? trip.some(item => item.id === choice.segmentId) : choice.segmentId === segment.id));
    return [{key: `${segment.id}:${kind}`, segment, kind, label, options, value: selected?.code ?? ""}];
  }));
  if (!rows.length) return null;
  return <fieldset className="checkout-extras-traveller" disabled={disabled}>
    <legend>Traveller {index + 1} · {type.toLowerCase()}</legend>
    <div className="form-row">
      {rows.map(row => <div key={row.key}><label>{row.label}
        <select value={row.value} onChange={event => onChoose(row.segment, index, row.kind, event.target.value)}>
          <option value="">{row.kind === "MEAL" ? "No meal" : "No extra baggage"}</option>
          {row.options.map(option => <option key={option.code} value={option.code}>{option.label} · {option.amountMinor > 0 ? `+${displayMoney(option.amountMinor)}` : "No additional charge"}</option>)}
        </select>
      </label></div>)}
    </div>
  </fieldset>;
}
