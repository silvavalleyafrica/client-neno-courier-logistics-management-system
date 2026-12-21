"use client";

import { useMemo, useState } from "react";
import Link from "../lib/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  Clock3,
  CreditCard,
  Database,
  Download,
  LoaderCircle,
  Search,
  ShieldCheck,
  Settings2,
  Users,
} from "lucide-react";
import type { PlatformAuditEvent } from "../lib/platform";
import DataTable from "./data-table";

type Summary = {
  organizations: number;
  active_organizations: number;
  pending_organizations: number;
  suspended_organizations: number;
  platform_users: number;
  tenant_users: number;
  active_subscriptions: number;
  trial_subscriptions: number;
  recent_events: number;
  recentEvents: PlatformAuditEvent[];
};

type PlatformUser = {
  id: string;
  full_name: string;
  email: string;
  system_role: "super_admin" | "platform_support" | "none";
  status: "active" | "suspended";
  created_at: Date;
  tenant_count: number;
};

function formatDate(value: string | Date) {
  return new Intl.DateTimeFormat("en-KE", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatMoney(value: string | number | null) {
  if (value === null) return "—";
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    maximumFractionDigits: 0,
  }).format(Number(value));
}

function eventLabel(eventType: string) {
  return eventType
    .replaceAll(".", " ")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function PlatformOverviewView({ summary }: { summary: Summary }) {
  return (
    <div className="platform-admin-content">
      <nav className="platform-breadcrumb" aria-label="Breadcrumb"><span>Platform</span><span>/</span><strong>Overview</strong></nav>
      <section className="platform-welcome">
        <div><span className="platform-eyebrow"><Activity size={15} /> PLATFORM CONTROL CENTER</span><h1>Platform overview</h1><p>Monitor organization growth, onboarding readiness, user access, and subscription activity.</p></div>
        <Link className="platform-button platform-button-secondary" href="/platform-admin/organizations"><Building2 size={15} /> Manage organizations</Link>
      </section>

      <section className="platform-metrics" aria-label="Platform metrics">
        <OverviewMetric href="/platform-admin/organizations" icon={<Building2 size={18} />} label="Organizations" value={summary.organizations} detail={`${summary.active_organizations} active · ${summary.suspended_organizations} suspended`} />
        <OverviewMetric href="/platform-admin/onboarding" icon={<Clock3 size={18} />} label="Awaiting onboarding" value={summary.pending_organizations} detail="Pending database review and approval" />
        <OverviewMetric href="/platform-admin/billing" icon={<CreditCard size={18} />} label="Subscriptions" value={summary.active_subscriptions + summary.trial_subscriptions} detail={`${summary.active_subscriptions} active · ${summary.trial_subscriptions} trial`} />
        <OverviewMetric href="/platform-admin/users" icon={<Users size={18} />} label="Platform operators" value={summary.platform_users} detail={`${summary.tenant_users} organization accounts`} />
      </section>

      <section className="platform-dashboard-grid">
        <article className="platform-panel">
          <div className="platform-panel-heading">
            <div><h2>Recent platform activity</h2><p>{summary.recent_events} events recorded in the last 24 hours</p></div>
            <Link className="platform-inline-link" href="/platform-admin/audit-log">Full audit log <ArrowRight size={14} /></Link>
          </div>
          <div className="platform-activity-list">
            {summary.recentEvents.map((event) => (
              <div className="platform-activity-row" key={event.id}>
                <span className="platform-activity-icon"><ShieldCheck size={15} /></span>
                <div><strong>{eventLabel(event.eventType)}</strong><small>{event.actorName ?? "System"}{event.tenantName ? ` · ${event.tenantName}` : ""}</small></div>
                <time dateTime={event.createdAt}>{formatDate(event.createdAt)}</time>
              </div>
            ))}
            {summary.recentEvents.length === 0 && <div className="platform-empty-state"><Activity size={20} /><strong>No activity recorded yet</strong><span>Platform actions will appear here as they happen.</span></div>}
          </div>
        </article>
        <article className="platform-health-card">
          <span className="platform-health-icon"><Database size={19} /></span>
          <span className="platform-eyebrow">TENANT ISOLATION</span>
          <h2>Dedicated workspace databases</h2>
          <p>Every active organization is routed to its own configured database. Readiness is checked before activation or platform-admin access.</p>
          <div className="platform-health-stat"><Check size={15} /><strong>{summary.active_organizations} active tenant{summary.active_organizations === 1 ? "" : "s"}</strong></div>
          <Link className="platform-button platform-button-secondary" href="/platform-admin/organizations">Review database readiness <ArrowRight size={14} /></Link>
        </article>
      </section>
    </div>
  );
}

function OverviewMetric({
  href,
  icon,
  label,
  value,
  detail,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  value: number;
  detail: string;
}) {
  return (
    <Link className="platform-metric-card platform-metric-link" href={href}>
      <span className="platform-metric-icon">{icon}</span><span className="platform-metric-label">{label}</span>
      <strong>{value}</strong><small>{detail}</small><span className="platform-metric-link-label">Open details <ArrowRight size={13} /></span>
    </Link>
  );
}

export function PlatformAuditLogView({ events }: { events: PlatformAuditEvent[] }) {
  const [query, setQuery] = useState("");
  const [eventType, setEventType] = useState("all");
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const eventTypes = useMemo(
    () => Array.from(new Set(events.map((event) => event.eventType))).sort(),
    [events],
  );
  const filteredEvents = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return events.filter((event) => {
      const matchesType = eventType === "all" || event.eventType === eventType;
      const searchable = [
        event.eventType,
        eventLabel(event.eventType),
        event.actorName,
        event.actorEmail,
        event.tenantName,
        event.entityType,
        event.entityId,
        ...Object.entries(event.details ?? {}).map(([key, value]) => `${key} ${String(value)}`),
      ].filter(Boolean).join(" ").toLowerCase();
      return matchesType && (!needle || searchable.includes(needle));
    });
  }, [eventType, events, query]);
  const pageCount = Math.max(1, Math.ceil(filteredEvents.length / pageSize));
  const visiblePage = Math.min(currentPage, pageCount);
  const pageEvents = filteredEvents.slice((visiblePage - 1) * pageSize, visiblePage * pageSize);

  function clearFilters() {
    setQuery("");
    setEventType("all");
    setCurrentPage(1);
  }

  function exportEvents() {
    const columns = ["Event", "Actor", "Actor email", "Organization", "Entity", "Entity ID", "Date & time", "Details"];
    const rows = filteredEvents.map((event) => [
      event.eventType,
      event.actorName ?? "System",
      event.actorEmail ?? "",
      event.tenantName ?? "Platform-wide",
      event.entityType ?? "",
      event.entityId ?? "",
      formatDate(event.createdAt),
      Object.entries(event.details ?? {}).map(([key, value]) => `${key}: ${String(value)}`).join(" · "),
    ]);
    const csvValue = (value: string) => `"${value.replaceAll('"', '""')}"`;
    const csv = [columns, ...rows].map((row) => row.map(csvValue).join(",")).join("\r\n");
    const href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = href;
    link.download = "platform-audit-events.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  return (
    <div className="platform-admin-content">
      <nav className="platform-breadcrumb" aria-label="Breadcrumb"><span>Platform</span><span>/</span><strong>Audit log</strong></nav>
      <section className="platform-welcome">
        <div><span className="platform-eyebrow"><ShieldCheck size={15} /> SECURITY & COMPLIANCE</span><h1>Platform audit log</h1><p>Review administrative access and organization lifecycle events recorded in the master database.</p></div>
        <span className="platform-live-pill"><i /> Latest {events.length} events</span>
      </section>
      <section className="platform-panel platform-audit-panel">
        <div className="platform-panel-heading"><div><h2>Administrative activity</h2><p>Newest events first · Audit records are retained in the platform database.</p></div></div>
        <DataTable
          ariaLabel="Platform audit events"
          scrollClassName="platform-table-wrap"
          tableClassName="platform-table platform-audit-table"
          toolbar={<div className="platform-audit-toolbar">
            <label className="platform-audit-search">
              <Search size={16} aria-hidden="true" />
              <input
                aria-label="Search audit events"
                placeholder="Search events, actors or organizations"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setCurrentPage(1);
                }}
              />
            </label>
            <div className="platform-audit-controls">
              <label className="platform-audit-filter">
                <span>Event type</span>
                <select
                  aria-label="Filter audit events by type"
                  value={eventType}
                  onChange={(event) => {
                    setEventType(event.target.value);
                    setCurrentPage(1);
                  }}
                >
                  <option value="all">All event types</option>
                  {eventTypes.map((type) => <option key={type} value={type}>{eventLabel(type)}</option>)}
                </select>
              </label>
              <button className="platform-button platform-button-secondary" onClick={exportEvents} disabled={filteredEvents.length === 0} type="button">
                <Download size={14} /> Export CSV
              </button>
              <button className="platform-button platform-button-secondary" onClick={clearFilters} disabled={!query && eventType === "all"} type="button">
                Clear filters
              </button>
            </div>
          </div>}
          footer={<div className="platform-audit-pagination">
            <span>Showing {filteredEvents.length ? (visiblePage - 1) * pageSize + 1 : 0}–{Math.min(visiblePage * pageSize, filteredEvents.length)} of {filteredEvents.length} filtered events · {events.length} total</span>
            <div>
              <label>
                <span className="sr-only">Rows per page</span>
                <select aria-label="Audit events per page" value={pageSize} onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setCurrentPage(1);
                }}>
                  {[10, 25, 50].map((size) => <option key={size} value={size}>{size} rows</option>)}
                </select>
              </label>
              <button className="platform-button platform-button-secondary" disabled={visiblePage === 1} onClick={() => setCurrentPage(visiblePage - 1)} type="button">Previous</button>
              <span>{visiblePage} / {pageCount}</span>
              <button className="platform-button platform-button-secondary" disabled={visiblePage === pageCount} onClick={() => setCurrentPage(visiblePage + 1)} type="button">Next</button>
            </div>
          </div>}
        >
            <thead><tr><th>EVENT</th><th>ACTOR</th><th>ORGANIZATION</th><th>ENTITY</th><th>DATE & TIME</th><th>DETAILS</th></tr></thead>
            <tbody>
              {pageEvents.map((event) => (
                <tr key={event.id}>
                  <td><span className="platform-audit-event" title={eventLabel(event.eventType)}><ShieldCheck size={14} /><span>{eventLabel(event.eventType)}</span></span></td>
                  <td><span className="platform-owner">{event.actorName ?? "System"}</span><small className="platform-cell-sub">{event.actorEmail ?? "Automated event"}</small></td>
                  <td>{event.tenantName ?? "Platform-wide"}</td>
                  <td>{event.entityType ? `${event.entityType}${event.entityId ? ` · ${event.entityId.slice(0, 8)}` : ""}` : "—"}</td>
                  <td><span className="platform-date">{formatDate(event.createdAt)}</span></td>
                  <td><code className="platform-json-summary">{Object.keys(event.details ?? {}).length ? Object.entries(event.details).map(([key, value]) => `${key}: ${String(value)}`).join(" · ") : "No additional details"}</code></td>
                </tr>
              ))}
              {filteredEvents.length === 0 && <tr><td className="platform-empty-cell" colSpan={6}><Activity size={20} /><strong>{events.length === 0 ? "No audit events yet" : "No matching audit events"}</strong><span>{events.length === 0 ? "Platform actions will be listed here." : "Try another search or event type."}</span></td></tr>}
            </tbody>
        </DataTable>
        <div className="platform-panel-footer"><span>Events are ordered newest first</span><span><ShieldCheck size={14} /> Master database audit trail</span></div>
      </section>
    </div>
  );
}

