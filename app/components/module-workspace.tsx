"use client";

import {
  ArrowRight,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
  MapPin,
  Package,
  Plus,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { FormEvent, useMemo, useState } from "react";
import { ModuleEntry, moduleByTitle } from "../data/module-catalog";
import { SearchableSelect } from "./shipment-create-modal";
import { getModuleStatuses, getRecordFields, ModuleRecord } from "../data/module-records";
import { DispatchManifest, Shipment } from "../data/operations";
import { formatKenyanCurrency, formatKenyanDateTime } from "../data/kenya";
import DataTable from "./data-table";

type Props = {
  module: ModuleEntry;
  records: ModuleRecord[];
  shipments: Shipment[];
  manifests: DispatchManifest[];
  onCreate: (record: ModuleRecord) => Promise<void>;
  onUpdate: (record: ModuleRecord) => Promise<void>;
  onDelete: (recordId: string) => Promise<void>;
  onInviteDriver: (employeeId: string) => Promise<string>;
  onManifestAction: (manifestId: string, action: "dispatch" | "arrive" | "close", detail?: string) => void;
  onNotify: (message: string) => void;
  canWrite: boolean;
  onTrack: (waybill: string) => void;
};

function toCsv(records: ModuleRecord[]) {
  const fieldKeys = Array.from(new Set(records.flatMap((record) => Object.keys(record.fields))));
  const rows = [
    ["Reference", "Name", "Status", "Owner", "Location", "Amount", "Notes", ...fieldKeys],
    ...records.map((record) => [
      record.reference,
      record.name,
      record.status,
      record.owner,
      record.location,
      String(record.amount || ""),
      record.notes,
      ...fieldKeys.map((key) => record.fields[key] ?? ""),
    ]),
  ];
  return rows.map((row) => row.map((field) => `"${field.replaceAll('"', '""')}"`).join(",")).join("\r\n");
}

function StatusTag({ status }: { status: string }) {
  const className = status.toLowerCase().replaceAll(" ", "-").replaceAll("—", "");
  return <span className={`status-badge ${className}`}><i className="status-dot" />{status}</span>;
}

export default function ModuleWorkspace({
  module,
  records,
  shipments,
  manifests,
  onCreate,
  onUpdate,
  onDelete,
  onInviteDriver,
  onManifestAction,
  onNotify,
  canWrite,
  onTrack,
}: Props) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [sortKey, setSortKey] = useState<"name" | "owner" | "location" | "status" | "amount" | "debit" | "credit" | "updatedAt">("name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);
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
  const statuses = Array.from(new Set(moduleRecords.map((record) => record.status)));
  const isJournal = module.title === "Journal Entries";
  const isIntegration = module.groupKey === "integrations";
  const isCustomerPortal = module.title === "Customer Portal";
  const isRiderPortal = module.title === "Rider Mobile Portal";
  const isDriverPortal = module.title === "Driver Portal";
  const employeeModuleKey = moduleByTitle.get("Employees")?.key;
  const driverEmployees = records.filter((record) =>
    record.moduleKey === employeeModuleKey
    && record.status.toLowerCase() === "active"
    && record.fields.jobTitle?.toLowerCase().includes("driver")
    && record.fields.email?.trim()
    && record.fields.phone?.trim(),
  );
  const customFields = isJournal ? [] : fields
    .filter((field) => !["name", "reference", "owner", "location", "status", "notes", "amount"].includes(field.key))
    .slice(0, 2);
  const hasOwnerColumn = fields.some((field) => field.key === "owner");
  const hasLocationColumn = fields.some((field) => field.key === "location");
  const hasAmountColumn = fields.some((field) => field.key === "amount");
  const tableColumnCount = 1 + 1 + Number(hasOwnerColumn) + Number(hasLocationColumn)
    + customFields.length + 1 + (isJournal ? 2 : Number(hasAmountColumn)) + 1 + 1;
  const recordTabs = [
    { value: "All statuses", label: "All records", count: moduleRecords.length },
    ...statuses.map((status) => ({
      value: status,
      label: status,
      count: moduleRecords.filter((record) => record.status === status).length,
    })),
  ];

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
    link.download = `${module.key}-records.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    onNotify("CSV export downloaded from the tenant database.");
  }

  async function saveRecord(event: FormEvent<HTMLFormElement>) {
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
      reference: String(values.reference ?? "").trim(),
      status: String(values.status ?? "Draft"),
      owner: String(values.owner ?? "").trim(),
      location: String(values.location ?? "").trim(),
      amount: Number(values.amount ?? debit ?? 0) || (isJournal ? debit : 0),
      notes: String(values.notes ?? "").trim(),
      updatedAt: formatKenyanDateTime(),
      fields: recordValues,
    };
    try {
      if (editingRecord) await onUpdate(saved);
      else await onCreate(saved);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Could not save this record.");
      return;
    }
    setFormOpen(false);
    setEditingRecord(null);
  }

  async function requestDelete(record: ModuleRecord) {
    if (!window.confirm(`Permanently remove "${record.name}" from this workspace?`)) return;
    try {
      await onDelete(record.id);
      setDetailRecord(null);
    } catch {
      // The parent displays the API error in the workspace notification.
    }
  }

  if (isCustomerPortal) {
    return (
      <CustomerPortal
        trackingLookup={trackingLookup}
        onTrackingLookup={setTrackingLookup}
        onTrack={onTrack}
      />
    );
  }

  if (isRiderPortal) {
    return <RiderPortal />;
  }

  if (isDriverPortal) {
    return <DriverPortal shipments={shipments} manifests={manifests} onManifestAction={onManifestAction} />;
  }

  const titleDescription = descriptionFor(module);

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

      {isIntegration && <IntegrationReadiness />}
      {isJournal && <JournalGuidance />}

      <section className="panel full-table-panel module-record-panel" id="records">
        <div className="panel-heading module-record-heading">
          <div><h2>Records</h2></div>
        </div>
        <DataTable
          activeTab={statusFilter}
          ariaLabel={`${module.title} records`}
          onTabChange={(value) => { setStatusFilter(value); setCurrentPage(1); }}
          tabs={recordTabs}
          toolbar={<div className="table-toolbar">
            <div className="search-field module-search"><Search size={16} /><input aria-label={`Search ${module.title}`} placeholder={`Search ${module.title.toLowerCase()}...`} value={query} onChange={(event) => { setQuery(event.target.value); setCurrentPage(1); }} /></div>
            <div className="toolbar-actions">
              <SearchableSelect className="page-size-select" hideLabel label="Rows per page" name="module-page-size" onChange={(value) => { setPageSize(Number(value)); setCurrentPage(1); }} options={[8, 15, 25].map((size) => ({ value: String(size), label: String(size) }))} value={String(pageSize)} />
              <button className="button button-outline button-small" onClick={exportRows}><Download size={14} /> Export CSV</button>
            </div>
          </div>}
          tableClassName="shipment-table module-record-table"
        >
            <thead>
              <tr>
                <th>#</th><th>{sortHeading("Record / reference", "name")}</th>
                {hasOwnerColumn && <th>{sortHeading("Responsible", "owner")}</th>}
                {hasLocationColumn && <th>{sortHeading("Station / location", "location")}</th>}
                {customFields.map((field) => <th key={field.key}>{field.label}</th>)}
                {isJournal && <><th>{sortHeading("Debit", "debit")}</th><th>{sortHeading("Credit", "credit")}</th></>}
                <th>{sortHeading("Status", "status")}</th>{hasAmountColumn && <th>{sortHeading("Amount", "amount")}</th>}<th>{sortHeading("Updated", "updatedAt")}</th><th />
              </tr>
            </thead>
            <tbody>
              {pageRecords.map((record, index) => (
                <tr key={record.id}>
                  <td>{(visiblePage - 1) * pageSize + index + 1}</td>
                  <td><button className="waybill-link module-record-link" onClick={() => setDetailRecord(record)}>{record.name}</button><span className="cell-caption">{record.reference}</span></td>
                  {hasOwnerColumn && <td className="strong-cell">{record.owner || "—"}</td>}
                  {hasLocationColumn && <td>{record.location || "—"}</td>}
                  {customFields.map((field) => <td key={field.key}>{module.title === "Vehicles" && field.key === "assignedDriver" ? record.fields["Default driver"] || "—" : record.fields[field.key] || "—"}</td>)}
                  {isJournal && <><td>{record.fields.debit ? formatKenyanCurrency(Number(record.fields.debit)) : "—"}</td><td>{record.fields.credit ? formatKenyanCurrency(Number(record.fields.credit)) : "—"}</td></>}
                  <td><StatusTag status={record.status} /></td>
                  {hasAmountColumn && <td className="strong-cell">{record.amount ? formatKenyanCurrency(record.amount) : "—"}</td>}
                  <td className="muted-cell">{record.updatedAt}</td>
                  <td><button className="icon-button table-more" aria-label={`View ${record.name}`} onClick={() => setDetailRecord(record)}><Eye size={16} /></button></td>
                </tr>
              ))}
              {pageRecords.length === 0 && <tr><td className="empty-row" colSpan={tableColumnCount}><Package size={18} /><span>{moduleRecords.length ? "No records match these filters." : "No records have been added to this module."}</span>{canWrite && moduleRecords.length === 0 && <button className="text-button" onClick={() => { setEditingRecord(null); setFormOpen(true); }}>Create the first record <ArrowRight size={13} /></button>}</td></tr>}
            </tbody>
        </DataTable>
        <div className="table-pagination"><span>Showing <strong>{filtered.length ? (visiblePage - 1) * pageSize + 1 : 0}–{Math.min(visiblePage * pageSize, filtered.length)}</strong> of <strong>{filtered.length}</strong> records</span><div><button className="pagination-button" disabled={visiblePage === 1} onClick={() => setCurrentPage(visiblePage - 1)}><ChevronLeft size={14} /> Previous</button><span className="page-count">{visiblePage} / {pageCount}</span><button className="pagination-button" disabled={visiblePage === pageCount} onClick={() => setCurrentPage(visiblePage + 1)}>Next <ChevronRight size={14} /></button></div></div>
      </section>

      {detailRecord && <RecordDetail record={detailRecord} module={module} canWrite={canWrite} onInviteDriver={onInviteDriver} onClose={() => setDetailRecord(null)} onEdit={() => { setEditingRecord(detailRecord); setFormError(""); setFormOpen(true); setDetailRecord(null); }} onDelete={() => { void requestDelete(detailRecord); }} onUpdate={async (status) => { const updatedAt = formatKenyanDateTime(); const updated = { ...detailRecord, status, updatedAt }; await onUpdate(updated); setDetailRecord(updated); }} />}
      {formOpen && <RecordForm module={module} fields={fields} record={editingRecord} driverEmployees={driverEmployees} error={formError} onClose={() => { setFormOpen(false); setEditingRecord(null); }} onSubmit={saveRecord} />}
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
    "finance-accounting": "Organize finance records and references for accounting workflows.",
    procurement: "Manage purchasing, approvals and supplier records.",
    "inventory-assets": "Track stock movements, station inventory and company assets.",
    "human-resources": "Maintain employee, attendance, leave and HR workflow records.",
    payroll: "Organise payroll preparation, approvals and statutory settings.",
    "documents-workflows": "Manage internal tasks, approvals and document references.",
    "reports-analytics": "Build a filterable view of business records and export the current result set.",
    integrations: "Track provider setup requirements and ownership. Credentials remain server-managed.",
    administration: "Maintain administration records and configuration references.",
  };
  if (module.title === "Journal Entries") return "Record a balanced journal draft with a traceable source reference.";
  if (module.title === "All Stations") return "Manage station locations, supervisors, operating status and performance.";
  if (module.title === "Purchase Orders") return "Manage purchase commitments with supplier and source references.";
  if (module.groupKey === "workspace") return "Review operational performance and business activity across the organization.";
  return groupDescription[module.groupKey] ?? "Manage business records for this workspace module.";
}

function IntegrationReadiness() {
  return (
    <section className="panel integration-readiness">
      <div className="panel-heading"><div><h2>Provider configuration</h2><p>External services are configured in the server environment, not from workspace records.</p></div><ShieldCheck size={18} /></div>
      <p className="integration-safety-note">Use these records to track ownership and setup notes only. Never enter credentials here; verify provider callbacks before treating payments or notifications as confirmed.</p>
    </section>
  );
}

function JournalGuidance() {
  return (
    <section className="panel journal-guidance">
      <div className="journal-guidance-icon"><ShieldCheck size={17} /></div>
      <div><strong>Journal draft validation</strong><p>The form checks equal, positive debit and credit totals and requires a source reference. This module stores drafts; it does not post to a general ledger.</p></div>
    </section>
  );
}

function RecordForm({
  module,
  fields,
  record,
  driverEmployees,
  error,
  onClose,
  onSubmit,
}: {
  module: ModuleEntry;
  fields: ReturnType<typeof getRecordFields>;
  record: ModuleRecord | null;
  driverEmployees: ModuleRecord[];
  error: string;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}) {
  const statuses = Array.from(new Set([
    ...getModuleStatuses(module),
    ...(record ? [record.status] : []),
  ]));
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="module-form-title">
        <div className="modal-heading"><div><span className="eyebrow">{module.groupTitle}</span><h2 id="module-form-title">{record ? "Edit record" : "Create record"}</h2><p>Records are stored in this organization&apos;s workspace.</p></div><button className="icon-button" aria-label="Close form" onClick={onClose}><X size={18} /></button></div>
        <form onSubmit={onSubmit}>
          <div className="form-grid module-form-grid">
            {fields.map((field) => {
              const value = record?.fields[field.key]
                ?? (field.key === "name" ? record?.name : field.key === "reference" ? record?.reference : field.key === "owner" ? record?.owner : field.key === "location" ? record?.location : field.key === "status" ? record?.status : field.key === "notes" ? record?.notes : field.key === "amount" ? record?.amount : "");
              if (field.type === "select") {
                return <SearchableSelect
                  key={field.key}
                  label={field.label}
                  name={field.key}
                  defaultValue={String(value || (module.title === "Employees" ? "Active" : "Draft"))}
                  required={field.required}
                  options={statuses.map((status) => ({ value: status, label: status }))}
                />;
              }
              if (field.type === "employee-select") {
                return <SearchableSelect
                  key={field.key}
                  label={field.label}
                  name={field.key}
                  defaultValue={String(value ?? "")}
                  required={field.required}
                  options={driverEmployees.map((employee) => ({
                    value: employee.id,
                    label: `${employee.name} · ${employee.fields.phone}`,
                  }))}
                />;
              }
              return <label className={field.type === "textarea" ? "full-field" : ""} key={field.key}>{field.label}{field.type === "textarea" ? <textarea name={field.key} defaultValue={String(value ?? "")} required={field.required} rows={3} /> : <input name={field.key} type={field.type} defaultValue={String(value ?? "")} required={field.required} min={field.type === "number" ? "0" : undefined} step={field.type === "number" ? "0.01" : undefined} />}</label>;
            })}
          </div>
          {module.title === "Vehicles" && driverEmployees.length === 0 && <p className="form-message form-message-error" role="status">Add an active driver employee with a work email and phone number in Human Resources → Employees before creating or assigning a vehicle.</p>}
          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="modal-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button className="button button-primary" type="submit" disabled={module.title === "Vehicles" && driverEmployees.length === 0}>{record ? "Save changes" : "Create record"} <ArrowRight size={14} /></button></div>
        </form>
      </section>
    </div>
  );
}

function RecordDetail({
  record,
  module,
  canWrite,
  onInviteDriver,
  onClose,
  onEdit,
  onDelete,
  onUpdate,
}: {
  record: ModuleRecord;
  module: ModuleEntry;
  canWrite: boolean;
  onInviteDriver: (employeeId: string) => Promise<string>;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onUpdate: (status: string) => Promise<void>;
}) {
  const fields = getRecordFields(module);
  const hasOwner = fields.some((field) => field.key === "owner");
  const hasLocation = fields.some((field) => field.key === "location");
  const hasAmount = fields.some((field) => field.key === "amount");
  const [updateError, setUpdateError] = useState("");
  const [inviteMessage, setInviteMessage] = useState("");
  const [invitingDriver, setInvitingDriver] = useState(false);
  const isDriverEmployee = module.title === "Employees"
    && record.status.toLowerCase() === "active"
    && record.fields.jobTitle?.toLowerCase().includes("driver");

  async function updateStatus(status: string) {
    setUpdateError("");
    try {
      await onUpdate(status);
    } catch (error) {
      setUpdateError(error instanceof Error ? error.message : "Could not update this record.");
    }
  }

  return (
    <div className="modal-backdrop detail-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="record-detail-drawer" role="dialog" aria-modal="true" aria-labelledby="record-detail-title">
        <div className="record-drawer-head"><span className="eyebrow">{module.groupTitle} / RECORD DETAIL</span><button className="icon-button" aria-label="Close details" onClick={onClose}><X size={18} /></button></div>
        <div className="record-drawer-title"><h2 id="record-detail-title">{record.name}</h2><StatusTag status={record.status} /></div>
        <p className="record-drawer-ref">{record.reference}</p>
        <div className="record-detail-grid">{hasOwner && <div><span>Responsible</span><strong>{record.owner || "—"}</strong></div>}{hasLocation && <div><span>Station / location</span><strong>{record.location || "—"}</strong></div>}{hasAmount && <div><span>Amount</span><strong>{record.amount ? formatKenyanCurrency(record.amount) : "Not recorded"}</strong></div>}<div><span>Last updated</span><strong>{record.updatedAt}</strong></div></div>
        {Object.keys(record.fields).length > 0 && <section className="record-fields"><h3>Additional fields</h3>{Object.entries(record.fields).filter(([key, value]) => value && !["name", "reference", "owner", "location", "status", "notes", "amount", "assignedDriver", "driverEmployeeId"].includes(key)).map(([key, value]) => <div key={key}><span>{key.replaceAll(/([A-Z])/g, " $1")}</span><strong>{value}</strong></div>)}</section>}
        <section className="record-notes"><h3>Notes</h3><p>{record.notes || "No notes have been added to this record."}</p><small>Change history is not available for generic module records.</small></section>
        <div className="record-drawer-actions">
          {canWrite && <><button className="button button-outline" onClick={onEdit}>Edit</button><SearchableSelect className="record-status-select" hideLabel label="Update record status" name={`record-status-${record.id}`} value={record.status} onChange={(value) => void updateStatus(value)} options={Array.from(new Set([...getModuleStatuses(module), record.status])).map((status) => ({ value: status, label: status }))} /><button className="button button-outline danger-action" onClick={onDelete}>Delete</button></>}
          {canWrite && isDriverEmployee && <button className="button button-primary" disabled={invitingDriver} onClick={() => {
            setInvitingDriver(true);
            setInviteMessage("");
            void onInviteDriver(record.id).then(setInviteMessage).catch((error: unknown) => {
              setInviteMessage(error instanceof Error ? error.message : "Driver invitation could not be sent.");
            }).finally(() => setInvitingDriver(false));
          }}>{invitingDriver ? "Sending invitation..." : "Invite as platform driver"}</button>}
          <button className="button button-outline" onClick={() => window.print()}><FileText size={14} /> Print</button>
        </div>
        {updateError && <p className="form-error" role="alert">{updateError}</p>}
        {inviteMessage && <p className="form-message" role="status">{inviteMessage}</p>}
      </section>
    </div>
  );
}

function CustomerPortal({
  trackingLookup,
  onTrackingLookup,
  onTrack,
}: {
  trackingLookup: string;
  onTrackingLookup: (value: string) => void;
  onTrack: (waybill: string) => void;
}) {
  return (
    <div className="portal-shell customer-portal">
      <div className="welcome-row page-title-row"><div><p className="eyebrow">Customer services / Tracking</p><h1>Track a shipment</h1><p className="page-intro">Enter the waybill number from your receipt to view its latest public tracking status.</p></div></div>
      <section className="panel portal-track-card"><div className="portal-card-icon"><MapPin size={18} /></div><div><h2>Waybill lookup</h2><p>Public tracking shows shipment progress without exposing customer contact details.</p><form className="tracking-search portal-track-search" onSubmit={(event) => { event.preventDefault(); onTrack(trackingLookup); }}><Package size={17} /><input aria-label="Waybill number" placeholder="Enter waybill number" value={trackingLookup} onChange={(event) => onTrackingLookup(event.target.value)} required /><button className="button button-primary">Track parcel <ArrowRight size={15} /></button></form></div></section>
      <section className="panel portal-access-info"><ShieldCheck size={18} /><div><h2>Customer account access</h2><p>Personal shipment history and online payments are not enabled. Use a waybill to track a shipment, or contact the organization for account support.</p></div></section>
    </div>
  );
}

function RiderPortal() {
  return (
    <div className="rider-app">
      <div className="welcome-row page-title-row"><div><p className="eyebrow">Courier operations / Rider workspace</p><h1>Rider assignments</h1><p className="page-intro">Review delivery work assigned to your rider profile.</p></div></div>
      <section className="panel portal-access-info"><ShieldCheck size={18} /><div><h2>Rider profile not linked</h2><p>Delivery assignments are not linked to this account yet. Ask a workspace administrator to connect your rider profile before recording delivery outcomes.</p><p>Delivery dispatch and assignment management remain available to authorized operations staff.</p></div></section>
    </div>
  );
}

function DriverPortal({
  shipments,
  manifests,
  onManifestAction,
}: {
  shipments: Shipment[];
  manifests: DispatchManifest[];
  onManifestAction: (manifestId: string, action: "dispatch" | "arrive" | "close", detail?: string) => void;
}) {
  const activeManifests = manifests.filter((manifest) => manifest.status === "Dispatched");
  return (
    <div className="rider-app driver-app">
      <div className="welcome-row page-title-row">
        <div><p className="eyebrow">Transport / Driver workspace</p><h1>My assigned trips</h1><p className="page-intro">Review your vehicle assignments, shipment waybills and confirm arrival at destination stations.</p></div>
      </div>
      {activeManifests.length === 0
        ? <section className="panel portal-access-info"><ShieldCheck size={18} /><div><h2>No active trips</h2><p>Trips assigned to your vehicle will appear here when dispatch is confirmed.</p></div></section>
        : <div className="driver-trip-list">{activeManifests.map((manifest) => {
          const manifestShipments = shipments.filter((shipment) => manifest.shipmentIds.includes(shipment.id));
          return <section className="panel driver-trip-card" key={manifest.id}>
            <div className="driver-trip-heading"><div><span className="eyebrow">{manifest.id}</span><h2>{manifest.route}</h2><p>{manifest.destination} · Vehicle {manifest.vehicle}</p></div><span className="status-badge dispatched"><i className="status-dot" /> In transit</span></div>
            <div className="driver-trip-shipments">{manifestShipments.map((shipment) => <div key={shipment.id}><Package size={15} /><strong>{shipment.id}</strong><span>{shipment.sender} → {shipment.recipient}</span></div>)}</div>
            <div className="driver-trip-actions"><span>{manifest.shipmentIds.length} shipment(s) assigned</span><button className="button button-primary" onClick={() => onManifestAction(manifest.id, "arrive")}>Confirm destination arrival <ArrowRight size={14} /></button></div>
          </section>;
        })}</div>}
    </div>
  );
}
