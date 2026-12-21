"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "../lib/navigation";
import {
  AlertTriangle,
  Building2,
  Check,
  CircleHelp,
  Database,
  ExternalLink,
  LoaderCircle,
  LogIn,
  RefreshCw,
  Search,
  ShieldCheck,
  ShieldX,
} from "lucide-react";
import type { PlatformOrganization } from "../lib/platform";
import { SearchableSelect } from "./shipment-create-modal";
import ModalShell from "./modal-shell";
import DataTable from "./data-table";

type Organization = PlatformOrganization;
type RegistryView = "organizations" | "onboarding";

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

export function PlatformOrganizationRegistry({ view = "organizations" }: { view?: RegistryView }) {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(view === "onboarding" ? "provisioning" : "all");
  const [loading, setLoading] = useState(true);
  const [busyTenant, setBusyTenant] = useState("");
  const [accessTarget, setAccessTarget] = useState<Organization | null>(null);
  const [accessBusy, setAccessBusy] = useState(false);
  const [accessError, setAccessError] = useState("");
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

  const filteredOrganizations = useMemo(() => organizations.filter((organization) => {
    const normalizedSearch = search.trim().toLowerCase();
    const matchesSearch = !normalizedSearch
      || [organization.name, organization.slug, organization.ownerName, organization.ownerEmail]
        .some((value) => value?.toLowerCase().includes(normalizedSearch));
    const matchesStatus = statusFilter === "all" || organization.status === statusFilter;
    return matchesSearch && matchesStatus;
  }), [organizations, search, statusFilter]);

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
      const result: { error?: string; databaseEnvKey?: string } = await response.json();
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
        body: JSON.stringify({ action: "enter", tenantPublicId: accessTarget.publicId }),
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

  const isOnboarding = view === "onboarding";

  return (
    <div className="platform-admin-content">
      <nav className="platform-breadcrumb" aria-label="Breadcrumb"><span>Platform</span><span>/</span><strong>{isOnboarding ? "Onboarding" : "Organizations"}</strong></nav>
      <section className="platform-welcome">
        <div>
          <span className="platform-eyebrow"><Building2 size={15} /> {isOnboarding ? "ORGANIZATION ONBOARDING" : "TENANT MANAGEMENT"}</span>
          <h1>{isOnboarding ? "Onboarding queue" : "Organizations"}</h1>
          <p>{isOnboarding
            ? "Review new courier registrations, validate tenant database readiness, and activate eligible workspaces."
            : "Manage every courier organization, tenant database, service status, and administrator access."}</p>
        </div>
        <button className="platform-button platform-button-secondary" onClick={() => void refresh()} disabled={loading}>
          <RefreshCw size={16} className={loading ? "platform-spin" : ""} /> Refresh
        </button>
      </section>

      <section className="platform-panel">
        <div className="platform-panel-heading">
          <div>
            <h2>{isOnboarding ? "Pending organization requests" : "Organization registry"}</h2>
            <p>{isOnboarding
              ? "Only pending onboarding requests are shown. Activation is enabled only after database migrations pass."
              : "Each organization is isolated in its own PostgreSQL database."}</p>
          </div>
          <span className="platform-live-pill"><i /> {isOnboarding ? "Onboarding queue" : "Live tenant registry"}</span>
        </div>
        <div className="platform-toolbar">
          <label className="platform-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, workspace, owner..." /></label>
          {!isOnboarding && <SearchableSelect className="platform-select" hideLabel label="Filter organization status" name="organization-status-filter" value={statusFilter} onChange={setStatusFilter} options={["all", "provisioning", "active", "suspended"].map((status) => ({ value: status, label: status === "all" ? "All statuses" : status.charAt(0).toUpperCase() + status.slice(1) }))} />}
        </div>

        {error && <div className="platform-message platform-message-error" role="alert"><AlertTriangle size={17} />{error}</div>}
        {notice && <div className="platform-message platform-message-success" role="status"><Check size={17} />{notice}</div>}

        <DataTable ariaLabel="Organization registry" scrollClassName="platform-table-wrap" tableClassName="platform-table">
            <thead><tr><th>ORGANIZATION</th><th>OWNER</th><th>DATABASE READINESS</th><th>STATUS</th><th>REGISTERED</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {!loading && filteredOrganizations.map((organization) => (
                <tr key={organization.id}>
                  <td><div className="platform-org-cell"><span className="platform-org-icon"><Building2 size={17} /></span><span><strong>{organization.name}</strong><small><Link href={`/${organization.publicId}/login`}>/{organization.publicId}</Link></small></span></div></td>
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
              {!loading && filteredOrganizations.length === 0 && <tr><td className="platform-empty-cell" colSpan={6}><CircleHelp size={20} /><strong>{isOnboarding ? "No pending requests" : "No organizations found"}</strong><span>{isOnboarding ? "New organization signups will appear here." : "Try a different search or status filter."}</span></td></tr>}
              {loading && <tr><td className="platform-empty-cell" colSpan={6}><LoaderCircle size={21} className="platform-spin" /><strong>Loading organizations</strong><span>Checking tenant configuration and database migrations.</span></td></tr>}
            </tbody>
        </DataTable>
        <div className="platform-panel-footer">
          <span>Showing {filteredOrganizations.length} of {organizations.length} organizations</span>
          <span><Database size={14} /> Tenant isolation enforced</span>
        </div>
      </section>

      {isOnboarding && <aside className="platform-provisioning-note">
        <span className="platform-provisioning-icon"><Database size={19} /></span>
        <div><strong>Secure tenant provisioning</strong><p>Configure a dedicated database URL on the server and run <code>npm run db:migrate</code>. Database credentials are never collected in public registration.</p></div>
        <Link href="/register" target="_blank" rel="noreferrer">View signup form <ExternalLink size={14} /></Link>
      </aside>}

      {accessTarget && <ModalShell
        titleId="platform-access-title"
        title={`Open ${accessTarget.name} as platform admin?`}
        onClose={() => setAccessTarget(null)}
        closeDisabled={accessBusy}
        dismissOnBackdrop
        className="platform-access-dialog"
        backdropClassName="platform-modal-backdrop"
        headerClassName="platform-access-header"
        bodyClassName="platform-access-body"
        footerClassName="platform-access-footer"
        header={<>
          <span className="platform-access-icon"><ShieldCheck size={21} /></span>
          <h2 id="platform-access-title">Open {accessTarget.name} as platform admin?</h2>
        </>}
        footer={<div className="platform-modal-actions">
          <button className="platform-button platform-button-secondary" disabled={accessBusy} onClick={() => setAccessTarget(null)}>Cancel</button>
          <button className="platform-button platform-button-primary" disabled={accessBusy} onClick={() => void enterOrganization()}>{accessBusy ? <LoaderCircle size={15} className="platform-spin" /> : <LogIn size={15} />}{accessBusy ? "Opening workspace" : "Continue as admin"}</button>
        </div>}
      >
          <p>You will enter this active workspace with full administrator access. The access session is audited, and a persistent banner will let you return to Cargo360.</p>
          {accessError && <div className="platform-message platform-message-error" role="alert"><AlertTriangle size={16} />{accessError}</div>}
      </ModalShell>}
    </div>
  );
}
