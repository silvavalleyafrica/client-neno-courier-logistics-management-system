"use client";

import { useState } from "react";
import { ArrowLeft, LoaderCircle, ShieldAlert } from "lucide-react";

export function PlatformAdminAccessBanner({ tenantName }: { tenantName: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function returnToPlatform() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/platform/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "return" }),
      });
      const result: { error?: string; redirectTo?: string } = await response.json();
      if (!response.ok || !result.redirectTo) {
        throw new Error(result.error ?? "Could not return to platform administration.");
      }
      window.location.assign(result.redirectTo);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not return to platform administration.");
      setBusy(false);
    }
  }

  return (
    <aside className="platform-access-banner" role="status">
      <span className="platform-access-banner-label"><ShieldAlert size={16} /> PLATFORM ADMIN ACCESS</span>
      <span>You are managing <strong>{tenantName}</strong>. This session is audited.</span>
      {error && <span className="platform-access-banner-error" role="alert">{error}</span>}
      <button onClick={() => void returnToPlatform()} disabled={busy}>
        {busy ? <LoaderCircle size={15} className="platform-spin" /> : <ArrowLeft size={15} />}
        {busy ? "Returning..." : "Return to Logistic360"}
      </button>
    </aside>
  );
}
