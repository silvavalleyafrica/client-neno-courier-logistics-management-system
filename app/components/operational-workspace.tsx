"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Package,
  Plus,
  ScanLine,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { ModuleEntry } from "../data/module-catalog";
import {
  DeliveryAssignment,
  DeliveryStatus,
  DispatchManifest,
  Shipment,
  ShipmentStatus,
} from "../data/operations";
import { allVehicleRegistrations, formatKenyanDateTime } from "../data/kenya";

type StationSummary = { name: string; location: string; status: string };

type Props = {
  module: ModuleEntry;
  shipments: Shipment[];
  stations: StationSummary[];
  manifests: DispatchManifest[];
  deliveries: DeliveryAssignment[];
  canWrite: boolean;
  activeRole: string;
  onTransition: (waybill: string, status: ShipmentStatus, detail: string, location?: string) => void;
  onCreateManifest: (manifest: DispatchManifest) => void;
  onManifestAction: (manifestId: string, action: "dispatch" | "arrive" | "close", detail?: string) => void;
  onCreateDelivery: (assignment: DeliveryAssignment) => void;
  onDeliveryAction: (assignmentId: string, status: DeliveryStatus, recipientName: string, proofNotes: string) => void;
  onNotify: (message: string) => void;
};

const localTimestamp = () => formatKenyanDateTime();
const currentTime = () => new Date().toISOString().slice(0, 16);

function PageHeader({ module, children }: { module: ModuleEntry; children?: React.ReactNode }) {
  return (
    <div className="welcome-row page-title-row">
      <div>
        <p className="eyebrow">{module.groupTitle} / {module.title}</p>
        <h1>{module.title}</h1>
        <p className="page-intro">Operational records and shipment events are stored in your organization&apos;s dedicated tenant database.</p>
      </div>
      {children}
    </div>
  );
}