export function PlatformBillingView({
  plans,
  subscriptions,
}: {
  plans: Array<{ id: string; plan_key: string; name: string; monthly_price_kes: string; limits: Record<string, unknown>; is_active: boolean }>;
  subscriptions: Array<{ tenant_id: string; tenant_name: string; tenant_public_id: string; subscription_status: string | null; started_at: Date | null; current_period_end: Date | null; plan_name: string | null; monthly_price_kes: string | null }>;
}) {
  const activePlans = plans.filter((plan) => plan.is_active).length;
  const assignedSubscriptions = subscriptions.filter((subscription) => subscription.subscription_status !== null).length;
  return (
    <div className="platform-admin-content">
      <nav className="platform-breadcrumb" aria-label="Breadcrumb"><span>Platform</span><span>/</span><strong>Plans & subscriptions</strong></nav>
      <section className="platform-welcome">
        <div><span className="platform-eyebrow"><CreditCard size={15} /> COMMERCIAL MANAGEMENT</span><h1>Plans & subscriptions</h1><p>Review platform plan definitions and each courier organization&apos;s current subscription record.</p></div>
      </section>
      <section className="platform-metrics" aria-label="Subscription summary">
        <Metric label="Plan catalog" value={plans.length} detail={`${activePlans} active plans`} />
        <Metric label="Organizations assigned" value={assignedSubscriptions} detail={`of ${subscriptions.length} registered organizations`} />
        <Metric label="Trial subscriptions" value={subscriptions.filter((item) => item.subscription_status === "trial").length} detail="Current trial status" />
        <Metric label="Past due" value={subscriptions.filter((item) => item.subscription_status === "past_due").length} detail="Requires billing follow-up" />
      </section>
      <section className="platform-panel">
        <div className="platform-panel-heading"><div><h2>Available plans</h2><p>Configured Cargo360 plan catalog and service limits.</p></div></div>
        <DataTable ariaLabel="Available plans" scrollClassName="platform-table-wrap" tableClassName="platform-table">
            <thead><tr><th>PLAN</th><th>PLAN KEY</th><th>MONTHLY PRICE</th><th>LIMITS</th><th>STATUS</th></tr></thead>
            <tbody>
              {plans.map((plan) => (
                <tr key={plan.id}>
                  <td><span className="platform-owner">{plan.name}</span></td>
                  <td><code>{plan.plan_key}</code></td>
                  <td>{formatMoney(plan.monthly_price_kes)} / month</td>
                  <td><code className="platform-json-summary">{Object.keys(plan.limits ?? {}).length ? Object.entries(plan.limits).map(([key, value]) => `${key}: ${String(value)}`).join(" · ") : "No limits configured"}</code></td>
                  <td><span className={`platform-status ${plan.is_active ? "active" : "suspended"}`}><i />{plan.is_active ? "Active" : "Inactive"}</span></td>
                </tr>
              ))}
              {plans.length === 0 && <tr><td className="platform-empty-cell" colSpan={5}><CreditCard size={20} /><strong>No plans configured</strong><span>Add plan records to the master platform database to begin subscription assignment.</span></td></tr>}
            </tbody>
        </DataTable>
      </section>
      <section className="platform-panel platform-secondary-panel">
        <div className="platform-panel-heading"><div><h2>Organization subscriptions</h2><p>Subscription state is managed per tenant in the platform database.</p></div></div>
        <DataTable ariaLabel="Organization subscriptions" scrollClassName="platform-table-wrap" tableClassName="platform-table">
            <thead><tr><th>ORGANIZATION</th><th>PLAN</th><th>STATUS</th><th>STARTED</th><th>PERIOD ENDS</th><th>MONTHLY PRICE</th></tr></thead>
            <tbody>
              {subscriptions.map((subscription) => (
                <tr key={subscription.tenant_id}>
                  <td><Link className="platform-org-link" href={`/platform-admin/organizations`}>{subscription.tenant_name}<small>/{subscription.tenant_public_id}</small></Link></td>
                  <td>{subscription.plan_name ?? "Unassigned"}</td>
                  <td>{subscription.subscription_status
                    ? <span className={`platform-status ${subscription.subscription_status}`}><i />{subscription.subscription_status.replace("_", " ")}</span>
                    : <span className="platform-db-state waiting">No subscription</span>}</td>
                  <td>{subscription.started_at ? formatDate(subscription.started_at) : "—"}</td>
                  <td>{subscription.current_period_end ? formatDate(subscription.current_period_end) : "—"}</td>
                  <td>{formatMoney(subscription.monthly_price_kes)}</td>
                </tr>
              ))}
              {subscriptions.length === 0 && <tr><td className="platform-empty-cell" colSpan={6}><Building2 size={20} /><strong>No organizations are registered</strong></td></tr>}
            </tbody>
        </DataTable>
        <div className="platform-panel-footer"><span>Billing records provide administrative visibility; no payment collection is configured.</span><span><Database size={14} /> Master database</span></div>
      </section>
    </div>
  );
}

