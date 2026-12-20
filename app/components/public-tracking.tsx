"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, MapPin, Package, Search, Truck } from "lucide-react";
import { useRouter } from "next/navigation";

type TrackingResult = {
  waybill: string;
  status: string;
  service: string;
  from: string;
  to: string;
  updatedAt: string;
  events: { status: string; location: string; time: string }[];
};

export default function PublicTracking({
  initialWaybill = "",
  tenantPublicId,
  tenantName = "Neno Courier",
}: {
  initialWaybill?: string;
  tenantPublicId: string;
  tenantName?: string;
}) {
  const router = useRouter();
  const [waybill, setWaybill] = useState(initialWaybill);
  const [result, setResult] = useState<TrackingResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(Boolean(initialWaybill));

  useEffect(() => {
    if (!initialWaybill) return;
    let active = true;
    fetch(`/api/tracking/${encodeURIComponent(tenantPublicId)}/${encodeURIComponent(initialWaybill)}`, { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json() as TrackingResult | { error?: string };
        if (!response.ok) {
          throw new Error("error" in payload && payload.error ? payload.error : "Tracking could not be loaded.");
        }
        if (active) setResult(payload as TrackingResult);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Tracking could not be loaded.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialWaybill, tenantPublicId]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = waybill.trim().toUpperCase();
    if (!normalized) {
      setError("Enter your waybill number.");
      return;
    }
    router.push(`/${tenantPublicId}/track/${encodeURIComponent(normalized)}`);
  }

  return (
    <main className="public-tracking-page">
      <header className="public-tracking-header">
        <Link href={`/${tenantPublicId}/login`} className="public-tracking-brand"><span>{tenantName.charAt(0).toUpperCase()}</span><strong>{tenantName}<small>COURIER WORKSPACE</small></strong></Link>
        <Link href={`/${tenantPublicId}/login`} className="public-tracking-login">Staff sign in <ArrowRight size={15} /></Link>
      </header>
      <section className="public-tracking-content">
        <div className="public-tracking-title">
          <span className="public-tracking-icon"><Package size={22} /></span>
          <p className="eyebrow">SHIPMENT TRACKING</p>
          <h1>Follow your parcel</h1>
          <p>{`Enter the waybill number from your ${tenantName} receipt.`}</p>
        </div>
        <form className="public-tracking-form" onSubmit={submit}>
          <label htmlFor="waybill">Waybill number</label>
          <div><Search size={17} /><input id="waybill" value={waybill} onChange={(event) => setWaybill(event.target.value)} placeholder="NNC-2026-00001" autoComplete="off" /><button className="button button-primary" disabled={loading}>Track parcel <ArrowRight size={15} /></button></div>
        </form>
        {error && <p className="public-tracking-error" role="alert">{error}</p>}
        {loading && <p className="public-tracking-loading" role="status">Loading shipment updates…</p>}
        {result && <article className="public-tracking-result">
          <div className="public-tracking-result-head">
            <div><span className="eyebrow">WAYBILL</span><h2>{result.waybill}</h2><p>{result.service} service</p></div>
            <span className={`status-badge ${result.status.toLowerCase().replaceAll(" ", "-")}`}>{result.status}</span>
          </div>
          <div className="public-tracking-route"><div><small>FROM</small><strong>{result.from}</strong></div><ArrowRight size={18} /><div><small>TO</small><strong>{result.to}</strong></div></div>
          <div className="public-tracking-timeline">
            <h3><Truck size={17} /> Tracking updates</h3>
            {result.events.map((event, index) => <div className="public-tracking-event" key={`${event.status}-${event.time}`}>
              <span className={index === 0 ? "latest" : ""}>{index === 0 ? <Check size={12} /> : null}</span>
              <div><strong>{event.status}</strong><small>{event.location} · {new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" }).format(new Date(event.time))}</small></div>
              <MapPin size={14} />
            </div>)}
          </div>
          <p className="public-tracking-privacy">{`Only shipment status and station updates are shown here. For account or delivery assistance, please contact ${tenantName}.`}</p>
        </article>}
        {!result && !loading && !error && <div className="public-tracking-hint">Your waybill number can be found on your booking receipt or shipment confirmation.</div>}
      </section>
      <footer className="public-tracking-footer">{tenantName} · Powered by Cargo360</footer>
    </main>
  );
}