function DataTable({ shipments, onTransition, canWrite, mode }: {
  shipments: Shipment[];
  onTransition: Props["onTransition"];
  canWrite: boolean;
  mode: "incoming" | "outgoing" | "collection" | "exceptions" | "returns" | "transfers";
}) {
  const [query, setQuery] = useState("");
  const [station, setStation] = useState("All stations");
  const [note, setNote] = useState("");
  const [sortKey, setSortKey] = useState<"id" | "recipient" | "from" | "station" | "status" | "date">("date");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const filtered = useMemo(() => shipments.filter((shipment) => {
    const text = `${shipment.id} ${shipment.sender} ${shipment.recipient} ${shipment.from} ${shipment.to} ${shipment.station}`.toLowerCase();
    const searchMatches = text.includes(query.toLowerCase().trim());
    const stationMatches = station === "All stations" || shipment.station === station;
    return searchMatches && stationMatches;
  }).sort((a, b) => a[sortKey].localeCompare(b[sortKey], undefined, { numeric: true, sensitivity: "base" }) * (sortDirection === "asc" ? 1 : -1)), [shipments, query, station, sortKey, sortDirection]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visiblePage = Math.min(currentPage, pageCount);
  const pageRows = filtered.slice((visiblePage - 1) * pageSize, visiblePage * pageSize);
  const title = {
    incoming: "Inbound parcels",
    outgoing: "Outbound parcels",
    collection: "Awaiting recipient handover",
    exceptions: "Open exceptions",
    returns: "Return queue",
    transfers: "Eligible station transfers",
  }[mode];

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

  function actionFor(shipment: Shipment) {
    if (mode === "incoming") {
      const confirmingHandover = shipment.status === "Arrived at destination station";
      return <button className="button button-outline button-small" disabled={!canWrite} onClick={() => onTransition(
        shipment.id,
        confirmingHandover ? "At pickup station" : "Arrived at destination station",
        confirmingHandover ? "Station verified parcel receipt; parcel is available for recipient collection. In-app notice queued." : "Station arrival recorded; receiving verification is pending.",
        shipment.station,
      )}><Check size={14} /> {confirmingHandover ? "Verify receipt & notify" : "Record arrival"}</button>;
    }
    if (mode === "outgoing") {
      return <button className="button button-outline button-small" disabled={!canWrite} onClick={() => onTransition(shipment.id, "Ready for dispatch", "Parcel verified and staged for dispatch.", shipment.station)}><Check size={14} /> Stage parcel</button>;
    }
    if (mode === "collection") {
      return <form className="inline-workflow-form" onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const name = String(form.get("recipientName")).trim();
        const code = String(form.get("collectionCode")).trim();
        if (!name || !code) return;
        onTransition(shipment.id, "Delivered", `Station handover recorded for ${name}.`, shipment.station);
        setNote(`${shipment.id} collection recorded.`);
      }}>
        <input aria-label={`Recipient name for ${shipment.id}`} name="recipientName" placeholder="Recipient name" required />
        <input aria-label={`Collection code for ${shipment.id}`} name="collectionCode" placeholder="Collection reference" required />
        <button className="button button-outline button-small" disabled={!canWrite}><Check size={14} /> Confirm collection</button>
      </form>;
    }
    if (mode === "exceptions") {
      return <select disabled={!canWrite} aria-label={`Exception action for ${shipment.id}`} value={shipment.status} onChange={(event) => onTransition(shipment.id, event.target.value as ShipmentStatus, "Exception status updated by station operations.", shipment.station)}>
        {["Delayed", "Damaged", "Lost", "On hold", "Returned", "Processing"].map((status) => <option key={status}>{status}</option>)}
      </select>;
    }
    if (mode === "returns") {
      return <select disabled={!canWrite} aria-label={`Return action for ${shipment.id}`} value={shipment.status} onChange={(event) => onTransition(shipment.id, event.target.value as ShipmentStatus, "Return handling status updated.", shipment.station)}>
        {["Returned", "Processing", "Delivered"].map((status) => <option key={status}>{status}</option>)}
      </select>;
    }
    return <span className="muted-cell">Transfer via manifest workspace</span>;
  }

  return (
    <section className="panel full-table-panel">
      <div className="panel-heading workflow-panel-heading">
        <div><h2>{title}</h2><p>{filtered.length} linked shipment(s) · tenant database</p></div>
        {note && <span role="status" className="workflow-success">{note}</span>}
      </div>
      <div className="table-toolbar">
        <label className="search-field module-search"><Package size={15} /><input aria-label={`Search ${title}`} value={query} onChange={(event) => { setQuery(event.target.value); setCurrentPage(1); }} placeholder="Search waybill, person or station" /></label>
        <div className="toolbar-actions">
          <label className="select-button filter-select">Station
          <select aria-label="Filter by station" value={station} onChange={(event) => { setStation(event.target.value); setCurrentPage(1); }}>
            <option>All stations</option>{Array.from(new Set(shipments.map((item) => item.station))).filter(Boolean).map((name) => <option key={name}>{name}</option>)}
          </select>
          </label>
          <label className="select-button page-size-select"><span>Rows</span><select aria-label="Rows per page" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setCurrentPage(1); }}><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option></select></label>
        </div>
      </div>
      <div className="table-scroll">
        <table className="shipment-table">
          <thead><tr><th>#</th><th>{sortHeading("Waybill", "id")}</th><th>{sortHeading("Sender → Recipient", "recipient")}</th><th>{sortHeading("Route", "from")}</th><th>{sortHeading("Station", "station")}</th><th>{sortHeading("Status", "status")}</th><th>{sortHeading("Last updated", "date")}</th><th>Action</th></tr></thead>
          <tbody>{pageRows.map((shipment, index) => <tr key={shipment.id}>
            <td>{(visiblePage - 1) * pageSize + index + 1}</td><td><strong>{shipment.id}</strong></td><td>{shipment.sender} → {shipment.recipient}</td><td>{shipment.from} → {shipment.to}</td><td>{shipment.station}</td><td><span className={`status-badge ${shipment.status.toLowerCase().replaceAll(" ", "-")}`}>{shipment.status}</span></td><td>{shipment.date}</td><td>{actionFor(shipment)}</td>
          </tr>)}
          {pageRows.length === 0 && <tr><td className="empty-row" colSpan={8}>No matching shipment records.</td></tr>}</tbody>
        </table>
      </div>
      <div className="table-pagination"><span>Showing <strong>{filtered.length ? (visiblePage - 1) * pageSize + 1 : 0}–{Math.min(visiblePage * pageSize, filtered.length)}</strong> of <strong>{filtered.length}</strong> shipments</span><div><button className="pagination-button" disabled={visiblePage === 1} onClick={() => setCurrentPage(visiblePage - 1)}><ChevronLeft size={14} /> Previous</button><span className="page-count">{visiblePage} / {pageCount}</span><button className="pagination-button" disabled={visiblePage === pageCount} onClick={() => setCurrentPage(visiblePage + 1)}>Next <ChevronRight size={14} /></button></div></div>
    </section>
  );
}

