"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  Check,
  ChevronRight,
  ClipboardList,
  CircleHelp,
  Clock3,
  Database,
  ExternalLink,
  LayoutDashboard,
  LogIn,
  LoaderCircle,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  ShieldX,
} from "lucide-react";
import { logoutAction } from "../actions/auth";
import type { PlatformOrganization } from "../lib/platform";

type Organization = PlatformOrganization;

const databaseReasons: Record<NonNullable<Organization["databaseReason"]>, string> = {
  not_configured: "Database not configured",
  database_shared: "Database is shared with another tenant",
  unreachable: "Database is unavailable",
  migrations_pending: "Tenant migrations are incomplete",
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-KE", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function PlatformAdminDashboard({
  userName,
  userEmail,
}: {
  userName: string;
  userEmail: string;
}) {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [busyTenant, setBusyTenant] = useState("");
  const [accessTarget, setAccessTarget] = useState<Organization | null>(null);
  const [accessBusy, setAccessBusy] = useState(false);
  const [accessError, setAccessError] = useState("");
  const [activeSection, setActiveSection] = useState("overview");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/platform/organizations", { cache: "no-store" });
      const result: Organization[] | { error?: string } = await response.json();
      if (!response.ok || !Array.isArray(result)) {
        throw new Error(!Array.isArray(result) ? result.error : "Organizations could not be loaded.");
      }
      setOrganizations(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Organizations could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const counts = useMemo(() => ({
    total: organizations.length,
    pending: organizations.filter((organization) => organization.status === "provisioning").length,
    active: organizations.filter((organization) => organization.status === "active").length,
    attention: organizations.filter((organization) => !organization.databaseReady).length,
  }), [organizations]);

  const filteredOrganizations = organizations.filter((organization) => {
    const normalizedSearch = search.trim().toLowerCase();
    const matchesSearch = !normalizedSearch
      || [organization.name, organization.slug, organization.ownerName, organization.ownerEmail]
        .some((value) => value?.toLowerCase().includes(normalizedSearch));
    const matchesStatus = statusFilter === "all" || organization.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  async function updateStatus(organization: Organization) {
    const status = organization.status === "active" ? "suspended" : "active";
    setBusyTenant(organization.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/platform/organizations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId: organization.id, status }),
      });
      const result: { error?: string; databaseEnvKey?: string; databaseReason?: string } = await response.json();
      if (!response.ok) {
        const detail = result.databaseEnvKey
          ? ` Configure ${result.databaseEnvKey} on the server and run npm run db:migrate before activation.`
          : "";
        throw new Error(`${result.error ?? "Organization could not be updated."}${detail}`);
      }
      setNotice(`${organization.name} ${status === "active" ? "is now active" : "has been suspended"}.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Organization could not be updated.");
    } finally {
      setBusyTenant("");
    }
  }

  async function enterOrganization() {
    if (!accessTarget) return;
    setAccessBusy(true);
    setAccessError("");
    try {
      const response = await fetch("/api/platform/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "enter", tenantSlug: accessTarget.slug }),
      });
      const result: { error?: string; redirectTo?: string } = await response.json();
      if (!response.ok || !result.redirectTo) {
        throw new Error(result.error ?? "Organization workspace access could not be started.");
      }
      window.location.assign(result.redirectTo);
    } catch (cause) {
      setAccessError(cause instanceof Error ? cause.message : "Organization workspace access could not be started.");
    } finally {
      setAccessBusy(false);
    }
  }

  return (
    <main className="platform-admin-page">
      <header className="platform-admin-header">
        <Link className="platform-brand" href="/platform-admin">
          <span className="platform-brand-mark"><PlatformMark /></span>
          <span><strong>Logistic360</strong><small>BY SILVA VALLEY TECHNOLOGIES</small></span>
        </Link>
        <div className="platform-admin-header-actions">
          <span className="platform-header-label"><ShieldCheck size={15} /> Platform administration</span>
          <div className="platform-admin-identity"><span className="platform-avatar">{userName.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span><span><strong>{userName}</strong><small>{userEmail}</small></span></div>
          <form action={logoutAction}><button className="platform-icon-button" type="submit" aria-label="Sign out"><LogOut size={17} /></button></form>
        </div>
      </header>

      <div className="platform-layout">
        <aside className="platform-sidebar">
          <span className="platform-sidebar-label">PLATFORM WORKSPACE</span>
          <nav className="platform-sidebar-nav" aria-label="Platform administration">
            <a className={activeSection === "overview" ? "active" : ""} href="#overview" onClick={() => setActiveSection("overview")}><LayoutDashboard size={17} /> Overview</a>
            <a className={activeSection === "organizations" ? "active" : ""} href="#organizations" onClick={() => setActiveSection("organizations")}><Building2 size={17} /> Organizations<span>{organizations.length}</span></a>
            <a className={activeSection === "onboarding" ? "active" : ""} href="#onboarding" onClick={() => setActiveSection("onboarding")}><ClipboardList size={17} /> Onboarding</a>
          </nav>
          <div className="platform-sidebar-note"><ShieldCheck size={17} /><strong>Tenant isolation</strong><span>Each organization uses its own database and access controls.</span></div>
        </aside>

        <div className="platform-admin-content">
          <nav className="platform-breadcrumb" aria-label="Breadcrumb"><span>Platform</span><ChevronRight size={13} /><strong>Overview</strong></nav>
          <section className="platform-welcome" id="overview">
            <div><span className="platform-eyebrow"><ShieldCheck size={15} /> PLATFORM CONTROL CENTER</span><h1>Courier organizations</h1><p>Review onboarding requests, provision isolated workspaces, and control tenant access.</p></div>
            <button className="platform-button platform-button-secondary" onClick={() => void refresh()} disabled={loading}><RefreshCw size={16} className={loading ? "platform-spin" : ""} /> Refresh</button>
          </section>

          <section className="platform-metrics" aria-label="Organization summary">
            <Metric icon={<Building2 size={18} />} label="Organizations" value={counts.total} detail="Registered on platform" />
            <Metric icon={<Clock3 size={18} />} label="Awaiting provisioning" value={counts.pending} detail="Need database setup and approval" />
            <Metric icon={<Check size={18} />} label="Active workspaces" value={counts.active} detail="Approved and accessible" />
            <Metric icon={<AlertTriangle size={18} />} label="Database attention" value={counts.attention} detail="Not yet ready for activation" />
          </section>

          <section className="platform-panel" id="organizations">
            <div className="platform-panel-heading">
              <div><h2>Organization registry</h2><p>Manage tenant status and open an active workspace with audited administrator access.</p></div>
              <span className="platform-live-pill"><i /> Live tenant registry</span>
            </div>
            <div className="platform-toolbar">
              <label className="platform-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, workspace, owner..." /></label>
              <select className="platform-select" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter organization status">
                <option value="all">All statuses</option>
                <option value="provisioning">Provisioning</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>

            {error && <div className="platform-message platform-message-error" role="alert"><AlertTriangle size={17} />{error}</div>}
            {notice && <div className="platform-message platform-message-success" role="status"><Check size={17} />{notice}</div>}

            <div className="platform-table-wrap">
              <table className="platform-table">
                <thead><tr><th>ORGANIZATION</th><th>OWNER</th><th>DATABASE READINESS</th><th>STATUS</th><th>REGISTERED</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {!loading && filteredOrganizations.map((organization) => (
                    <tr key={organization.id}>
                      <td><div className="platform-org-cell"><span className="platform-org-icon"><Building2 size={17} /></span><span><strong>{organization.name}</strong><small><Link href={`/${organization.slug}/login`}>/{organization.slug}</Link></small></span></div></td>
                      <td><span className="platform-owner">{organization.ownerName ?? "—"}</span><small className="platform-cell-sub">{organization.ownerEmail ?? "No owner account"}</small></td>
                      <td>
                        <span className={`platform-db-state ${organization.databaseReady ? "ready" : "waiting"}`}>
                          {organization.databaseReady ? <Check size={14} /> : <Database size={14} />}
                          {organization.databaseReady ? "Migrations ready" : databaseReasons[organization.databaseReason ?? "not_configured"]}
                        </span>
                        {!organization.databaseReady && <small className="platform-cell-sub">Set <code>{organization.databaseEnvKey}</code> on the server</small>}
                      </td>
                      <td><span className={`platform-status ${organization.status}`}><i />{organization.status === "provisioning" ? "Pending" : organization.status}</span></td>
                      <td><span className="platform-date">{formatDate(organization.createdAt)}</span></td>
                      <td><div className="platform-row-actions">
                        <button className="platform-button platform-button-secondary" disabled={organization.status !== "active" || !organization.databaseReady} onClick={() => { setAccessError(""); setAccessTarget(organization); }} title={organization.status !== "active" ? "Activate the organization before opening its workspace" : !organization.databaseReady ? "The dedicated database must be ready before access" : "Open with audited platform administrator access"}>
                          <LogIn size={14} /> Open as admin
                        </button>
                        <button className={`platform-button ${organization.status === "active" ? "platform-button-danger" : "platform-button-primary"}`} disabled={busyTenant === organization.id || (organization.status !== "active" && !organization.databaseReady)} onClick={() => void updateStatus(organization)} title={organization.status !== "active" && !organization.databaseReady ? "Configure and migrate the dedicated database before activation" : undefined}>
                          {busyTenant === organization.id ? <LoaderCircle size={15} className="platform-spin" /> : organization.status === "active" ? <ShieldX size={15} /> : <ShieldCheck size={15} />}
                          {busyTenant === organization.id ? "Saving" : organization.status === "active" ? "Suspend" : "Activate"}
                        </button>
                      </div></td>
                    </tr>
                  ))}
                  {!loading && filteredOrganizations.length === 0 && <tr><td className="platform-empty-cell" colSpan={6}><CircleHelp size={20} /><strong>No organizations found</strong><span>Try a different search or status filter.</span></td></tr>}
                  {loading && <tr><td className="platform-empty-cell" colSpan={6}><LoaderCircle size={21} className="platform-spin" /><strong>Loading organizations</strong><span>Checking tenant configuration and database migrations.</span></td></tr>}
                </tbody>
              </table>
            </div>
            <div className="platform-panel-footer"><span>Showing {filteredOrganizations.length} of {organizations.length} organizations</span><span><Database size={14} /> Tenant isolation enforced</span></div>
          </section>

          <aside className="platform-provisioning-note" id="onboarding">
            <span className="platform-provisioning-icon"><Database size={19} /></span>
            <div><strong>Provision new organizations securely</strong><p>Set the tenant&apos;s dedicated database URL on the server, then run <code>npm run db:migrate</code>. Activation stays disabled until every required tenant migration is verified.</p></div>
            <Link href="/register" target="_blank" rel="noreferrer">View signup form <ExternalLink size={14} /></Link>
          </aside>
        </div>
      </div>
      <footer className="platform-footer"><span>© {new Date().getFullYear()} Logistic360 · Silva Valley Technologies</span><span><ShieldCheck size={13} /> Platform administration</span></footer>
      {accessTarget && <div className="platform-modal-backdrop" onMouseDown={(event) => { if (!accessBusy && event.target === event.currentTarget) setAccessTarget(null); }}>
        <section className="platform-access-dialog" role="dialog" aria-modal="true" aria-labelledby="platform-access-title">
          <span className="platform-access-icon"><ShieldCheck size={21} /></span>
          <h2 id="platform-access-title">Open {accessTarget.name} as platform admin?</h2>
          <p>You will enter this active workspace with full administrator access. The access session is audited, and a persistent banner will let you return to Logistic360.</p>
          {accessError && <div className="platform-message platform-message-error" role="alert"><AlertTriangle size={16} />{accessError}</div>}
          <div className="platform-modal-actions">
            <button className="platform-button platform-button-secondary" disabled={accessBusy} onClick={() => setAccessTarget(null)}>Cancel</button>
            <button className="platform-button platform-button-primary" disabled={accessBusy} onClick={() => void enterOrganization()}>{accessBusy ? <LoaderCircle size={15} className="platform-spin" /> : <LogIn size={15} />}{accessBusy ? "Opening workspace" : "Continue as admin"}</button>
          </div>
        </section>
      </div>}
    </main>
  );
}

function Metric({ icon, label, value, detail }: { icon: ReactNode; label: string; value: number; detail: string }) {
  return <article className="platform-metric-card"><span className="platform-metric-icon">{icon}</span><span className="platform-metric-label">{label}</span><strong>{value}</strong><small>{detail}</small></article>;
}

function PlatformMark() {
  return <span aria-hidden="true">L</span>;
}
