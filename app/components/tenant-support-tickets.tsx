"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock3,
  LifeBuoy,
  LoaderCircle,
  MessageSquareText,
  Plus,
  Send,
} from "lucide-react";
import {
  supportCategories,
  type SupportCategory,
  type SupportStatus,
} from "../data/support";
import { SearchableSelect } from "./shipment-create-modal";

type TenantTicket = {
  id: string;
  subject: string;
  category: SupportCategory;
  priority: string;
  status: SupportStatus;
  created_at: string;
  updated_at: string;
  latest_message: string;
};
type TenantTicketDetails = TenantTicket & {
  messages: Array<{
    id: string;
    message: string;
    created_at: string;
    author_name: string;
    system_role: string;
  }>;
};

const ticketStatusLabels: Record<SupportStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  awaiting_customer: "Awaiting your reply",
  resolved: "Resolved",
  closed: "Closed",
};

async function parseResponse<T>(response: Response) {
  const result = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(result.error ?? "Support request could not be completed.");
  return result;
}

function formatSupportDate(value: string) {
  return new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export function TenantSupportTickets({ tenantName }: { tenantName: string }) {
  const [tickets, setTickets] = useState<TenantTicket[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [details, setDetails] = useState<TenantTicketDetails | null>(null);
  const [creating, setCreating] = useState(false);
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<SupportCategory>("technical");
  const [message, setMessage] = useState("");
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/tenant/support/tickets", { cache: "no-store" });
      setTickets(await parseResponse<TenantTicket[]>(response));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Support tickets could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const ticketId = new URLSearchParams(window.location.search).get("ticketId");
    const timer = window.setTimeout(() => {
      if (ticketId) setSelectedId(ticketId);
      void refresh();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    fetch(`/api/tenant/support/tickets?ticketId=${encodeURIComponent(selectedId)}`, { cache: "no-store" })
      .then(parseResponse<TenantTicketDetails>)
      .then((ticket) => { if (active) setDetails(ticket); })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Ticket details could not be loaded.");
      });
    return () => { active = false; };
  }, [selectedId]);

  const counts = useMemo(() => ({
    open: tickets.filter((ticket) => ticket.status === "open" || ticket.status === "in_progress").length,
    waiting: tickets.filter((ticket) => ticket.status === "awaiting_customer").length,
    resolved: tickets.filter((ticket) => ticket.status === "resolved" || ticket.status === "closed").length,
  }), [tickets]);

  async function createTicket(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await parseResponse<{ id: string; message: string }>(await fetch("/api/tenant/support/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, category, message }),
      }));
      setNotice(result.message);
      setSubject("");
      setMessage("");
      setCreating(false);
      setSelectedId(result.id);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Support request could not be submitted.");
    } finally {
      setSaving(false);
    }
  }

  async function addReply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedId || !reply.trim()) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await parseResponse(await fetch("/api/tenant/support/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticketId: selectedId, message: reply }),
      }));
      setReply("");
      setNotice("Your reply has been added.");
      const [ticketResponse] = await Promise.all([
        fetch(`/api/tenant/support/tickets?ticketId=${encodeURIComponent(selectedId)}`, { cache: "no-store" }),
        refresh(),
      ]);
      setDetails(await parseResponse<TenantTicketDetails>(ticketResponse));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Reply could not be sent.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="support-customer-page">
      <div className="welcome-row page-title-row">
        <div><p className="eyebrow">Workspace / Help centre</p><h1>Support tickets</h1><p className="page-intro">Get help from Cargo360 and track every update to your request.</p></div>
        <button className="button button-primary" onClick={() => { setSelectedId(""); setDetails(null); setCreating(true); setNotice(""); }}><Plus size={16} /> New support request</button>
      </div>
      <div className="support-customer-summary">
        <article><span>Open requests</span><strong>{counts.open}</strong><small>Being reviewed by support</small></article>
        <article><span>Awaiting your reply</span><strong>{counts.waiting}</strong><small>More details requested</small></article>
        <article><span>Resolved</span><strong>{counts.resolved}</strong><small>Completed conversations</small></article>
      </div>
      {error && <div className="support-customer-notice error" role="alert"><AlertTriangle size={16} />{error}</div>}
      {notice && <div className="support-customer-notice success" role="status"><Check size={16} />{notice}</div>}
      <div className="support-customer-grid">
        <section className="panel support-customer-list">
          <div className="panel-heading"><div><h2>Your requests</h2><p>{tenantName} · Private to your account</p></div><button className="icon-button" aria-label="Refresh tickets" onClick={() => void refresh()} disabled={loading}><LoaderCircle size={16} className={loading ? "auth-spinner" : ""} /></button></div>
          <div className="support-customer-ticket-list">
            {tickets.map((ticket) => (
              <button className={`support-customer-ticket ${selectedId === ticket.id ? "selected" : ""}`} key={ticket.id} onClick={() => { setSelectedId(ticket.id); setDetails(null); setCreating(false); }}>
                <span className="support-ticket-icon"><MessageSquareText size={16} /></span>
                <span><strong>{ticket.subject}</strong><small>{ticket.category} · {formatSupportDate(ticket.updated_at)}</small><span>{ticket.latest_message}</span></span>
                <i className={`support-ticket-status ${ticket.status}`} />
              </button>
            ))}
            {!loading && tickets.length === 0 && <div className="empty-notices"><LifeBuoy size={23} /><strong>No support requests yet</strong><span>Start a new request and the Cargo360 team will follow up by email.</span></div>}
            {loading && <div className="empty-notices"><LoaderCircle size={21} className="auth-spinner" /><span>Loading your requests...</span></div>}
          </div>
        </section>
        <section className="panel support-customer-detail">
          {creating ? (
            <form className="support-customer-form" onSubmit={(event) => void createTicket(event)}>
              <button type="button" className="back-link" onClick={() => setCreating(false)}><ArrowLeft size={15} /> Back to requests</button>
              <div><span className="eyebrow">CARGO360 SUPPORT</span><h2>Tell us what you need</h2><p>Include a waybill or workspace detail when it helps explain the issue.</p></div>
              <label>Subject<input value={subject} onChange={(event) => setSubject(event.target.value)} minLength={4} maxLength={180} required placeholder="Briefly describe the issue" /></label>
              <SearchableSelect label="Category" name="support-category" value={category} onChange={(value) => setCategory(value as SupportCategory)} options={supportCategories.map((item) => ({ value: item, label: item[0].toUpperCase() + item.slice(1) }))} />
              <label>Details<textarea value={message} onChange={(event) => setMessage(event.target.value)} rows={6} maxLength={10000} required placeholder="What happened, and what outcome do you need?" /></label>
              <button className="button button-primary" type="submit" disabled={saving}>{saving ? <LoaderCircle size={15} className="auth-spinner" /> : <Send size={15} />} Submit request</button>
            </form>
          ) : details ? (
            <>
              <div className="support-customer-detail-head"><button className="back-link" onClick={() => { setSelectedId(""); setDetails(null); }}><ArrowLeft size={15} /> All requests</button><span className={`support-ticket-state ${details.status}`}>{ticketStatusLabels[details.status]}</span><h2>{details.subject}</h2><p>{details.category} · Opened {formatSupportDate(details.created_at)}</p></div>
              <div className="support-customer-conversation">
                {details.messages.map((item) => (
                  <article className={`support-customer-message ${item.system_role !== "none" ? "support" : ""}`} key={item.id}>
                    <div><strong>{item.author_name}</strong><time>{formatSupportDate(item.created_at)}</time></div><p>{item.message}</p>
                  </article>
                ))}
              </div>
              {details.status !== "closed" && <form className="support-customer-reply" onSubmit={(event) => void addReply(event)}>
                <label htmlFor="support-customer-reply">Add a reply</label>
                <textarea id="support-customer-reply" value={reply} onChange={(event) => setReply(event.target.value)} maxLength={10000} rows={3} placeholder="Share more details or answer the support team's question..." required />
                <button className="button button-primary" type="submit" disabled={saving || !reply.trim()}><Send size={14} /> Send reply</button>
              </form>}
              {details.status === "closed" && <p className="support-customer-closed"><Check size={15} /> This ticket is closed. Create a new request if you need more help.</p>}
            </>
          ) : (
            <div className="support-customer-empty"><span><LifeBuoy size={23} /></span><strong>Support for your workspace</strong><p>Open a request and our team will respond here. We&apos;ll email you when a reply is available.</p><div><Clock3 size={15} /> Current workspace: {tenantName}</div></div>
          )}
        </section>
      </div>
    </section>
  );
}