function ParcelProcessing({ module, shipments, canWrite, onTransition, onNotify }: Pick<Props, "module" | "shipments" | "canWrite" | "onTransition" | "onNotify">) {
  const [waybill, setWaybill] = useState("");
  const [batch, setBatch] = useState("");
  const [condition, setCondition] = useState("Good");
  const [matched, setMatched] = useState<Shipment | null>(null);
  const [error, setError] = useState("");

  function scan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const shipment = shipments.find((item) => item.id.toLowerCase() === waybill.trim().toLowerCase());
    setMatched(shipment ?? null);
    setError(shipment ? "" : "No shipment matches this waybill. Verify the number or create the booking first.");
  }

  function update(status: ShipmentStatus) {
    if (!matched) return;
    const detail = `Parcel ${status.toLowerCase()}${batch ? ` in batch ${batch}` : ""}; condition: ${condition}.`;
    onTransition(matched.id, status, detail, matched.from);
    setMatched({ ...matched, status });
    onNotify(`${matched.id}: ${status.toLowerCase()} recorded.`);
  }

  return (
    <>
      <PageHeader module={module} />
      <div className="workflow-layout">
        <section className="panel workflow-card">
          <div className="panel-heading"><div><h2><ScanLine size={17} /> Verify parcel</h2><p>Look up a shipment by its assigned waybill.</p></div><span className="demo-badge">WAYBILL LOOKUP</span></div>
          <form className="workflow-form" onSubmit={scan}>
            <label>Waybill number<input required value={waybill} onChange={(event) => setWaybill(event.target.value)} placeholder="NNC-2026-08421" /></label>
            <div className="workflow-two-col">
              <label>Batch / bag reference<input value={batch} onChange={(event) => setBatch(event.target.value)} placeholder="e.g. BAG-ACC-042" /></label>
              <label>Parcel condition<select value={condition} onChange={(event) => setCondition(event.target.value)}><option>Good</option><option>Packaging damaged</option><option>Contents inspection required</option><option>Unidentified</option></select></label>
            </div>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button button-primary"><ScanLine size={15} /> Verify shipment</button>
          </form>
          {matched && <div className="scan-result"><strong>{matched.id}</strong><span>{matched.sender} → {matched.recipient}</span><span>{matched.from} → {matched.to}</span><span>Current status: {matched.status}</span><div className="workflow-actions">
            <button className="button button-outline" disabled={!canWrite} onClick={() => update("Received")}>Receive</button>
            <button className="button button-outline" disabled={!canWrite} onClick={() => update("Sorted")}>Sort to destination</button>
            <button className="button button-outline" disabled={!canWrite || condition === "Good"} onClick={() => update(condition === "Unidentified" ? "On hold" : "Damaged")}>{condition === "Unidentified" ? "Hold unidentified parcel" : "Report damaged"}</button>
          </div></div>}
        </section>
        <section className="panel workflow-card">
          <div className="panel-heading"><div><h2>Processing queue</h2><p>Shipments requiring receipt or sorting.</p></div></div>
          <div className="workflow-queue">{shipments.filter((item) => ["Booked", "Processing", "Received", "Sorted", "On hold", "Damaged"].includes(item.status)).map((item) => <div key={item.id}><Package size={15} /><span><strong>{item.id}</strong><small>{item.from} → {item.to} · {item.status}</small></span></div>)}</div>
          <p className="workflow-note"><ShieldCheck size={14} /> Each scan action adds a timestamped status event to shipment history. Batch closure and physical scanner integrations need a server/device connection.</p>
        </section>
      </div>
    </>
  );
}

