"use client";
import { useState } from "react";
import { displayMoney } from "@/lib/display-money";

type Quote = {refundMinor: number; paidMinor: number; description: string | null};

/** Cancel a confirmed cab: TripJack's refund is shown first, then confirmed in a second step. */
export default function CabCancellation({bookingId, onCancelled}: {bookingId: string; onCancelled: () => void}) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [done, setDone] = useState("");
  async function call<T>(init?: RequestInit) {
    const response = await fetch(`/api/bookings/${bookingId}/cab-cancellation`, {credentials: "same-origin", ...init, headers: {"Content-Type": "application/json"}, signal: AbortSignal.timeout(40_000)});
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(typeof data.error === "string" ? data.error : "Cancellation is unavailable right now. Contact support for help.");
    return data as T;
  }
  async function check() {
    setBusy(true); setError("");
    try { setQuote(await call<Quote>()); } catch (cause) { setError(cause instanceof Error ? cause.message : "Try again."); } finally { setBusy(false); }
  }
  async function cancel() {
    if (!quote) return;
    setBusy(true); setError("");
    try {
      const result = await call<{status: string; refundMinor: number}>({method: "POST", body: JSON.stringify({acceptedRefundMinor: quote.refundMinor})});
      setDone(result.status === "CANCELLED" ? "Your cab is cancelled." : "Your cancellation is being confirmed with TripJack. We will update this page.");
      setQuote(null); onCancelled();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Try again."); } finally { setBusy(false); }
  }
  if (done) return <p className="cab-cancel" role="status">{done}</p>;
  return <div className="cab-cancel">
    <h3>Cancel this cab</h3>
    {!quote ? <><p>Check the refund before you decide. Nothing is cancelled until you confirm.</p><button type="button" className="secondary" disabled={busy} onClick={check}>{busy ? "Checking…" : "Check cancellation refund"}</button></>
    : <>
      <p role="status">{quote.refundMinor > 0 ? <>If you cancel now you get back <strong>{displayMoney(quote.refundMinor)}</strong> of {displayMoney(quote.paidMinor)}.</> : <>Cancelling now gives <strong>no refund</strong> under the supplier’s policy.</>}{quote.description ? ` (${quote.description})` : ""} Refunds go to your original payment method.</p>
      <div className="cab-cancel-actions"><button type="button" className="primary" disabled={busy} onClick={cancel}>{busy ? "Cancelling…" : "Cancel cab"}</button><button type="button" className="secondary" disabled={busy} onClick={() => setQuote(null)}>Keep my cab</button></div>
    </>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
