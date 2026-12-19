"use client";

import {
  ArrowDown,
  ArrowRight,
  Activity,
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
  Filter,
  MapPin,
  Package,
  Plus,
  Search,
  ShieldCheck,
  Truck,
  X,
} from "lucide-react";
import { FormEvent, useMemo, useState } from "react";
import { ModuleEntry } from "../data/module-catalog";
import { getRecordFields, ModuleRecord, moduleStatuses } from "../data/module-records";
import { formatKenyanCurrency, formatKenyanDateTime } from "../data/kenya";
import WorkspaceDashboard from "./workspace-dashboard";
import StatCard from "./stat-card";

type ShipmentSummary = {
  id: string;
  sender: string;
  recipient: string;
  from: string;
  to: string;
  status: string;
  date: string;
  amount: number;
  station: string;
};

type Props = {
  module: ModuleEntry;
  records: ModuleRecord[];
  onCreate: (record: ModuleRecord) => void;
  onUpdate: (record: ModuleRecord) => void;
  onDelete: (recordId: string) => void;
  onNotify: (message: string) => void;
  canWrite: boolean;
  shipments: ShipmentSummary[];
  onOpenBooking: () => void;
  onTrack: (waybill: string) => void;
  onShipmentStatus: (waybill: string, status: "Delivered" | "Delayed" | "At pickup station") => void;
};

function toCsv(records: ModuleRecord[]) {
  const rows = [
    ["Reference", "Name", "Status", "Owner", "Location", "Amount", "Notes"],
    ...records.map((record) => [
      record.reference,
      record.name,
      record.status,
      record.owner,
      record.location,
      String(record.amount || ""),
      record.notes,
    ]),
  ];
  return rows.map((row) => row.map((field) => `"${field.replaceAll('"', '""')}"`).join(",")).join("\r\n");
}

function StatusTag({ status }: { status: string }) {
  const className = status.toLowerCase().replaceAll(" ", "-").replaceAll("—", "");
  return <span className={`status-badge ${className}`}><i className="status-dot" />{status}</span>;
}

export function DemoBanner({ children = "Illustrative demo workspace · saved only in this browser" }: { children?: string }) {
  return <div className="demo-banner"><ShieldCheck size={15} /><span>{children}</span><span className="demo-badge">DEMO</span></div>;
}