function DispatchWorkspace({ module, shipments, stations, manifests, canWrite, onCreateManifest, onManifestAction }: Pick<Props, "module" | "shipments" | "stations" | "manifests" | "canWrite" | "onCreateManifest" | "onManifestAction">) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [destinationFilter, setDestinationFilter] = useState("");
  const [error, setError] = useState("");
  const [discrepancyNotes, setDiscrepancyNotes] = useState<Record<string, string>>({});
  const eligible = shipments.filter((shipment) =>
    ["Received", "Processing", "Sorted", "Ready for dispatch"].includes(shipment.status)
    && (!destinationFilter || shipment.station === destinationFilter)
    && !manifests.some((manifest) => manifest.shipmentIds.includes(shipment.id) && ["Draft", "Dispatched"].includes(manifest.status)),
  );

  function submitManifest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedIds.length === 0) {
      setError("Select at least one shipment before creating a manifest.");
      return;
    }
    const values = new FormData(event.currentTarget);
    const destination = String(values.get("destination"));
    if (selectedIds.some((waybill) => !eligible.some((shipment) => shipment.id === waybill && shipment.station === destination))) {
      setError("Every selected parcel must be routed through its assigned destination station. Review the destination filter.");
      return;
    }
    const reference = `MAN-${new Date().getFullYear()}-${String(manifests.length + 1).padStart(5, "0")}`;
    const manifest: DispatchManifest = {
      id: reference,
      destination,
      shipmentIds: selectedIds,
      vehicle: String(values.get("vehicle")).trim(),
      driver: String(values.get("driver")).trim(),
      driverPhone: String(values.get("driverPhone")).trim(),
      route: String(values.get("route")).trim(),
      departureAt: String(values.get("departureAt")),
      expectedArrival: String(values.get("expectedArrival")),
      status: "Draft",
      createdAt: localTimestamp(),
    };
    if (!manifest.vehicle || !manifest.driver || !manifest.route) {
      setError("Vehicle, driver and route are required.");
      return;
    }
    setError("");
    onCreateManifest(manifest);
    setSelectedIds([]);
  }

  return (
    <>
      <PageHeader module={module}><span className="workflow-state-pill"><Truck size={15} /> {manifests.length} manifests</span></PageHeader>
      <div className="workflow-layout dispatch-layout">
        <section className="panel workflow-card">
          <div className="panel-heading"><div><h2>Create dispatch manifest</h2><p>Select parcels, destination, vehicle, driver and route.</p></div></div>
          <form className="workflow-form" onSubmit={submitManifest}>
            <div className="workflow-two-col">
              <label>Receiving station<select name="destination" required value={destinationFilter} onChange={(event) => { setDestinationFilter(event.target.value); setSelectedIds([]); }}><option value="">Select station</option>{stations.filter((station) => station.status !== "Closed").map((station) => <option key={station.name}>{station.name}</option>)}</select></label>
              <label>Vehicle / registration<input name="vehicle" list="kenya-vehicle-registrations" required placeholder="Select or enter a registration" /><datalist id="kenya-vehicle-registrations">{allVehicleRegistrations.map((registration) => <option key={registration} value={registration} />)}</datalist></label>
              <label>Driver<input name="driver" required placeholder="Assigned driver" /></label>
              <label>Driver phone<input name="driverPhone" type="tel" placeholder="+254 7XX XXX XXX" /></label>
              <label>Route<input name="route" required placeholder="Nairobi → Mombasa" /></label>
              <label>Departure time<input name="departureAt" type="datetime-local" defaultValue={currentTime()} required /></label>
              <label>Expected arrival<input name="expectedArrival" type="datetime-local" required /></label>
            </div>
            <fieldset className="shipment-picker"><legend>Available parcels ({eligible.length})</legend>{eligible.length ? eligible.map((shipment) => <label key={shipment.id}><input type="checkbox" checked={selectedIds.includes(shipment.id)} onChange={() => setSelectedIds((ids) => ids.includes(shipment.id) ? ids.filter((id) => id !== shipment.id) : [...ids, shipment.id])} /><span><strong>{shipment.id}</strong><small>{shipment.from} → {shipment.to} · {shipment.status}</small></span><b>{shipment.station}</b></label>) : <p>No unassigned, dispatch-ready shipments.</p>}</fieldset>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button button-primary" disabled={!canWrite}><Plus size={15} /> Create draft manifest</button>
          </form>
        </section>
        <section className="workflow-manifests">{manifests.length === 0 && <div className="panel empty-workflow"><ClipboardCheck size={23} /><strong>No manifests yet</strong><span>Create a draft to group parcels and assign a trip.</span></div>}
          {manifests.map((manifest) => <article className="panel workflow-card manifest-card" key={manifest.id}>
            <div className="manifest-head"><div><span className="eyebrow">MANIFEST</span><h2>{manifest.id}</h2><p>{manifest.route}</p></div><span className={`status-badge ${manifest.status.toLowerCase()}`}>{manifest.status}</span></div>
            <div className="manifest-info"><div><span>Destination</span><strong>{manifest.destination}</strong></div><div><span>Vehicle</span><strong>{manifest.vehicle}</strong></div><div><span>Driver</span><strong>{manifest.driver}</strong></div><div><span>Parcels</span><strong>{manifest.shipmentIds.length}</strong></div><div><span>Departure</span><strong>{manifest.departureAt || "Not set"}</strong></div><div><span>ETA</span><strong>{manifest.expectedArrival || "Not set"}</strong></div></div>
            <details><summary>Manifest parcels</summary>{manifest.shipmentIds.map((id) => <div className="manifest-parcel" key={id}><Package size={14} />{id}</div>)}</details>
            {manifest.discrepancyNotes && <p className="form-error">Receiving discrepancy: {manifest.discrepancyNotes}</p>}
            {canWrite && <div className="workflow-actions">
              {manifest.status === "Draft" && <button className="button button-primary button-small" onClick={() => onManifestAction(manifest.id, "dispatch")}>Confirm dispatch</button>}
              {manifest.status === "Dispatched" && <div className="manifest-receive"><label>Receiving discrepancy (optional)<input value={discrepancyNotes[manifest.id] ?? ""} onChange={(event) => setDiscrepancyNotes((current) => ({ ...current, [manifest.id]: event.target.value }))} placeholder="Missing or damaged parcels, otherwise leave blank" /></label><button className="button button-primary button-small" onClick={() => onManifestAction(manifest.id, "arrive", discrepancyNotes[manifest.id])}>Confirm arrival at {manifest.destination}</button></div>}
              {manifest.status === "Arrived" && <button className="button button-outline button-small" onClick={() => onManifestAction(manifest.id, "close")}>Close manifest</button>}
            </div>}
          </article>)}
        </section>
      </div>
      <p className="workflow-note"><ShieldCheck size={14} /> Parcels on active manifests are locked against duplicate dispatch. Dispatch, receipt and discrepancy events update the same waybill records.</p>
    </>
  );
}