export function PlatformUserTable({
  users,
  currentUserId,
}: {
  users: PlatformUser[];
  currentUserId: string;
}) {
  const [userRows, setUserRows] = useState(users);
  const [query, setQuery] = useState("");
  const [busyUser, setBusyUser] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const filteredUsers = useMemo(() => {
    const term = query.trim().toLowerCase();
    return userRows.filter((user) => !term || [user.full_name, user.email, user.system_role, user.status]
      .some((value) => value.toLowerCase().includes(term)));
  }, [userRows, query]);

  async function changeStatus(user: PlatformUser) {
    const status = user.status === "active" ? "suspended" : "active";
    setBusyUser(user.id);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/platform/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const result: { error?: string } = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Platform user could not be updated.");
      setUserRows((current) => current.map((row) => row.id === user.id ? { ...row, status } : row));
      setMessage(`${user.full_name} is now ${status}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Platform user could not be updated.");
    } finally {
      setBusyUser("");
    }
  }

  return (
    <section className="platform-panel">
      <div className="platform-panel-heading"><div><h2>Platform and organization accounts</h2><p>Manage sign-in eligibility. Suspending an account revokes its active sessions.</p></div><span className="platform-live-pill"><Users size={14} /> {userRows.length} accounts</span></div>
      <div className="platform-toolbar"><label className="platform-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, email or role..." /></label></div>
      {message && <div className="platform-message platform-message-success" role="status"><Check size={17} />{message}</div>}
      {error && <div className="platform-message platform-message-error" role="alert"><AlertTriangle size={17} />{error}</div>}
      <DataTable ariaLabel="Platform and organization accounts" scrollClassName="platform-table-wrap" tableClassName="platform-table">
          <thead><tr><th>USER</th><th>SYSTEM ROLE</th><th>ORGANIZATIONS</th><th>STATUS</th><th>CREATED</th><th>ACTION</th></tr></thead>
          <tbody>
            {filteredUsers.map((user) => (
              <tr key={user.id}>
                <td><span className="platform-owner">{user.full_name}</span><small className="platform-cell-sub">{user.email}</small></td>
                <td><span className={`platform-role-pill ${user.system_role}`}>{user.system_role.replace("_", " ")}</span></td>
                <td>{user.tenant_count}</td>
                <td><span className={`platform-status ${user.status}`}><i />{user.status}</span></td>
                <td>{formatDate(user.created_at)}</td>
                <td><button className={`platform-button ${user.status === "active" ? "platform-button-danger" : "platform-button-primary"}`} disabled={busyUser === user.id || (user.id === currentUserId && user.status === "active")} title={user.id === currentUserId ? "You cannot suspend your own account" : undefined} onClick={() => void changeStatus(user)}>
                  {busyUser === user.id && <LoaderCircle size={14} className="platform-spin" />}
                  {busyUser === user.id ? "Saving" : user.status === "active" ? "Suspend access" : "Restore access"}
                </button></td>
              </tr>
            ))}
            {filteredUsers.length === 0 && <tr><td className="platform-empty-cell" colSpan={6}><Users size={20} /><strong>No matching users</strong><span>Try a different search.</span></td></tr>}
          </tbody>
      </DataTable>
      <div className="platform-panel-footer"><span>Showing {filteredUsers.length} of {userRows.length} platform accounts</span><span><ShieldCheck size={14} /> The last active super administrator is protected</span></div>
    </section>
  );
}

export function PlatformSettingsView({
  settings,
}: {
  settings: Array<{ setting_key: string; setting_value: unknown; updated_at: Date }>;
}) {
  return (
    <div className="platform-admin-content">
      <nav className="platform-breadcrumb" aria-label="Breadcrumb"><span>Platform</span><span>/</span><strong>Platform settings</strong></nav>
      <section className="platform-welcome">
        <div><span className="platform-eyebrow"><Database size={15} /> PLATFORM CONFIGURATION</span><h1>Platform settings</h1><p>Inspect shared Cargo360 settings and tenant provisioning requirements.</p></div>
      </section>
      <section className="platform-settings-grid">
        <article className="platform-panel">
          <div className="platform-panel-heading"><div><h2>Shared platform settings</h2><p>Settings are stored in the platform master database.</p></div></div>
          <div className="platform-settings-list">
            {settings.map((setting) => (
              <div className="platform-setting-row" key={setting.setting_key}>
                <div><strong>{setting.setting_key.replaceAll("_", " ")}</strong><small>Updated {formatDate(setting.updated_at)}</small></div>
                <span className="platform-setting-value">{setting.setting_value === null ? "Empty" : `${typeof setting.setting_value} value stored`}</span>
              </div>
            ))}
            {settings.length === 0 && <div className="platform-empty-state"><Settings2 size={20} /><strong>No shared settings stored</strong><span>Platform-wide operational configuration is currently managed through server environment variables.</span></div>}
          </div>
        </article>
        <article className="platform-panel">
          <div className="platform-panel-heading"><div><h2>Tenant provisioning</h2><p>Database connection strings are server-managed and must never be collected from public forms.</p></div></div>
          <div className="platform-config-checklist">
            <div><Check size={16} /><span><strong>Master database</strong><small>Platform users, tenants, subscriptions and audit events</small></span></div>
            <div><Check size={16} /><span><strong>Dedicated tenant database</strong><small>Required for every organization before activation</small></span></div>
            <div><Check size={16} /><span><strong>Migration readiness check</strong><small>Workspace access stays disabled until migrations are verified</small></span></div>
          </div>
          <Link className="platform-button platform-button-secondary" href="/platform-admin/organizations">Review organization readiness <ArrowRight size={14} /></Link>
        </article>
      </section>
      <aside className="platform-provisioning-note">
        <span className="platform-provisioning-icon"><AlertTriangle size={19} /></span>
        <div><strong>Protect server configuration</strong><p>Configure database URLs and secrets in the deployment environment. Do not store credentials in platform settings or expose them through the admin interface.</p></div>
      </aside>
    </div>
  );
}

function Metric({ label, value, detail }: { label: string; value: number; detail: string }) {
  return <article className="platform-metric-card"><span className="platform-metric-label">{label}</span><strong>{value}</strong><small>{detail}</small></article>;
}