export default function ModuleWorkspace({
  module,
  records,
  onCreate,
  onUpdate,
  onDelete,
  onNotify,
  canWrite,
  shipments,
  onOpenBooking,
  onTrack,
  onShipmentStatus,
}: Props) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [sortKey, setSortKey] = useState<"name" | "owner" | "location" | "status" | "amount" | "debit" | "credit" | "updatedAt">("name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [detailRecord, setDetailRecord] = useState<ModuleRecord | null>(null);
  const [editingRecord, setEditingRecord] = useState<ModuleRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [trackingLookup, setTrackingLookup] = useState("");

  const moduleRecords = records.filter((record) => record.moduleKey === module.key);
  const fields = useMemo(() => getRecordFields(module), [module]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return moduleRecords
      .filter((record) => {
        const matchesQuery = !needle || [
          record.id,
          record.reference,
          record.name,
          record.status,
          record.owner,
          record.location,
          record.notes,
          ...Object.values(record.fields),
        ].join(" ").toLowerCase().includes(needle);
        const matchesStatus = statusFilter === "All statuses" || record.status === statusFilter;
        return matchesQuery && matchesStatus;
      })
      .sort((a, b) => {
        const aValue = sortKey === "amount" ? a.amount : sortKey === "debit" || sortKey === "credit" ? Number(a.fields[sortKey]) || 0 : a[sortKey];
        const bValue = sortKey === "amount" ? b.amount : sortKey === "debit" || sortKey === "credit" ? Number(b.fields[sortKey]) || 0 : b[sortKey];
        const comparison = typeof aValue === "number" && typeof bValue === "number"
          ? aValue - bValue
          : String(aValue).localeCompare(String(bValue), undefined, { numeric: true, sensitivity: "base" });
        return comparison * (sortDirection === "asc" ? 1 : -1);
      });
  }, [moduleRecords, query, statusFilter, sortKey, sortDirection]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visiblePage = Math.min(currentPage, pageCount);
  const pageRecords = filtered.slice((visiblePage - 1) * pageSize, visiblePage * pageSize);
  const selectedAll = pageRecords.length > 0 && pageRecords.every((record) => selectedIds.includes(record.id));
  const statuses = Array.from(new Set(moduleRecords.map((record) => record.status)));
  const isJournal = module.title === "Journal Entries";
  const isIntegration = module.groupKey === "integrations";
  const isCustomerPortal = module.title === "Customer Portal";
  const isRiderPortal = module.title === "Rider Mobile Portal";

  function sortHeading(label: string, key: typeof sortKey) {
    return <button className="sort-heading" onClick={() => {
      if (sortKey === key) setSortDirection((value) => value === "asc" ? "desc" : "asc");
      else {
        setSortKey(key);
        setSortDirection("asc");
      }
      setCurrentPage(1);
    }}>{label}<ArrowUpDown size={12} /></button>;
  }

  function exportRows() {
    const blob = new Blob([toCsv(filtered)], { type: "text/csv;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = `${module.key}-demo-export.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    onNotify("CSV export downloaded. Sample records are labeled as demo data.");
  }

  function bulkStatus(status: string) {
    selectedIds.forEach((id) => {
      const record = moduleRecords.find((item) => item.id === id);
      if (record) onUpdate({ ...record, status, updatedAt: formatKenyanDateTime() });
    });
    setSelectedIds([]);
    onNotify(`${selectedIds.length} ${module.title.toLowerCase()} record(s) updated.`);
  }

  function saveRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    const formData = new FormData(event.currentTarget);
    const values = Object.fromEntries(formData.entries());
    const debit = Number(values.debit || 0);
    const credit = Number(values.credit || 0);
    if (isJournal && (debit <= 0 || credit <= 0 || debit !== credit)) {
      setFormError("Journal entries must have equal, positive debit and credit totals.");
      return;
    }

    const recordValues: Record<string, string> = {};
    for (const field of fields) {
      recordValues[field.key] = String(values[field.key] ?? "").trim();
    }
    if (isJournal) {
      recordValues.debit = String(debit);
      recordValues.credit = String(credit);
    }
    const saved: ModuleRecord = {
      id: editingRecord?.id ?? `${module.key}-${Date.now()}`,
      moduleKey: module.key,
      name: String(values.name ?? "").trim(),
      reference: String(values.reference ?? "").trim() || `DEMO-${Date.now()}`,
      status: String(values.status ?? "Draft"),
      owner: String(values.owner ?? "").trim(),
      location: String(values.location ?? "").trim(),
      amount: Number(values.amount ?? debit ?? 0) || (isJournal ? debit : 0),
      notes: String(values.notes ?? "").trim(),
      updatedAt: formatKenyanDateTime(),
      fields: recordValues,
    };
    if (editingRecord) {
      onUpdate(saved);
      onNotify(`${module.title} record updated in this browser.`);
    } else {
      onCreate(saved);
      onNotify(`${module.title} record created in this browser.`);
    }
    setFormOpen(false);
    setEditingRecord(null);
  }

  function requestDelete(record: ModuleRecord) {
    if (!window.confirm(`Permanently remove "${record.name}" from this local demo workspace?`)) return;
    onDelete(record.id);
    setDetailRecord(null);
    onNotify("Record removed from this browser.");
  }

  if (isCustomerPortal) {
    return (
      <CustomerPortal
        shipments={shipments}
        trackingLookup={trackingLookup}
        onTrackingLookup={setTrackingLookup}
        onTrack={onTrack}
        onBook={onOpenBooking}
        onNotify={onNotify}
      />
    );
  }

  if (isRiderPortal) {
    return (
      <RiderPortal
        shipments={shipments}
        onTrack={onTrack}
        onStatus={onShipmentStatus}
      />
    );
  }

  const titleDescription = descriptionFor(module);
  const balances = moduleRecords.reduce(
    (total, record) => ({
      debit: total.debit + Number(record.fields.debit || 0),
      credit: total.credit + Number(record.fields.credit || 0),
    }),
    { debit: 0, credit: 0 },
  );
  const financialRecords = moduleRecords.filter((record) => record.amount > 0);
  const attentionCount = moduleRecords.filter((record) =>
    /pending|overdue|delayed|failed|reorder|review|configuration/i.test(record.status),
  ).length;

  return (
    <>
      <div className="welcome-row page-title-row module-title-row">
        <div>
          <p className="eyebrow">{module.groupTitle} / {module.title}</p>
          <h1>{module.title}</h1>
          <p className="page-intro">{titleDescription}</p>
        </div>
        <div className="welcome-actions">
          <button className="button button-outline" onClick={() => window.print()}><FileText size={15} /> Print</button>
          {canWrite && <button className="button button-primary" onClick={() => { setEditingRecord(null); setFormError(""); setFormOpen(true); }}><Plus size={16} /> Create record</button>}
        </div>
      </div>

      <DemoBanner>
        {isIntegration
          ? "Integration setup only · no external services connected"
          : "Illustrative demo records · stored only in this browser"}
      </DemoBanner>

      {isIntegration && <IntegrationReadiness module={module} onNotify={onNotify} />}
      <WorkspaceDashboard module={module} records={moduleRecords} />

      <section className="metrics-grid module-metrics">
        <StatCard icon={FileText} tag="Workspace records" label="Records in this view" value={moduleRecords.length} caption="Local workspace entries" href="#records" />
        <StatCard icon={ShieldCheck} tone="orange" tag="Status" label="Needs attention" value={attentionCount} caption="Based on displayed statuses" href="#records" valueClassName={attentionCount ? "orange-number" : ""} />
        {isJournal ? (
          <>
            <StatCard icon={ArrowDown} tone="blue" tag="Demo ledger" label="Sample debits" value={balances.debit.toLocaleString("en-KE")} unit="KES" caption="Illustrative ledger total" href="#records" />
            <StatCard icon={ArrowUpDown} tone={balances.debit === balances.credit ? "green" : "orange"} tag="Demo ledger" label="Sample credits" value={balances.credit.toLocaleString("en-KE")} unit="KES" caption={balances.debit === balances.credit ? "Balanced totals" : "Unbalanced — review required"} href="#records" />
          </>
        ) : (
          <>
            <StatCard
              icon={Activity}
              tone="purple"
              tag="Current records"
              label={module.groupKey === "finance-accounting" || module.groupKey === "sales-billing" ? "Displayed value" : "Active / in progress"}
              value={module.groupKey === "finance-accounting" || module.groupKey === "sales-billing" ? formatKenyanCurrency(financialRecords.reduce((sum, item) => sum + item.amount, 0)) : moduleRecords.filter((item) => /active|in progress|transit|stock/i.test(item.status)).length}
              caption="Sample figures only"
              href="#records"
            />
            <StatCard icon={Check} tone="green" tag="This session" label="Recently updated" value={moduleRecords.filter((item) => item.updatedAt !== "Demo data").length} caption="Updated in this browser" href="#records" />
          </>
        )}
      </section>

      {isJournal && <JournalGuidance debit={balances.debit} credit={balances.credit} />}

      <section className="panel full-table-panel module-record-panel" id="records">
        <div className="table-toolbar">
          <div className="search-field module-search"><Search size={16} /><input aria-label={`Search ${module.title}`} placeholder={`Search ${module.title.toLowerCase()}...`} value={query} onChange={(event) => { setQuery(event.target.value); setCurrentPage(1); }} /></div>
          <div className="toolbar-actions">
            <label className="select-button filter-select"><Filter size={14} /><select aria-label="Filter by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setCurrentPage(1); }}><option>All statuses</option>{statuses.map((status) => <option key={status}>{status}</option>)}</select></label>
            <label className="select-button page-size-select"><span>Rows</span><select aria-label="Rows per page" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setCurrentPage(1); }}><option value={8}>8</option><option value={15}>15</option><option value={25}>25</option></select></label>
            <button className="button button-outline button-small" onClick={exportRows}><Download size={14} /> Export CSV</button>
          </div>
        </div>
        {selectedIds.length > 0 && <div className="bulk-toolbar"><span>{selectedIds.length} selected</span><button onClick={() => bulkStatus("Approved")}><Check size={14} /> Approve</button><button onClick={() => bulkStatus("Archived")}><FileText size={14} /> Archive</button><button onClick={() => setSelectedIds([])}>Clear</button></div>}
        <div className="table-note">{filtered.length} {module.title.toLowerCase()} record(s) <span>·</span> Demo dataset</div>
        <div className="table-scroll">
          <table className="shipment-table module-record-table">
            <thead>
              <tr>
                <th><input type="checkbox" aria-label="Select all rows on this page" checked={selectedAll} onChange={() => setSelectedIds(selectedAll ? selectedIds.filter((id) => !pageRecords.some((row) => row.id === id)) : Array.from(new Set([...selectedIds, ...pageRecords.map((row) => row.id)])))} /></th>
                <th>#</th><th>{sortHeading("Record / reference", "name")}</th>
                <th>{sortHeading("Owner", "owner")}</th><th>{sortHeading("Station / location", "location")}</th>
                {isJournal && <><th>{sortHeading("Debit", "debit")}</th><th>{sortHeading("Credit", "credit")}</th></>}
                <th>{sortHeading("Status", "status")}</th>{!isJournal && <th>{sortHeading("Value", "amount")}</th>}<th>{sortHeading("Updated", "updatedAt")}</th><th />
              </tr>
            </thead>
            <tbody>
              {pageRecords.map((record, index) => (
                <tr key={record.id}>
                  <td><input type="checkbox" aria-label={`Select ${record.name}`} checked={selectedIds.includes(record.id)} onChange={() => setSelectedIds((value) => value.includes(record.id) ? value.filter((id) => id !== record.id) : [...value, record.id])} /></td>
                  <td>{(visiblePage - 1) * pageSize + index + 1}</td>
                  <td><button className="waybill-link module-record-link" onClick={() => setDetailRecord(record)}>{record.name}</button><span className="cell-caption">{record.reference}</span></td>
                  <td className="strong-cell">{record.owner}</td><td>{record.location || "—"}</td>
                  {isJournal && <><td>{record.fields.debit ? formatKenyanCurrency(Number(record.fields.debit)) : "—"}</td><td>{record.fields.credit ? formatKenyanCurrency(Number(record.fields.credit)) : "—"}</td></>}
                  <td><StatusTag status={record.status} /></td>
                  {!isJournal && <td className="strong-cell">{record.amount ? formatKenyanCurrency(record.amount) : "—"}</td>}
                  <td className="muted-cell">{record.updatedAt}</td>
                  <td><button className="icon-button table-more" aria-label={`View ${record.name}`} onClick={() => setDetailRecord(record)}><Eye size={16} /></button></td>
                </tr>
              ))}
              {pageRecords.length === 0 && <tr><td className="empty-row" colSpan={isJournal ? 10 : 9}><Package size={18} /><span>No records match these filters.</span>{canWrite && <button className="text-button" onClick={() => { setEditingRecord(null); setFormOpen(true); }}>Create the first record <ArrowRight size={13} /></button>}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="table-pagination"><span>Showing <strong>{filtered.length ? (visiblePage - 1) * pageSize + 1 : 0}–{Math.min(visiblePage * pageSize, filtered.length)}</strong> of <strong>{filtered.length}</strong> records</span><div><button className="pagination-button" disabled={visiblePage === 1} onClick={() => setCurrentPage(visiblePage - 1)}><ChevronLeft size={14} /> Previous</button><span className="page-count">{visiblePage} / {pageCount}</span><button className="pagination-button" disabled={visiblePage === pageCount} onClick={() => setCurrentPage(visiblePage + 1)}>Next <ChevronRight size={14} /></button></div></div>
      </section>

      {detailRecord && <RecordDetail record={detailRecord} module={module} canWrite={canWrite} onClose={() => setDetailRecord(null)} onEdit={() => { setEditingRecord(detailRecord); setFormError(""); setFormOpen(true); setDetailRecord(null); }} onDelete={() => requestDelete(detailRecord)} onUpdate={(status) => { const updatedAt = formatKenyanDateTime(); onUpdate({ ...detailRecord, status, updatedAt }); setDetailRecord({ ...detailRecord, status, updatedAt }); onNotify(`Record marked ${status.toLowerCase()}.`); }} />}
      {formOpen && <RecordForm module={module} fields={fields} record={editingRecord} error={formError} onClose={() => { setFormOpen(false); setEditingRecord(null); }} onSubmit={saveRecord} />}
    </>
  );
}

