import { Activity, ArrowRight, Clock3, FileText, Package, ShieldCheck, Truck, Users, Warehouse } from "lucide-react";
import { ModuleEntry } from "../data/module-catalog";
import { ModuleRecord } from "../data/module-records";
import { formatKenyanCurrency, mombasaBoundRegistrations } from "../data/kenya";

type Props = {
  module: ModuleEntry;
  records: ModuleRecord[];
};

function WorkspaceStat({ label, value, detail, attention = false }: { label: string; value: string | number; detail: string; attention?: boolean }) {
  return (
    <article className={attention ? "needs-attention" : ""}>
      <a className="workspace-stat-link" href="#records">
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{detail}</small>
      </a>
    </article>
  );
}

function StatusSummary({ records }: { records: ModuleRecord[] }) {
  const statuses = Array.from(new Set(records.map((record) => record.status)));

  return (
    <div className="workspace-status-list">
      {statuses.map((status) => {
        const count = records.filter((record) => record.status === status).length;
        const width = records.length ? `${Math.max(8, count / records.length * 100)}%` : "0%";
        return (
          <div className="workspace-status-row" key={status}>
            <div><span>{status}</span><strong>{count}</strong></div>
            <i><b style={{ width }} /></i>
          </div>
        );
      })}
      {!records.length && <p className="workspace-empty">No records are available in this workspace yet.</p>}
    </div>
  );
}

function RecordList({ records, limit = 4 }: { records: ModuleRecord[]; limit?: number }) {
  if (!records.length) return <p className="workspace-empty">New records will appear here when they are added.</p>;

  return (
    <div className="workspace-record-list">
      {records.slice(0, limit).map((record) => (
        <div className="workspace-record-row" key={record.id}>
          <span className="workspace-record-icon"><FileText size={17} /></span>
          <span className="workspace-record-copy"><strong>{record.name}</strong><small>{record.reference} · {record.owner || "Unassigned"}</small></span>
          <span className="workspace-record-status">{record.status}</span>
        </div>
      ))}
    </div>
  );
}

