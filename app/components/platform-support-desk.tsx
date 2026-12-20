"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Clock3,
  LifeBuoy,
  LoaderCircle,
  MessageSquareText,
  Search,
  Send,
  ShieldCheck,
} from "lucide-react";
import {
  supportPriorities,
  supportStatuses,
  type SupportPriority,
  type SupportStatus,
} from "../data/support";
import { SearchableSelect } from "./shipment-create-modal";

type SupportAgent = { id: string; full_name: string; email: string; system_role: string };
type Ticket = {
  id: string;
  subject: string;
  category: string;
  priority: SupportPriority;
  status: SupportStatus;
  updated_at: string;
  tenant_id: string;
  tenant_name: string;
  tenant_public_id: string;
  requester_id: string;
  requester_name: string;
  requester_email: string;
  assignee_name: string | null;
  latest_message: string;
};
type TicketDetails = Ticket & {
  assigned_to_user_id: string | null;
  messages: Array<{
    id: string;
    message: string;
    is_internal: boolean;
    created_at: string;
    author_name: string;
    system_role: string;
  }>;
};

const statusLabels: Record<SupportStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  awaiting_customer: "Awaiting customer",
  resolved: "Resolved",
  closed: "Closed",
};

function formatTime(value: string) {
  return new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

async function responseJson<T>(response: Response) {
  const result = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(result.error ?? "The support request failed.");
  return result;
}

export function PlatformSupportDesk({ agents }: { agents: SupportAgent[] }) {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [details, setDetails] = useState<TicketDetails | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | SupportStatus>("all");
  const [search, setSearch] = useState("");
  const [nextStatus, setNextStatus] = useState<SupportStatus>("open");
  const [nextPriority, setNextPriority] = useState<SupportPriority>("normal");
  const [assigneeId, setAssigneeId] = useState("");
  const [reply, setReply] = useState("");
  const [internalNote, setInternalNote] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/platform/support/tickets?status=all", { cache: "no-store" });
      const result = await responseJson<Ticket[]>(response);
      setTickets(result);
      if (selectedId && !result.some((ticket) => ticket.id === selectedId)) {
        setSelectedId("");
        setDetails(null);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Support queue could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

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
    fetch(`/api/platform/support/tickets/${selectedId}`, { cache: "no-store" })
      .then(responseJson<TicketDetails>)
      .then((ticket) => {
        if (!active) return;
        setDetails(ticket);
        setNextStatus(ticket.status);
        setNextPriority(ticket.priority);
        setAssigneeId(ticket.assigned_to_user_id ?? "");
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Ticket details could not be loaded.");
      });
    return () => { active = false; };
  }, [selectedId]);

  const visibleTickets = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tickets.filter((ticket) => (statusFilter === "all" || ticket.status === statusFilter) && (!term || [
      ticket.subject,
      ticket.tenant_name,
      ticket.requester_name,
      ticket.requester_email,
      ticket.id,
    ].some((value) => value.toLowerCase().includes(term))));
  }, [tickets, search, statusFilter]);

  async function saveTicket() {
    if (!details) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await responseJson(await fetch(`/api/platform/support/tickets/${details.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus, priority: nextPriority, assigneeId: assigneeId || null }),
      }));
      setNotice("Ticket assignment and status saved.");
      await refresh();
      const updated = await fetch(`/api/platform/support/tickets/${details.id}`, { cache: "no-store" });
      setDetails(await responseJson<TicketDetails>(updated));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ticket could not be updated.");
    } finally {
      setSaving(false);
    }
  }

  async function sendReply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!details || !reply.trim()) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await responseJson<{ emailSent: boolean | null }>(await fetch(`/api/platform/support/tickets/${details.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reply, internal: internalNote }),
      }));
      setReply("");
      setNotice(internalNote
        ? "Internal note added."
        : result.emailSent ? "Reply sent and the requester was emailed." : "Reply saved, but notification email could not be delivered.");
      const [ticketResponse] = await Promise.all([
        fetch(`/api/platform/support/tickets/${details.id}`, { cache: "no-store" }),
        refresh(),
      ]);
      setDetails(await responseJson<TicketDetails>(ticketResponse));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Reply could not be sent.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="platform-admin-content platform-support-page">
      <nav className="platform-breadcrumb" aria-label="Breadcrumb"><span>Platform</span><span>/</span><strong>Support tickets</strong></nav>
      <section className="platform-welcome">
        <div>
          <span className="platform-eyebrow"><LifeBuoy size={15} /> CUSTOMER OPERATIONS</span>
          <h1>Support desk</h1>
          <p>Coordinate organization requests, prioritize issues, and keep every response in one auditable thread.</p>
        </div>
        <button className="platform-button platform-button-secondary" onClick={() => void refresh()} disabled={loading}>
          <LoaderCircle size={15} className={loading ? "platform-spin" : ""} /> Refresh queue
        </button>
      </section>

      <section className="platform-support-metrics" aria-label="Support queue summary">
        {supportStatuses.slice(0, 4).map((status) => (
          <button className={`platform-support-metric ${statusFilter === status ? "selected" : ""}`} key={status} onClick={() => setStatusFilter(status)}>
            <span>{statusLabels[status]}</span><strong>{tickets.filter((ticket) => ticket.status === status).length}</strong>
          </button>
        ))}
      </section>

      {error && <div className="platform-message platform-message-error" role="alert"><AlertTriangle size={16} />{error}</div>}
      {notice && <div className="platform-message platform-message-success" role="status"><Check size={16} />{notice}</div>}

      <section className="platform-support-workspace">
        <article className="platform-panel platform-support-queue">
          <div className="platform-panel-heading">
            <div><h2>Organization requests</h2><p>{tickets.length} tickets · Updated queue first</p></div>
            <SearchableSelect className="platform-select" hideLabel label="Filter support tickets" name="support-ticket-filter" value={statusFilter} onChange={(value) => setStatusFilter(value as "all" | SupportStatus)} options={[{ value: "all", label: "All statuses" }, ...supportStatuses.map((status) => ({ value: status, label: statusLabels[status] }))]} />
          </div>
          <label className="platform-search platform-support-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search subject, organization, requester..." /></label>
          <div className="platform-support-ticket-list">
            {visibleTickets.map((ticket) => (
              <button className={`platform-support-ticket ${ticket.id === selectedId ? "selected" : ""}`} key={ticket.id} onClick={() => { setSelectedId(ticket.id); setNotice(""); }}>
                <span className={`platform-support-priority ${ticket.priority}`}>{ticket.priority}</span>
                <span className="platform-support-ticket-copy">
                  <strong>{ticket.subject}</strong>
                  <small>{ticket.tenant_name} · {ticket.requester_name}</small>
                  <span>{ticket.latest_message}</span>
                </span>
                <span className="platform-support-ticket-meta"><span className={`platform-status ${ticket.status}`}><i />{statusLabels[ticket.status]}</span><small>{formatTime(ticket.updated_at)}</small></span>
              </button>
            ))}
            {!loading && visibleTickets.length === 0 && <div className="platform-empty-state"><MessageSquareText size={22} /><strong>No support tickets in this view</strong><span>Requests submitted by organizations will appear here.</span></div>}
            {loading && <div className="platform-empty-state"><LoaderCircle size={21} className="platform-spin" /><strong>Loading support queue</strong><span>Fetching the latest organization requests.</span></div>}
          </div>
        </article>

        <article className="platform-panel platform-support-detail">
          {details ? (
            <>
              <div className="platform-panel-heading platform-support-detail-heading">
                <div><span className="platform-eyebrow">{details.category.toUpperCase()} · {details.id.slice(0, 8)}</span><h2>{details.subject}</h2><p>{details.tenant_name} · {details.requester_name} · {details.requester_email}</p></div>
                <a className="platform-icon-button platform-support-open-link" href={`/${details.tenant_public_id}/support-tickets?ticketId=${details.id}`} target="_blank" rel="noreferrer" aria-label="Open organization support view"><ArrowUpRight size={16} /></a>
              </div>
              <div className="platform-support-controls">
                <SearchableSelect className="platform-select" label="Status" name="support-status" value={nextStatus} onChange={(value) => setNextStatus(value as SupportStatus)} options={supportStatuses.map((status) => ({ value: status, label: statusLabels[status] }))} />
                <SearchableSelect className="platform-select" label="Priority" name="support-priority" value={nextPriority} onChange={(value) => setNextPriority(value as SupportPriority)} options={supportPriorities.map((priority) => ({ value: priority, label: priority }))} />
                <SearchableSelect className="platform-select" label="Assigned to" name="support-assignee" value={assigneeId} onChange={setAssigneeId} options={[{ value: "", label: "Unassigned" }, ...agents.map((agent) => ({ value: agent.id, label: agent.full_name }))]} />
                <button className="platform-button platform-button-primary" onClick={() => void saveTicket()} disabled={saving}>{saving ? <LoaderCircle size={14} className="platform-spin" /> : <Check size={14} />} Save ticket</button>
              </div>
              <div className="platform-support-conversation">
                {details.messages.map((message) => (
                  <div className={`platform-support-message ${message.is_internal ? "internal" : ""}`} key={message.id}>
                    <div><strong>{message.author_name}</strong><span>{message.is_internal ? "Internal note" : message.system_role === "none" ? "Organization" : "Cargo360 support"} · {formatTime(message.created_at)}</span></div>
                    <p>{message.message}</p>
                  </div>
                ))}
              </div>
              <form className="platform-support-reply" onSubmit={(event) => void sendReply(event)}>
                <label htmlFor="support-reply">{internalNote ? "Internal note" : "Reply to requester"}</label>
                <textarea id="support-reply" value={reply} onChange={(event) => setReply(event.target.value)} maxLength={10000} rows={4} placeholder="Write a clear update or resolution..." required />
                <div><label className="platform-support-internal"><input type="checkbox" checked={internalNote} onChange={(event) => setInternalNote(event.target.checked)} /> Internal note (not emailed)</label><button className="platform-button platform-button-primary" type="submit" disabled={saving || !reply.trim()}><Send size={14} />{internalNote ? "Add note" : "Send reply"}</button></div>
              </form>
            </>
          ) : (
            <div className="platform-support-empty">
              <span><LifeBuoy size={24} /></span>
              <strong>Select a support request</strong>
              <p>Ticket details, status controls, assignment, internal notes, and customer replies will appear here.</p>
              <div><Clock3 size={15} /> Set clear owners and next steps for every request.</div>
              <div><ShieldCheck size={15} /> Internal notes stay private to Cargo360 support.</div>
            </div>
          )}
        </article>
      </section>
    </div>
  );
}