function descriptionFor(module: ModuleEntry) {
  const groupDescription: Record<string, string> = {
    workspace: "Review operational performance and business activity across the Neno network.",
    "courier-operations": "Coordinate parcel custody, transport activity and delivery operations.",
    "station-management": "Manage station activity, staff, collections and reconciliation.",
    "customers-crm": "Organise customer relationships, service enquiries and account records.",
    "fleet-transport": "Coordinate the vehicle fleet, drivers, trips and operating costs.",
    "sales-billing": "Manage commercial service records, billing workflows and customer balances.",
    "finance-accounting": "Maintain traceable finance records and auditable accounting workflows.",
    procurement: "Manage purchasing, approvals and supplier records.",
    "inventory-assets": "Track stock movements, station inventory and company assets.",
    "human-resources": "Maintain employee, attendance, leave and HR workflow records.",
    payroll: "Organise payroll preparation, approvals and statutory settings.",
    "documents-workflows": "Manage internal tasks, approvals and document references.",
    "reports-analytics": "Build a filterable view of business records and export the current result set.",
    integrations: "Review integration setup requirements. No external connection is active.",
    administration: "Manage workspace users, access policies and system administration records.",
  };
  if (module.title === "Journal Entries") return "Record a balanced journal draft with a traceable source reference.";
  if (module.title === "All Stations") return "Manage station locations, supervisors, operating status and performance.";
  if (module.title === "Purchase Orders") return "Manage purchase commitments with supplier and source references.";
  return groupDescription[module.groupKey] ?? "Manage business records for this workspace module.";
}