function DeliveriesWorkspace({ module, shipments, deliveries, canWrite, onCreateDelivery, onDeliveryAction }: Pick<Props, "module" | "shipments" | "deliveries" | "canWrite" | "onCreateDelivery" | "onDeliveryAction">) {
  const [error, setError] = useState("");
  const eligible = shipments.filter((shipment) => ["Awaiting collection", "At pickup station", "Arrived at destination station", "Delivery attempted"].includes(shipment.status) && !deliveries.some((job) => job.waybill === shipment.id && ["Assigned", "Out for delivery"].includes(job.status)));

  function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const waybill = String(values.get("waybill"));
    const shipment = eligible.find((item) => item.id === waybill);
    if (!shipment) {
      setError("Select an eligible shipment that is not already assigned to an active delivery.");
      return;
    }
    const rider = String(values.get("rider")).trim();
    const assignment: DeliveryAssignment = {
      id: `DLV-${waybill}-${deliveries.length + 1}`,
      waybill,
      rider,
      riderPhone: String(values.get("riderPhone")).trim(),
      route: `${shipment.station} → ${shipment.deliveryAddress || shipment.to}`,
      instructions: String(values.get("instructions")).trim(),
      scheduledAt: String(values.get("scheduledAt")),
      status: "Assigned",
      attemptCount: 0,
    };
    setError("");
    onCreateDelivery(assignment);
    event.currentTarget.reset();
  }

  return (
    <>
      <PageHeader module={module} />
      <div className="workflow-layout">
        <section className="panel workflow-card">
          <div className="panel-heading"><div><h2>Assign delivery run</h2><p>Assign an unassigned parcel to a rider and scheduled route.</p></div></div>
          <form className="workflow-form" onSubmit={assign}>
            <label>Eligible shipment<select name="waybill" required defaultValue=""><option value="" disabled>Select shipment</option>{eligible.map((shipment) => <option key={shipment.id} value={shipment.id}>{shipment.id} · {shipment.recipient} · {shipment.status}</option>)}</select></label>
            <label>Rider / delivery agent<input name="rider" required placeholder="Rider name or staff reference" /></label>
            <label>Rider phone<input name="riderPhone" type="tel" placeholder="+254 7XX XXX XXX" /></label>
            <label>Scheduled delivery<input name="scheduledAt" type="datetime-local" defaultValue={currentTime()} required /></label>
            <label>Delivery instructions<textarea name="instructions" rows={3} placeholder="Safe handover instructions" /></label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button button-primary" disabled={!canWrite}><Truck size={15} /> Assign rider</button>
          </form>
        </section>
        <section className="panel workflow-card">
          <div className="panel-heading"><div><h2>Delivery assignments</h2><p>Record attempts and recipient confirmation.</p></div><span>{deliveries.length} total</span></div>
          <div className="delivery-assignment-list">{deliveries.map((assignment) => {
            const shipment = shipments.find((item) => item.id === assignment.waybill);
            return <article key={assignment.id}>
              <div className="manifest-head"><div><span className="eyebrow">{assignment.id}</span><h3>{assignment.waybill}</h3><p>{shipment?.recipient ?? "Shipment record not found"} · Rider {assignment.rider}</p></div><span className={`status-badge ${assignment.status.toLowerCase().replaceAll(" ", "-")}`}>{assignment.status}</span></div>
              <div className="manifest-info"><div><span>Route</span><strong>{assignment.route}</strong></div><div><span>Scheduled</span><strong>{assignment.scheduledAt}</strong></div><div><span>Attempts</span><strong>{assignment.attemptCount}</strong></div></div>
              {assignment.instructions && <p className="workflow-note">{assignment.instructions}</p>}
              {["Assigned", "Delivery attempted"].includes(assignment.status) && canWrite && <button className="button button-outline button-small" onClick={() => onDeliveryAction(assignment.id, "Out for delivery", "", "")}>{assignment.status === "Delivery attempted" ? "Retry delivery" : "Start delivery run"}</button>}
              {["Assigned", "Out for delivery", "Delivery attempted"].includes(assignment.status) && canWrite && <form className="delivery-outcome-form" onSubmit={(event) => {
                event.preventDefault();
                const values = new FormData(event.currentTarget);
                const status = String(values.get("outcome")) as DeliveryStatus;
                onDeliveryAction(assignment.id, status, String(values.get("recipientName")).trim(), String(values.get("proofNotes")).trim());
              }}>
                <label>Outcome<select name="outcome"><option value="Delivered">Delivered</option><option value="Delivery attempted">Attempted — not delivered</option><option value="Returned to station">Return to station</option></select></label>
                <label>Recipient / contact name<input name="recipientName" placeholder="Required for delivery; leave blank for failed attempt" /></label>
                <label>Proof / attempt notes<textarea name="proofNotes" rows={2} placeholder="Describe handover or reason delivery failed" required /></label>
                <button className="button button-primary button-small"><Check size={14} /> Record outcome</button>
              </form>}
              {assignment.proofNotes && <p className="workflow-note">Outcome details: {assignment.recipientName ? `${assignment.recipientName} · ` : ""}{assignment.proofNotes}</p>}
            </article>;
          })}
          {deliveries.length === 0 && <div className="empty-workflow"><Truck size={22} /><strong>No assigned deliveries</strong><span>Create an assignment from an eligible shipment.</span></div>}
          </div>
        </section>
      </div>
      <p className="workflow-note"><ShieldCheck size={14} /> Record the handover recipient and delivery notes. Photo or signature proof requires a configured secure file-storage provider.</p>
    </>
  );
}

