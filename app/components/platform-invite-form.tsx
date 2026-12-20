"use client";

import { FormEvent, useState } from "react";
import { AlertTriangle, Check, LoaderCircle, MailPlus } from "lucide-react";

export function PlatformInviteForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/platform/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: name, email, type: "platform_support" }),
      });
      const result = await response.json() as { message?: string; error?: string };
      if (!response.ok) throw new Error(result.error ?? "Invitation could not be sent.");
      setName("");
      setEmail("");
      setNotice(result.message ?? "Platform support invitation sent.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Invitation could not be sent.");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="platform-panel platform-invite-panel">
      <div className="platform-panel-heading"><div><h2>Invite platform support</h2><p>Invite a support operator to triage organization tickets. This role does not grant platform administration.</p></div><MailPlus size={19} /></div>
      {error && <div className="platform-message platform-message-error" role="alert"><AlertTriangle size={15} />{error}</div>}
      {notice && <div className="platform-message platform-message-success" role="status"><Check size={15} />{notice}</div>}
      <form className="platform-invite-form" onSubmit={(event) => void submit(event)}>
        <label>Full name<input value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={120} required placeholder="Support operator name" /></label>
        <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="name@company.com" /></label>
        <button className="platform-button platform-button-primary" type="submit" disabled={sending}>{sending ? <LoaderCircle size={15} className="platform-spin" /> : <MailPlus size={15} />} Send invitation</button>
      </form>
    </section>
  );
}