function IntegrationReadiness({ module, onNotify }: { module: ModuleEntry; onNotify: (message: string) => void }) {
  const providers = module.title === "Integration Overview"
    ? ["SellaExpress", "M-Pesa", "SMS gateway", "WhatsApp", "Email", "KRA eTIMS", "Public API", "Webhooks"]
    : [module.title.replace(" Integration", "")];
  return (
    <section className="panel integration-readiness">
      <div className="panel-heading"><div><h2>Connection readiness</h2><p>No live credentials or provider connections are configured in this workspace.</p></div><StatusTag status="Not connected" /></div>
      <div className="integration-provider-grid">{providers.map((provider) => <article key={provider}><span className="integration-provider-icon"><ShieldCheck size={16} /></span><div><strong>{provider}</strong><small>Credentials required · connection unverified</small></div><button className="text-button" onClick={() => onNotify(`${provider}: add server-side credentials and provider verification before enabling.`)}>Requirements <ArrowRight size={13} /></button></article>)}</div>
      <p className="integration-safety-note">Do not enter API secrets in this demo interface. Store provider credentials in server-side environment variables and verify callbacks before treating payments as settled.</p>
    </section>
  );
}

function JournalGuidance({ debit, credit }: { debit: number; credit: number }) {
  return (
    <section className="panel journal-guidance">
      <div className="journal-guidance-icon"><ShieldCheck size={17} /></div>
      <div><strong>Double-entry control</strong><p>Each journal draft requires equal debits and credits plus a source reference. This local demo does not post to a live general ledger.</p></div>
      <StatusTag status={debit === credit ? "Balanced demo totals" : "Needs review"} />
      <span className="journal-balance">{debit === credit ? "Balanced" : "Unbalanced"}</span>
    </section>
  );
}