export default function OperationalWorkspace(props: Props) {
  const { module, shipments, stations, canWrite, onTransition } = props;
  if (module.title === "Parcel Processing") return <ParcelProcessing module={module} shipments={shipments} canWrite={canWrite} onTransition={onTransition} onNotify={props.onNotify} />;
  if (module.title === "Dispatch & Manifests") return <DispatchWorkspace {...props} />;
  if (module.title === "Deliveries") return <DeliveriesWorkspace {...props} />;
  if (module.title === "Pickup & Collection") {
    return <><PageHeader module={module} /><DataTable mode="collection" shipments={shipments.filter((shipment) => ["At pickup station", "Awaiting collection"].includes(shipment.status))} onTransition={onTransition} canWrite={canWrite} /></>;
  }
  if (["Station Incoming Shipments", "Incoming Shipments"].includes(module.title)) {
    return <><PageHeader module={module} /><DataTable mode="incoming" shipments={shipments.filter((shipment) => ["Dispatched", "In transit", "Arrived at destination station"].includes(shipment.status))} onTransition={onTransition} canWrite={canWrite} /></>;
  }
  if (module.title === "Station Collections") {
    return <><PageHeader module={module} /><DataTable mode="collection" shipments={shipments.filter((shipment) => ["At pickup station", "Awaiting collection"].includes(shipment.status))} onTransition={onTransition} canWrite={canWrite} /></>;
  }
  if (["Outgoing Shipments"].includes(module.title)) {
    return <><PageHeader module={module} /><DataTable mode="outgoing" shipments={shipments.filter((shipment) => ["Booked", "Received", "Processing", "Sorted"].includes(shipment.status))} onTransition={onTransition} canWrite={canWrite} /></>;
  }
  if (["Inter-Station Transfers"].includes(module.title)) {
    return <TransferWorkspace module={module} shipments={shipments} stations={stations} canWrite={canWrite} onTransition={onTransition} />;
  }
  if (["Exceptions & Claims"].includes(module.title)) {
    return <><PageHeader module={module} /><DataTable mode="exceptions" shipments={shipments.filter((shipment) => ["Delayed", "Delivery attempted", "Damaged", "Lost", "On hold"].includes(shipment.status))} onTransition={onTransition} canWrite={canWrite} /></>;
  }
  if (["Returns Management"].includes(module.title)) {
    return <><PageHeader module={module} /><DataTable mode="returns" shipments={shipments.filter((shipment) => ["Returned", "Damaged", "Delivery attempted"].includes(shipment.status))} onTransition={onTransition} canWrite={canWrite} /></>;
  }
  if (module.title === "Station Reconciliation") {
    const pickup = shipments.filter((shipment) => ["At pickup station", "Awaiting collection"].includes(shipment.status));
    return <><PageHeader module={module} /><DataTable mode="collection" shipments={pickup} onTransition={onTransition} canWrite={canWrite} /></>;
  }
  return <><PageHeader module={module} /><DataTable mode="transfers" shipments={shipments} onTransition={onTransition} canWrite={canWrite} /></>;
}