export default function WorkspaceDashboard({ module, records }: Props) {
  const totalValue = records.reduce((sum, record) => sum + record.amount, 0);
  const activeCount = records.filter((record) => /active|in progress|approved|in stock|completed/i.test(record.status)).length;
  const attentionCount = records.filter((record) => /pending|overdue|review|required|failed|delayed/i.test(record.status)).length;

  if (module.groupKey === "finance-accounting" || module.groupKey === "sales-billing" || module.groupKey === "payroll") {
    const Icon = module.groupKey === "payroll" ? Users : module.groupKey === "sales-billing" ? FileText : Activity;
    return (
      <section className={`workspace-dashboard finance-dashboard ${module.groupKey}`}>
        <article className="workspace-feature-card">
          <div className="workspace-feature-heading"><span className="workspace-feature-icon"><Icon size={20} /></span><span><small>{module.groupTitle.toUpperCase()} · CURRENT VIEW</small><strong>{module.title}</strong></span></div>
          <p>Current local record value</p>
          <strong className="workspace-feature-total">{formatKenyanCurrency(totalValue)}</strong>
          <span className="workspace-feature-footnote">{records.length} record(s) · illustrative browser data</span>
        </article>
        <article className="workspace-insight-card">
          <div className="workspace-panel-heading"><span><strong>{module.groupKey === "payroll" ? "Payroll workflow" : module.groupKey === "sales-billing" ? "Billing status" : "Ledger status"}</strong><small>Calculated from this page&apos;s records</small></span><Clock3 size={18} /></div>
          <StatusSummary records={records} />
        </article>
        <article className="workspace-insight-card workspace-insight-wide">
          <div className="workspace-panel-heading"><span><strong>Latest activity</strong><small>Recent items in {module.title}</small></span><ArrowRight size={17} /></div>
          <RecordList records={records} />
        </article>
      </section>
    );
  }

  if (module.groupKey === "procurement") {
    return (
      <section className="workspace-dashboard procurement-dashboard">
        <article className="workspace-hero-card">
          <span className="workspace-feature-icon"><Package size={20} /></span>
          <div><small>PURCHASING WORKSPACE</small><h2>{module.title}</h2><p>Follow requests, approvals, and supplier commitments from one workspace.</p></div>
          <div className="workspace-hero-number"><strong>{attentionCount}</strong><span>Items needing review</span></div>
        </article>
        <article className="workspace-insight-card"><div className="workspace-panel-heading"><span><strong>Workflow status</strong><small>Purchasing records by current status</small></span><ArrowRight size={17} /></div><StatusSummary records={records} /></article>
        <article className="workspace-insight-card"><div className="workspace-panel-heading"><span><strong>Request queue</strong><small>Latest procurement records</small></span><Clock3 size={18} /></div><RecordList records={records} /></article>
      </section>
    );
  }

  if (module.groupKey === "inventory-assets") {
    return (
      <section className="workspace-dashboard inventory-dashboard">
        <div className="workspace-inventory-intro"><span className="workspace-feature-icon"><Warehouse size={20} /></span><div><small>STOCK & ASSET CONTROL</small><h2>{module.title}</h2><p>Review stock and asset records and identify items that need follow-up.</p></div></div>
        <div className="workspace-stat-row">
          <WorkspaceStat label="Records in view" value={records.length} detail="Current workspace" />
          <WorkspaceStat label="Active / available" value={activeCount} detail="Based on record status" />
          <WorkspaceStat label="Needs attention" value={attentionCount} detail="Review or reorder statuses" attention={attentionCount > 0} />
          <WorkspaceStat label="Recorded value" value={formatKenyanCurrency(totalValue)} detail="Where a value is recorded" />
        </div>
        <article className="workspace-insight-card"><div className="workspace-panel-heading"><span><strong>Stock and asset states</strong><small>Status distribution from this workspace</small></span><Package size={18} /></div><StatusSummary records={records} /></article>
      </section>
    );
  }

  if (module.title === "Vehicles") {
    const mombasaBound = records.filter((record) => mombasaBoundRegistrations.includes(record.name));
    const generalFleet = records.filter((record) => !mombasaBoundRegistrations.includes(record.name));
    return (
      <section className="workspace-dashboard fleet-dashboard">
        <article className="workspace-hero-card fleet-hero">
          <span className="workspace-feature-icon"><Truck size={20} /></span>
          <div><small>KENYA FLEET REGISTER</small><h2>Vehicle registry</h2><p>Registration records supplied for the general fleet and Mombasa-bound buses.</p></div>
          <div className="workspace-hero-number"><strong>{records.length}</strong><span>Listed vehicles</span></div>
        </article>
        <div className="workspace-stat-row">
          <WorkspaceStat label="General fleet" value={generalFleet.length} detail="Vehicle registrations" />
          <WorkspaceStat label="Mombasa-bound buses" value={mombasaBound.length} detail="Vehicle registrations" />
          <WorkspaceStat label="Active records" value={activeCount} detail="Registry status" />
          <WorkspaceStat label="Data source" value="Local" detail="Illustrative register" />
        </div>
        <article className="workspace-insight-card workspace-insight-wide">
          <div className="workspace-panel-heading"><span><strong>Vehicle registrations</strong><small>Fleet allocation from the provided Kenyan vehicle list</small></span><Truck size={18} /></div>
          <div className="workspace-vehicle-list">
            {records.map((record) => (
              <div key={record.id}>
                <strong>{record.fields["Vehicle registration"] || record.name}</strong>
                <span>{record.fields["Fleet assignment"] || "General fleet"}</span>
                <span>{record.status}</span>
              </div>
            ))}
            {!records.length && <p className="workspace-empty">No vehicle registrations have been added.</p>}
          </div>
        </article>
      </section>
    );
  }

  if (module.groupKey === "fleet-transport") {
    return (
      <section className="workspace-dashboard fleet-dashboard">
        <article className="workspace-hero-card fleet-hero">
          <span className="workspace-feature-icon"><Truck size={20} /></span>
          <div><small>FLEET OPERATIONS</small><h2>{module.title}</h2><p>Coordinate vehicle, driver, and route records for this workspace.</p></div>
          <div className="workspace-hero-number"><strong>{activeCount}</strong><span>Active / in progress</span></div>
        </article>
        <div className="workspace-fleet-grid">
          <article className="workspace-insight-card"><div className="workspace-panel-heading"><span><strong>Fleet status</strong><small>Current record breakdown</small></span><Activity size={18} /></div><StatusSummary records={records} /></article>
          <article className="workspace-insight-card"><div className="workspace-panel-heading"><span><strong>Latest fleet records</strong><small>Drivers, vehicles, and trips</small></span><Truck size={18} /></div><RecordList records={records} /></article>
        </div>
      </section>
    );
  }

  if (module.groupKey === "human-resources") {
    return (
      <section className="workspace-dashboard people-dashboard">
        <div className="workspace-inventory-intro"><span className="workspace-feature-icon"><Users size={20} /></span><div><small>PEOPLE OPERATIONS</small><h2>{module.title}</h2><p>Review workforce records, ownership, and workflow status.</p></div></div>
        <div className="workspace-stat-row">
          <WorkspaceStat label="People records" value={records.length} detail="Current workspace only" />
          <WorkspaceStat label="Active / completed" value={activeCount} detail="Based on record status" />
          <WorkspaceStat label="Awaiting action" value={attentionCount} detail="Pending and review statuses" attention={attentionCount > 0} />
          <WorkspaceStat label="Locations represented" value={new Set(records.map((record) => record.location).filter(Boolean)).size} detail="In this record set" />
        </div>
        <article className="workspace-insight-card"><div className="workspace-panel-heading"><span><strong>People workflow</strong><small>{module.title} records and responsible teams</small></span><Users size={18} /></div><RecordList records={records} /></article>
      </section>
    );
  }

  if (module.groupKey === "documents-workflows") {
    return (
      <section className="workspace-dashboard workflow-dashboard">
        <article className="workspace-hero-card">
          <span className="workspace-feature-icon"><FileText size={20} /></span>
          <div><small>WORK QUEUE</small><h2>{module.title}</h2><p>Track work items through their current review and completion states.</p></div>
          <div className="workspace-hero-number"><strong>{attentionCount}</strong><span>Pending / review</span></div>
        </article>
        <div className="workspace-kanban">
          {["Pending", "In progress", "Completed"].map((stage) => {
            const matches = records.filter((record) => record.status.toLowerCase().includes(stage.toLowerCase()));
            return <article key={stage}><div><span className={`workflow-stage-dot ${stage.toLowerCase().replace(" ", "-")}`} /><strong>{stage}</strong><small>{matches.length}</small></div><RecordList records={matches} limit={3} /></article>;
          })}
        </div>
      </section>
    );
  }

  if (module.groupKey === "customers-crm") {
    return (
      <section className="workspace-dashboard customer-dashboard">
        <div className="workspace-hero-card">
          <span className="workspace-feature-icon"><Users size={20} /></span>
          <div><small>CUSTOMER RELATIONSHIPS</small><h2>{module.title}</h2><p>Keep customer accounts and service records organized across locations.</p></div>
          <div className="workspace-hero-number"><strong>{records.length}</strong><span>Local records</span></div>
        </div>
        <div className="workspace-customer-cards">
          {records.slice(0, 3).map((record) => <article key={record.id}><span className="workspace-customer-avatar">{record.owner.split(" ").map((part) => part[0]).slice(0, 2).join("") || "NC"}</span><span><strong>{record.name}</strong><small>{record.location || "No location recorded"}</small></span><i>{record.status}</i></article>)}
          {!records.length && <p className="workspace-empty">Customer records will appear here when added.</p>}
        </div>
      </section>
    );
  }

  if (module.groupKey === "reports-analytics") {
    return (
      <section className="workspace-dashboard reports-dashboard">
        <div className="workspace-inventory-intro"><span className="workspace-feature-icon"><Activity size={20} /></span><div><small>REPORTING WORKSPACE</small><h2>{module.title}</h2><p>Explore the current report records and their review status.</p></div></div>
        <div className="workspace-report-layout">
          <article className="workspace-insight-card"><div className="workspace-panel-heading"><span><strong>Record status distribution</strong><small>{records.length} report record(s) in this view</small></span><Activity size={18} /></div><StatusSummary records={records} /></article>
          <article className="workspace-insight-card"><div className="workspace-panel-heading"><span><strong>Recent report activity</strong><small>Available records in this module</small></span><FileText size={18} /></div><RecordList records={records} /></article>
        </div>
      </section>
    );
  }

  if (module.groupKey === "administration") {
    return (
      <section className="workspace-dashboard admin-dashboard">
        <article className="workspace-admin-callout"><span className="workspace-feature-icon"><ShieldCheck size={20} /></span><div><small>ADMINISTRATION & SECURITY</small><h2>{module.title}</h2><p>Policy and access previews are local only. Production access controls must be enforced by an authenticated server.</p></div><span className="workspace-demo-pill">DEMO POLICY</span></article>
        <div className="workspace-stat-row">
          <WorkspaceStat label="Records in view" value={records.length} detail="Current local dataset" />
          <WorkspaceStat label="Active / enabled" value={activeCount} detail="Based on record status" />
          <WorkspaceStat label="Needs review" value={attentionCount} detail="Based on record status" attention={attentionCount > 0} />
          <WorkspaceStat label="Workspace owner" value="Neno" detail="Local preview only" />
        </div>
        <article className="workspace-insight-card"><div className="workspace-panel-heading"><span><strong>Policy activity</strong><small>Current local administration records</small></span><ShieldCheck size={18} /></div><RecordList records={records} /></article>
      </section>
    );
  }

  return (
    <section className="workspace-dashboard default-dashboard">
      <div className="workspace-inventory-intro"><span className="workspace-feature-icon"><Activity size={20} /></span><div><small>{module.groupTitle.toUpperCase()}</small><h2>{module.title}</h2><p>Review the latest records and their current status.</p></div></div>
      <div className="workspace-report-layout"><article className="workspace-insight-card"><div className="workspace-panel-heading"><span><strong>Status overview</strong><small>Calculated from records on this page</small></span><Activity size={18} /></div><StatusSummary records={records} /></article><article className="workspace-insight-card"><div className="workspace-panel-heading"><span><strong>Recent records</strong><small>{records.length} local record(s)</small></span><FileText size={18} /></div><RecordList records={records} /></article></div>
    </section>
  );
}