function RecordForm({
  module,
  fields,
  record,
  error,
  onClose,
  onSubmit,
}: {
  module: ModuleEntry;
  fields: ReturnType<typeof getRecordFields>;
  record: ModuleRecord | null;
  error: string;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const statuses = moduleStatuses;
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="module-form-title">
        <div className="modal-heading"><div><span className="eyebrow">{module.groupTitle}</span><h2 id="module-form-title">{record ? "Edit record" : `Create ${module.title.toLowerCase()} record`}</h2><p>Changes are saved to this browser only.</p></div><button className="icon-button" aria-label="Close form" onClick={onClose}><X size={18} /></button></div>
        <form onSubmit={onSubmit}>
          <div className="form-grid module-form-grid">
            {fields.map((field) => {
              const value = record?.fields[field.key]
                ?? (field.key === "name" ? record?.name : field.key === "reference" ? record?.reference : field.key === "owner" ? record?.owner : field.key === "location" ? record?.location : field.key === "status" ? record?.status : field.key === "notes" ? record?.notes : field.key === "amount" ? record?.amount : "");
              return <label className={field.type === "textarea" ? "full-field" : ""} key={field.key}>{field.label}{field.type === "select" ? <select name={field.key} defaultValue={String(value || "Draft")} required={field.required}>{statuses.map((status) => <option key={status}>{status}</option>)}</select> : field.type === "textarea" ? <textarea name={field.key} defaultValue={String(value ?? "")} required={field.required} rows={3} /> : <input name={field.key} type={field.type} defaultValue={String(value ?? "")} required={field.required} min={field.type === "number" ? "0" : undefined} step={field.type === "number" ? "0.01" : undefined} />}</label>;
            })}
          </div>
          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="modal-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button className="button button-primary" type="submit">{record ? "Save changes" : "Create record"} <ArrowRight size={14} /></button></div>
        </form>
      </section>
    </div>
  );
}