function TransferWorkspace({ module, shipments, stations, canWrite, onTransition }: {
  module: ModuleEntry;
  shipments: Shipment[];
  stations: StationSummary[];
  canWrite: boolean;
  onTransition: Props["onTransition"];
}) {
  const eligible = shipments.filter((shipment) => ["Received", "Processing", "Sorted", "At pickup station", "Awaiting collection"].includes(shipment.status));
  const [message, setMessage] = useState("");
  function transfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const shipment = shipments.find((item) => item.id === values.get("waybill"));
    const destination = String(values.get("destination"));
    if (!shipment || !destination || destination === shipment.station) {
      setMessage("Choose a shipment and a different destination station.");
      return;
    }
    onTransition(shipment.id, "In transit", `Inter-station transfer initiated to ${destination}.`, shipment.station);
    setMessage(`${shipment.id} transfer is in transit to ${destination}.`);
    event.currentTarget.reset();
  }
  return <><PageHeader module={module} /><section className="workflow-layout">
    <article className="panel workflow-card"><div className="panel-heading"><div><h2>Start station transfer</h2><p>Transfer updates the shared waybill history.</p></div></div><form className="workflow-form" onSubmit={transfer}>
      <label>Shipment<select name="waybill" required defaultValue=""><option value="" disabled>Select eligible parcel</option>{eligible.map((item) => <option value={item.id} key={item.id}>{item.id} · {item.station} · {item.status}</option>)}</select></label>
      <label>Receiving station<select name="destination" required defaultValue=""><option value="" disabled>Select station</option>{stations.filter((item) => item.status !== "Closed").map((item) => <option key={item.name}>{item.name}</option>)}</select></label>
      <label>Transfer reference<input name="reference" placeholder="Optional handover reference" /></label>
      {message && <p role="status" className="workflow-success">{message}</p>}
      <button className="button button-primary" disabled={!canWrite}><Truck size={15} /> Create transfer</button>
    </form></article>
    <DataTable mode="transfers" shipments={shipments.filter((item) => item.status === "In transit")} onTransition={onTransition} canWrite={canWrite} />
  </section></>;
}