function RecordDetail({
  record,
  module,
  canWrite,
  onClose,
  onEdit,
  onDelete,
  onUpdate,
}: {
  record: ModuleRecord;
  module: ModuleEntry;
  canWrite: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onUpdate: (status: string) => void;
}) {
  return (
    <div className="modal-backdrop detail-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="record-detail-drawer" role="dialog" aria-modal="true" aria-labelledby="record-detail-title">
        <div className="record-drawer-head"><span className="eyebrow">{module.groupTitle} / RECORD DETAIL</span><button className="icon-button" aria-label="Close details" onClick={onClose}><X size={18} /></button></div>
        <div className="record-drawer-title"><h2 id="record-detail-title">{record.name}</h2><StatusTag status={record.status} /></div>
        <p className="record-drawer-ref">{record.reference}</p>
        <DemoBanner>Demo record · changes are local to this browser</DemoBanner>
        <div className="record-detail-grid"><div><span>Responsible</span><strong>{record.owner || "—"}</strong></div><div><span>Station / location</span><strong>{record.location || "—"}</strong></div><div><span>Amount / value</span><strong>{record.amount ? formatKenyanCurrency(record.amount) : "Not recorded"}</strong></div><div><span>Last updated</span><strong>{record.updatedAt}</strong></div></div>
        {Object.keys(record.fields).length > 0 && <section className="record-fields"><h3>Additional fields</h3>{Object.entries(record.fields).filter(([key, value]) => value && !["name", "reference", "owner", "location", "status", "notes", "amount"].includes(key)).map(([key, value]) => <div key={key}><span>{key.replaceAll(/([A-Z])/g, " $1")}</span><strong>{value}</strong></div>)}</section>}
        <section className="record-notes"><h3>Notes & audit context</h3><p>{record.notes || "No notes have been added to this record."}</p><small>Change history and user identity require an authenticated backend.</small></section>
        <section className="record-activity"><h3>Activity</h3><div><i /><p><strong>{record.status}</strong><span>{record.updatedAt}</span></p></div><div><i /><p><strong>Record created in {module.title}</strong><span>{record.reference}</span></p></div></section>
        <div className="record-drawer-actions">
          {canWrite && <><button className="button button-outline" onClick={onEdit}>Edit</button><select className="select-button" aria-label="Update record status" value={record.status} onChange={(event) => onUpdate(event.target.value)}>{moduleStatuses.map((status) => <option key={status}>{status}</option>)}</select><button className="button button-outline danger-action" onClick={onDelete}>Delete</button></>}
          <button className="button button-outline" onClick={() => window.print()}><FileText size={14} /> Print</button>
        </div>
      </section>
    </div>
  );
}

function CustomerPortal({
  shipments,
  trackingLookup,
  onTrackingLookup,
  onTrack,
  onBook,
  onNotify,
}: {
  shipments: ShipmentSummary[];
  trackingLookup: string;
  onTrackingLookup: (value: string) => void;
  onTrack: (waybill: string) => void;
  onBook: () => void;
  onNotify: (message: string) => void;
}) {
  return (
    <div className="portal-shell customer-portal">
      <div className="portal-header"><div className="portal-brand"><span className="brand-symbol"><i /><i /><i /><i /></span><strong>neno<span>.</span></strong><small>CUSTOMER PORTAL · DEMO PREVIEW</small></div><span className="portal-session-label">Sign-in not connected</span></div>
      <DemoBanner>Customer self-service preview · no account authentication or payments are connected</DemoBanner>
      <section className="portal-welcome"><div><span className="tracking-kicker"><Package size={14} /> NENO CUSTOMER SERVICE</span><h1>Your shipments,<br />all in one place.</h1><p>Track a delivery or start a new booking. This preview uses sample records from this browser.</p></div><div className="portal-action-stack"><button className="button button-primary" onClick={onBook}><Plus size={16} /> Book a shipment</button><button className="button button-outline" onClick={() => onNotify("Customer account creation requires an authenticated customer service.")}>Create an account <ArrowRight size={14} /></button></div></section>
      <section className="portal-track-card"><div className="portal-card-icon"><MapPin size={18} /></div><div><h2>Track a shipment</h2><p>Enter the waybill number from your receipt to see shipment updates.</p><form className="tracking-search portal-track-search" onSubmit={(event) => { event.preventDefault(); onTrack(trackingLookup); }}><Package size={17} /><input aria-label="Customer portal waybill" placeholder="e.g. NNC-2026-08421" value={trackingLookup} onChange={(event) => onTrackingLookup(event.target.value)} required /><button className="button button-primary">Track parcel <ArrowRight size={15} /></button></form></div></section>
      <section className="panel portal-history"><div className="panel-heading"><div><h2>Recent shipment records</h2><p>Sample workspace shipments only. Customer ownership has not been authenticated.</p></div><button className="text-button" onClick={() => onNotify("Shipment history is limited to this demonstration workspace.")}>How it works <ArrowRight size={13} /></button></div><div className="table-scroll"><table className="shipment-table"><thead><tr><th>Waybill</th><th>Route</th><th>Status</th><th>Updated</th><th /></tr></thead><tbody>{shipments.slice(0, 5).map((shipment) => <tr key={shipment.id}><td><button className="waybill-link" onClick={() => onTrack(shipment.id)}>{shipment.id}</button><span className="cell-caption">{shipment.recipient}</span></td><td>{shipment.from} <ArrowRight size={12} /> {shipment.to}</td><td><StatusTag status={shipment.status} /></td><td className="muted-cell">{shipment.date}</td><td><button className="text-button" onClick={() => onTrack(shipment.id)}>Track</button></td></tr>)}</tbody></table></div></section>
      <div className="portal-footnote"><ShieldCheck size={15} /><span>Payments, account sign-in and personal shipment ownership are not active in this demo.</span></div>
    </div>
  );
}

function RiderPortal({
  shipments,
  onTrack,
  onStatus,
}: {
  shipments: ShipmentSummary[];
  onTrack: (waybill: string) => void;
  onStatus: (waybill: string, status: "Delivered" | "Delayed" | "At pickup station") => void;
}) {
  const assigned = shipments.filter((shipment) => ["In transit", "At pickup station", "Delayed"].includes(shipment.status));
  return (
    <div className="rider-app">
      <div className="rider-topbar"><div><span className="rider-mark">n</span><span><strong>Neno rider</strong><small>DELIVERY WORKSPACE · DEMO</small></span></div><span className="rider-status"><i /> Demo mode</span></div>
      <DemoBanner>Rider workspace preview · no live GPS, customer identity or dispatch feed connected</DemoBanner>
      <div className="rider-greeting"><p className="eyebrow">MY DELIVERY RUN</p><h1>Good morning, Samuel</h1><p>Review assigned sample parcels and record delivery outcomes.</p></div>
      <section className="rider-summary"><div><strong>{assigned.length}</strong><span>Sample assignments</span></div><div><strong>{assigned.filter((item) => item.status === "Delayed").length}</strong><span>Exceptions</span></div><div><strong>—</strong><span>Live route / GPS</span></div></section>
      <section className="rider-task-list">{assigned.length ? assigned.map((shipment, index) => <article className="panel rider-task" key={shipment.id}><div className="rider-task-top"><span className="rider-task-number">{String(index + 1).padStart(2, "0")}</span><StatusTag status={shipment.status} /><button className="text-button" onClick={() => onTrack(shipment.id)}>Waybill <ArrowRight size={12} /></button></div><h2>{shipment.recipient}</h2><p className="rider-route"><MapPin size={14} />{shipment.from} <ArrowRight size={13} /> {shipment.to}</p><div className="rider-task-reference"><Package size={15} /><span>{shipment.id}</span><span>{shipment.station}</span></div><div className="rider-task-actions">{shipment.status !== "At pickup station" && <button className="button button-outline" onClick={() => onStatus(shipment.id, "Delayed")}><ArrowDown size={14} /> Report exception</button>}<button className="button button-primary" onClick={() => onStatus(shipment.id, shipment.status === "At pickup station" ? "Delivered" : "At pickup station")}><Check size={14} />{shipment.status === "At pickup station" ? "Confirm collection / delivery" : "Record station arrival"}</button></div></article>) : <div className="empty-notices"><Truck size={24} /><strong>No assigned sample deliveries</strong><span>Dispatches from a connected operations backend are not available in this preview.</span></div>}</section>
      <div className="portal-footnote"><ShieldCheck size={15} /><span>Delivery proof, signature capture, attachments and GPS require a secure rider app backend.</span></div>
    </div>
  );
}
