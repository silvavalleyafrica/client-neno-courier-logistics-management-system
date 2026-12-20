"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  ArrowUpDown,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Package,
  Search,
  ScanLine,
  ShieldCheck,
  Truck,
  X,
} from "lucide-react";
import { ModuleEntry } from "../data/module-catalog";
import { SearchableSelect } from "./shipment-create-modal";
import SharedDataTable from "./data-table";
import {
  DeliveryAssignment,
  DispatchVehicle,
  DeliveryStatus,
  DispatchManifest,
  Shipment,
  StationBulkAction,
  StationBulkItem,
  ShipmentStatus,
} from "../data/operations";

type StationSummary = { name: string; location: string; status: string };
type StationAssignment = { id: string; name: string } | null;

type Props = {
  module: ModuleEntry;
  shipments: Shipment[];
  stations: StationSummary[];
  manifests: DispatchManifest[];
  deliveries: DeliveryAssignment[];
  canWrite: boolean;
  activeRole: string;
  stationScoped: boolean;
  currentStation: StationAssignment;
  stationAssignmentError: string | null;
  vehicles: DispatchVehicle[];
  onTransition: (waybill: string, status: ShipmentStatus, detail: string, location?: string, destinationStation?: string) => void;
  onCreateManifest: (manifest: Pick<DispatchManifest, "destination" | "shipmentIds" | "vehicle" | "route">) => Promise<boolean>;
  onManifestAction: (manifestId: string, action: "dispatch" | "arrive" | "close", detail?: string) => void;
  onBulkStationAction: (action: StationBulkAction, items: StationBulkItem[]) => Promise<boolean>;
  onCreateDelivery: (assignment: DeliveryAssignment) => void;
  onDeliveryAction: (assignmentId: string, status: DeliveryStatus, recipientName: string, proofNotes: string) => void;
  onNotify: (message: string) => void;
};

const currentTime = () => new Date().toISOString().slice(0, 16);

function PageHeader({ module, children }: { module: ModuleEntry; children?: React.ReactNode }) {
  const descriptions: Record<string, string> = {
    "Dispatch & Manifests": "Assign registered vehicles to shipments already routed between stations.",
    Receivable: "Verify parcels delivered to this station and make them available for recipient collection.",
    Collection: "Confirm recipient identity and record the final station handover.",
    "Inter-Station Transfers": "Reroute eligible parcels between stations before destination receipt.",
    Deliveries: "Assign and track home-delivery work for eligible shipments.",
    "Returns Management": "Review and update eligible return shipments.",
  };
  return (
    <div className="welcome-row page-title-row">
      <div>
        <p className="eyebrow">{module.groupTitle} / {module.title}</p>
        <h1>{module.title}</h1>
        <p className="page-intro">{descriptions[module.title] ?? "Manage shipment work for this part of your courier operation."}</p>
      </div>
      {children}
    </div>
  );
}

function DataTable({ shipments, onTransition, canWrite, stationScoped = false, currentStation = null, mode }: {
  shipments: Shipment[];
  onTransition: Props["onTransition"];
  canWrite: boolean;
  stationScoped?: boolean;
  currentStation?: StationAssignment;
  mode: "incoming" | "outgoing" | "collection" | "exceptions" | "returns" | "transfers";
}) {
  const [query, setQuery] = useState("");
  const [station, setStation] = useState("All stations");
  const [statusFilter, setStatusFilter] = useState("all");
  const [note, setNote] = useState("");
  const [sortKey, setSortKey] = useState<"id" | "recipient" | "from" | "station" | "status" | "date">("date");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const filtered = useMemo(() => shipments.filter((shipment) => {
    const text = `${shipment.id} ${shipment.sender} ${shipment.recipient} ${shipment.from} ${shipment.to} ${shipment.station}`.toLowerCase();
    const searchMatches = text.includes(query.toLowerCase().trim());
    const stationMatches = station === "All stations" || shipment.station === station;
    const statusMatches = statusFilter === "all" || shipment.status === statusFilter;
    return searchMatches && stationMatches && statusMatches;
  }).sort((a, b) => a[sortKey].localeCompare(b[sortKey], undefined, { numeric: true, sensitivity: "base" }) * (sortDirection === "asc" ? 1 : -1)), [shipments, query, station, statusFilter, sortKey, sortDirection]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visiblePage = Math.min(currentPage, pageCount);
  const pageRows = filtered.slice((visiblePage - 1) * pageSize, visiblePage * pageSize);
  const statusTabs = [
    { value: "all", label: "All shipments", count: shipments.length },
    ...Array.from(new Set(shipments.map((shipment) => shipment.status))).map((status) => ({
      value: status,
      label: status,
      count: shipments.filter((shipment) => shipment.status === status).length,
    })),
  ];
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
    const destinationReached = [
      "Arrived at destination station",
      "At pickup station",
      "Awaiting collection",
      "Out for delivery",
      "Delivery attempted",
      "Delivered",
      "Returned",
    ].includes(shipment.status);
    const stationCanManage = !stationScoped
      || (["incoming", "collection"].includes(mode)
        ? shipment.to === currentStation?.name
        : shipment.from === currentStation?.name && !destinationReached);
    const canManageShipment = canWrite && stationCanManage;
    if (mode === "incoming") {
      const confirmingHandover = shipment.status === "Arrived at destination station";
      if (!confirmingHandover) return <span className="muted-cell">Awaiting carrier arrival</span>;
      if (!canManageShipment) return <span className="muted-cell">Awaiting receiving station</span>;
      return <button className="button button-outline button-small" disabled={!canManageShipment} onClick={() => onTransition(
        shipment.id,
        "At pickup station",
        "Destination station verified receipt; parcel is ready for recipient collection. Notice queued.",
        shipment.station,
      )}><Check size={14} /> Verify receipt & notify</button>;
    }
    if (mode === "outgoing") {
      return <button className="button button-outline button-small" disabled={!canManageShipment} onClick={() => onTransition(shipment.id, "Ready for dispatch", "Parcel verified and staged for dispatch.", shipment.station)}><Check size={14} /> Stage parcel</button>;
    }
    if (mode === "collection") {
      if (!stationCanManage) return <span className="muted-cell">Awaiting destination-station handover</span>;
      return <form className="inline-workflow-form" onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const name = String(form.get("recipientName")).trim();
        if (!name) return;
        onTransition(shipment.id, "Delivered", `Station handover recorded for ${name}.`, shipment.station);
        setNote(`${shipment.id} collection recorded.`);
      }}>
        <input aria-label={`Recipient name for ${shipment.id}`} name="recipientName" placeholder="Recipient name" required />
        <button className="button button-outline button-small" disabled={!canManageShipment}><Check size={14} /> Confirm collection</button>
      </form>;
    }
    if (mode === "exceptions") {
      return <SearchableSelect
        disabled={!canManageShipment}
        hideLabel
        label={`Exception action for ${shipment.id}`}
        name={`exception-action-${shipment.id}`}
        onChange={(value) => onTransition(shipment.id, value as ShipmentStatus, "Exception status updated by station operations.", shipment.station)}
        options={["Delayed", "Damaged", "Lost", "On hold", "Returned", "Processing"].map((status) => ({ value: status, label: status }))}
        value={shipment.status}
      />;
    }
    if (mode === "returns") {
      return <SearchableSelect
        disabled={!canManageShipment}
        hideLabel
        label={`Return action for ${shipment.id}`}
        name={`return-action-${shipment.id}`}
        onChange={(value) => onTransition(shipment.id, value as ShipmentStatus, "Return handling status updated.", shipment.station)}
        options={["Returned", "Processing", "Delivered"].map((status) => ({ value: status, label: status }))}
        value={shipment.status}
      />;
    }
    return <span className="muted-cell">Transfer via manifest workspace</span>;
  }

  return (
    <section className="panel full-table-panel">
      <div className="panel-heading workflow-panel-heading">
        <div><h2>{title}</h2><p>{filtered.length} shipment(s) in this queue</p></div>
        {note && <span role="status" className="workflow-success">{note}</span>}
      </div>
      <SharedDataTable
        activeTab={statusFilter}
        ariaLabel={title}
        onTabChange={(value) => { setStatusFilter(value); setCurrentPage(1); }}
        tabs={statusTabs}
        toolbar={<div className="table-toolbar">
        <label className="search-field module-search"><Package size={15} /><input aria-label={`Search ${title}`} value={query} onChange={(event) => { setQuery(event.target.value); setCurrentPage(1); }} placeholder="Search waybill, person or station" /></label>
        <div className="toolbar-actions">
          <SearchableSelect
            className="filter-select"
            hideLabel
            label="Filter by station"
            name="shipment-station-filter"
            onChange={(value) => { setStation(value); setCurrentPage(1); }}
            options={[
              { value: "All stations", label: "All stations" },
              ...Array.from(new Set(shipments.map((item) => item.station))).filter(Boolean).map((name) => ({ value: name, label: name })),
            ]}
            value={station}
          />
          <SearchableSelect
            className="page-size-select"
            hideLabel
            label="Rows per page"
            name="shipment-page-size"
            onChange={(value) => { setPageSize(Number(value)); setCurrentPage(1); }}
            options={[10, 25, 50].map((size) => ({ value: String(size), label: String(size) }))}
            value={String(pageSize)}
          />
        </div>
      </div>}
        tableClassName="shipment-table"
      >
          <thead><tr><th>#</th><th>{sortHeading("Waybill", "id")}</th><th>{sortHeading("Sender → Recipient", "recipient")}</th><th>{sortHeading("Route", "from")}</th><th>{sortHeading("Station", "station")}</th><th>{sortHeading("Status", "status")}</th><th>{sortHeading("Last updated", "date")}</th><th>Action</th></tr></thead>
          <tbody>{pageRows.map((shipment, index) => <tr key={shipment.id}>
            <td>{(visiblePage - 1) * pageSize + index + 1}</td><td><strong>{shipment.id}</strong></td><td>{shipment.sender} → {shipment.recipient}</td><td>{shipment.from} → {shipment.to}</td><td>{shipment.station}</td><td><span className={`status-badge ${shipment.status.toLowerCase().replaceAll(" ", "-")}`}>{shipment.status}</span></td><td>{shipment.date}</td><td>{actionFor(shipment)}</td>
          </tr>)}
          {pageRows.length === 0 && <tr><td className="empty-row" colSpan={8}>No matching shipment records.</td></tr>}</tbody>
      </SharedDataTable>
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
          <div className="panel-heading"><div><h2><ScanLine size={17} /> Verify parcel</h2><p>Look up a shipment by its assigned waybill.</p></div><span className="context-badge">WAYBILL LOOKUP</span></div>
          <form className="workflow-form" onSubmit={scan}>
            <label>Waybill number<input required value={waybill} onChange={(event) => setWaybill(event.target.value)} placeholder="NNC-2026-08421" /></label>
            <div className="workflow-two-col">
              <label>Batch / bag reference<input value={batch} onChange={(event) => setBatch(event.target.value)} placeholder="e.g. BAG-ACC-042" /></label>
              <SearchableSelect
                label="Parcel condition"
                name="parcel-condition"
                onChange={setCondition}
                options={["Good", "Packaging damaged", "Contents inspection required", "Unidentified"].map((item) => ({ value: item, label: item }))}
                value={condition}
              />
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

function DispatchWorkspace({ module, shipments, manifests, canWrite, stationScoped, currentStation, vehicles, onCreateManifest }: Pick<Props, "module" | "shipments" | "manifests" | "canWrite" | "stationScoped" | "currentStation" | "vehicles" | "onCreateManifest">) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [destinationFilter, setDestinationFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [dispatchModalOpen, setDispatchModalOpen] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState("");
  const [dispatchError, setDispatchError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const dispatchable = shipments.filter((shipment) =>
    ["Booked", "Received", "Processing", "Sorted", "Ready for dispatch"].includes(shipment.status)
    && (!stationScoped || shipment.from === currentStation?.name)
    && !manifests.some((manifest) => manifest.shipmentIds.includes(shipment.id) && ["Draft", "Dispatched"].includes(manifest.status)),
  );
  const filtered = dispatchable.filter((shipment) => {
    const text = `${shipment.id} ${shipment.sender} ${shipment.recipient} ${shipment.from} ${shipment.to}`.toLowerCase();
    return text.includes(search.trim().toLowerCase())
      && (destinationFilter === "all" || shipment.to === destinationFilter)
      && (statusFilter === "all" || shipment.status === statusFilter);
  });
  const dispatchTabs = [
    { value: "all", label: "All shipments", count: dispatchable.length },
    ...["Booked", "Received", "Processing", "Sorted", "Ready for dispatch"].map((status) => ({
      value: status,
      label: status,
      count: dispatchable.filter((shipment) => shipment.status === status).length,
    })),
  ];
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visiblePage = Math.min(page, pageCount);
  const pageRows = filtered.slice((visiblePage - 1) * pageSize, visiblePage * pageSize);
  const pageIds = pageRows.map((shipment) => shipment.id);
  const selectedShipments = dispatchable.filter((shipment) => selectedIds.includes(shipment.id));
  const selectedRoutes = new Set(selectedShipments.map((shipment) => `${shipment.from} → ${shipment.to}`));
  const selectedDestinations = new Set(selectedShipments.map((shipment) => shipment.to));
  const selectedRoute = selectedShipments.length ? `${selectedShipments[0].from} → ${selectedShipments[0].to}` : "";
  const dispatchVehicles = vehicles.filter((vehicle) => vehicle.driverName.trim() && vehicle.driverPhone.trim());
  const selectedVehicleDetails = dispatchVehicles.find((vehicle) => vehicle.registration === selectedVehicle);
  const selectedVehicleHasDriver = Boolean(selectedVehicleDetails);
  const destinations = Array.from(new Set(dispatchable.map((shipment) => shipment.to))).sort();

  function togglePageSelection() {
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    setSelectedIds((current) => allSelected
      ? current.filter((id) => !pageIds.includes(id))
      : Array.from(new Set([...current, ...pageIds])));
  }

  function openDispatchModal() {
    setSelectedVehicle("");
    setDispatchError("");
    setDispatchModalOpen(true);
  }

  async function submitDispatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedShipments.length === 0 || selectedRoutes.size !== 1 || selectedDestinations.size !== 1) {
      setDispatchError("Select shipments on one origin-to-destination route.");
      return;
    }
    if (!selectedVehicle) {
      setDispatchError("Select an available vehicle.");
      return;
    }
    const vehicle = dispatchVehicles.find((item) => item.registration === selectedVehicle);
    if (!vehicle) {
      setDispatchError("Select an available vehicle with an assigned driver.");
      return;
    }
    setSubmitting(true);
    setDispatchError("");
    const success = await onCreateManifest({
      destination: selectedShipments[0].to,
      shipmentIds: selectedShipments.map((shipment) => shipment.id),
      vehicle: vehicle.registration,
      route: selectedRoute,
    });
    setSubmitting(false);
    if (success) {
      setSelectedIds([]);
      setDispatchModalOpen(false);
    }
  }

  return (
    <>
      <PageHeader module={module} />
      <section className="panel shipment-queue-panel">
        <div className="panel-heading shipment-queue-heading">
          <div><h2>Shipments awaiting dispatch</h2><p>Choose parcels on the same route, then assign an available vehicle.</p></div>
        </div>
        <SharedDataTable
          activeTab={statusFilter}
          ariaLabel="Shipments awaiting dispatch"
          onTabChange={(value) => { setStatusFilter(value); setPage(1); setSelectedIds([]); }}
          tabs={dispatchTabs}
          toolbar={<div className="table-toolbar">
          <label className="search-field module-search"><Search size={15} /><input aria-label="Search dispatch queue" placeholder="Search waybill, sender or recipient" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); setSelectedIds([]); }} /></label>
          <div className="toolbar-actions">
            <SearchableSelect
              className="filter-select"
              hideLabel
              label="Filter by destination"
              name="dispatch-destination-filter"
              onChange={(value) => { setDestinationFilter(value); setPage(1); setSelectedIds([]); }}
              options={[{ value: "all", label: "All destinations" }, ...destinations.map((destination) => ({ value: destination, label: destination }))]}
              value={destinationFilter}
            />
            <SearchableSelect
              className="page-size-select"
              hideLabel
              label="Dispatch rows per page"
              name="dispatch-page-size"
              onChange={(value) => { setPageSize(Number(value)); setPage(1); }}
              options={[10, 25, 50].map((size) => ({ value: String(size), label: String(size) }))}
              value={String(pageSize)}
            />
            <button
              className="button button-primary button-small dispatch-selected-button"
              disabled={!canWrite || selectedIds.length === 0 || selectedRoutes.size !== 1 || selectedDestinations.size !== 1}
              onClick={openDispatchModal}
              type="button"
            >
              <Truck size={14} /> Dispatch selected{selectedIds.length ? ` (${selectedIds.length})` : ""}
            </button>
          </div>
        </div>}
          tableClassName="shipment-table station-queue-table dispatch-table"
        >
            <thead><tr>
              <th><input aria-label="Select visible shipments" type="checkbox" checked={pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id))} onChange={togglePageSelection} /></th>
              <th>Waybill</th><th>Sender → Recipient</th><th>Route</th><th>Status</th><th>Booked</th>
            </tr></thead>
            <tbody>{pageRows.map((shipment) => <tr key={shipment.id}>
              <td><input aria-label={`Select ${shipment.id}`} type="checkbox" checked={selectedIds.includes(shipment.id)} onChange={() => setSelectedIds((current) => current.includes(shipment.id) ? current.filter((id) => id !== shipment.id) : [...current, shipment.id])} /></td>
              <td><div className="dispatch-waybill-cell"><span className="dispatch-waybill-icon"><Package size={14} /></span><span><strong>{shipment.id}</strong><small>{shipment.service}</small></span></div></td>
              <td><div className="dispatch-contact-cell"><span><small>Sender</small><strong>{shipment.sender}</strong></span><span><small>Recipient</small><strong>{shipment.recipient}</strong></span></div></td>
              <td><div className="dispatch-route-cell"><span>{shipment.from}</span><i>→</i><span>{shipment.to}</span></div></td>
              <td><span className={`status-badge dispatch-status-badge ${shipment.status.toLowerCase().replaceAll(" ", "-")}`}><i />{shipment.status}</span></td>
              <td title={shipment.date}><div className="dispatch-date-cell"><strong>{shipment.date.split(",")[0].replace(/\s+\d{4}$/, "")}</strong><small>{shipment.date.split(",")[1]?.trim() || "Booked"}</small></div></td>
            </tr>)}
            {pageRows.length === 0 && <tr><td className="empty-row" colSpan={6}>{dispatchable.length ? "No shipments match these filters." : "No shipments are currently awaiting dispatch."}</td></tr>}</tbody>
        </SharedDataTable>
        <div className="table-pagination"><span><strong>{selectedIds.length}</strong> selected · {filtered.length} matching shipments</span><div><button className="pagination-button" disabled={visiblePage === 1} onClick={() => setPage(visiblePage - 1)}><ChevronLeft size={14} /> Previous</button><span className="page-count">{visiblePage} / {pageCount}</span><button className="pagination-button" disabled={visiblePage === pageCount} onClick={() => setPage(visiblePage + 1)}>Next <ChevronRight size={14} /></button></div></div>
      </section>

      {dispatchModalOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (!submitting && event.target === event.currentTarget) setDispatchModalOpen(false); }}>
        <section className="modal-card dispatch-modal" role="dialog" aria-modal="true" aria-labelledby="dispatch-modal-title">
          <div className="modal-heading"><div><span className="eyebrow">DISPATCH CONFIRMATION</span><h2 id="dispatch-modal-title">Assign a vehicle</h2><p>{selectedShipments.length} parcel(s) · {selectedRoute}</p></div><button className="icon-button" aria-label="Close dispatch dialog" disabled={submitting} onClick={() => setDispatchModalOpen(false)}><X size={18} /></button></div>
          <form onSubmit={submitDispatch}>
            <div className="dispatch-route-summary"><Package size={16} /><span>{selectedShipments.map((shipment) => shipment.id).join(" · ")}</span></div>
            <div className="dispatch-modal-fields">
              <SearchableSelect
                label="Available vehicle"
                name="dispatch-vehicle"
                options={dispatchVehicles.map((vehicle) => ({ value: vehicle.registration, label: vehicle.registration }))}
                placeholder="Select a vehicle"
                required
                value={selectedVehicle}
                onChange={setSelectedVehicle}
              />
              {selectedVehicleDetails && (
                <div className="dispatch-driver-summary">
                  <span><small>Assigned driver</small><strong>{selectedVehicleDetails.driverName || "No driver assigned"}</strong></span>
                  <span><small>Driver phone</small><strong>{selectedVehicleDetails.driverPhone || "Not configured"}</strong></span>
                </div>
              )}
            </div>
            {dispatchVehicles.length === 0 && <p className="dispatch-modal-help">No dispatch-ready vehicles are available. Add an active vehicle and assign its driver and phone in Fleet → Vehicles.</p>}
            {dispatchError && <p className="form-error" role="alert">{dispatchError}</p>}
            <div className="modal-actions"><button type="button" className="button button-outline" disabled={submitting} onClick={() => setDispatchModalOpen(false)}>Cancel</button><button className="button button-primary" type="submit" disabled={submitting || !selectedVehicle || !selectedVehicleHasDriver}>{submitting ? "Dispatching…" : "Confirm dispatch"} <Truck size={14} /></button></div>
          </form>
        </section>
      </div>}
    </>
  );
}

function StationQueueWorkspace({ module, shipments, manifests, canWrite, stationScoped, currentStation, mode, onBulkStationAction }: {
  module: ModuleEntry;
  shipments: Shipment[];
  manifests: DispatchManifest[];
  canWrite: boolean;
  stationScoped: boolean;
  currentStation: StationAssignment;
  mode: "receive" | "collect";
  onBulkStationAction: Props["onBulkStationAction"];
}) {
  const [query, setQuery] = useState("");
  const [vehicleFilter, setVehicleFilter] = useState("all");
  const [destinationFilter, setDestinationFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [recipientNames, setRecipientNames] = useState<Record<string, string>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const receivingStatuses = ["Dispatched", "In transit", "Arrived at destination station"];
  const queue = shipments.filter((shipment) => {
    const stationMatches = !stationScoped || shipment.to === currentStation?.name;
    if (!stationMatches) return false;
    return mode === "receive"
      ? receivingStatuses.includes(shipment.status)
      : ["At pickup station", "Awaiting collection"].includes(shipment.status);
  });
  const manifestFor = (shipment: Shipment) => manifests.find((manifest) => manifest.shipmentIds.includes(shipment.id));
  const vehicleOptions = Array.from(new Set(queue.map((shipment) => manifestFor(shipment)?.vehicle).filter((value): value is string => Boolean(value)))).sort();
  const destinations = Array.from(new Set(queue.map((shipment) => shipment.to))).sort();
  const filtered = queue.filter((shipment) => {
    const manifest = manifestFor(shipment);
    const text = `${shipment.id} ${shipment.sender} ${shipment.recipient} ${shipment.from} ${shipment.to} ${manifest?.vehicle ?? ""}`.toLowerCase();
    return text.includes(query.trim().toLowerCase())
      && (vehicleFilter === "all" || manifest?.vehicle === vehicleFilter)
      && (stationScoped || destinationFilter === "all" || shipment.to === destinationFilter);
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visiblePage = Math.min(page, pageCount);
  const pageRows = filtered.slice((visiblePage - 1) * pageSize, visiblePage * pageSize);
  const pageIds = pageRows.map((shipment) => shipment.id);
  const title = mode === "receive" ? "Expected inbound shipments" : "Ready for recipient collection";

  function openCollectionConfirmation(ids: string[]) {
    const selected = queue.filter((shipment) => ids.includes(shipment.id));
    setSelectedIds(ids);
    setRecipientNames((current) => Object.fromEntries(
      selected.map((shipment) => [shipment.id, current[shipment.id] ?? ""]),
    ));
    setError("");
    setConfirmOpen(true);
  }

  function togglePageSelection() {
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    setSelectedIds((current) => allSelected
      ? current.filter((id) => !pageIds.includes(id))
      : Array.from(new Set([...current, ...pageIds])));
  }

  async function confirmAction() {
    const action: StationBulkAction = mode === "receive" ? "receive" : "collect";
    const items: StationBulkItem[] = selectedIds.map((waybill) => ({
      waybill,
      ...(action === "collect" ? { recipientName: recipientNames[waybill]?.trim() } : {}),
    }));
    if (action === "collect" && items.some((item) => !item.recipientName)) {
      setError("Enter the verified recipient name for every selected parcel.");
      return;
    }
    setSubmitting(true);
    setError("");
    const success = await onBulkStationAction(action, items);
    setSubmitting(false);
    if (success) {
      setSelectedIds([]);
      setConfirmOpen(false);
    }
  }

  async function receiveOne(shipment: Shipment) {
    setSubmitting(true);
    const success = await onBulkStationAction("receive", [{ waybill: shipment.id }]);
    setSubmitting(false);
    if (success) setSelectedIds((current) => current.filter((id) => id !== shipment.id));
  }

  return (
    <>
      <PageHeader module={module}><span className="workflow-state-pill"><Package size={14} /> {queue.length} {mode === "receive" ? "inbound" : "ready to collect"}</span></PageHeader>
      <section className="panel shipment-queue-panel">
        <div className="panel-heading shipment-queue-heading">
          <div><h2>{title}</h2><p>{mode === "receive" ? "Confirm receipt against the vehicle manifest. Recipients are notified when parcels are ready." : "Verify the recipient for each selected waybill before recording collection."}</p></div>
          {mode === "collect"
            ? <button className="button button-primary" disabled={!canWrite || selectedIds.length === 0 || submitting} onClick={() => openCollectionConfirmation(selectedIds)}><CheckCheck size={15} /> Record selected ({selectedIds.length})</button>
            : <button className="button button-primary" disabled={!canWrite || selectedIds.length === 0 || submitting} onClick={() => { setError(""); setConfirmOpen(true); }}><Check size={15} /> Mark received ({selectedIds.length})</button>}
        </div>
        <SharedDataTable
          ariaLabel={title}
          toolbar={<div className="table-toolbar">
          <label className="search-field module-search"><Search size={15} /><input aria-label={`Search ${title}`} placeholder="Search waybill, sender or recipient" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); setSelectedIds([]); }} /></label>
          <div className="toolbar-actions">
            {!stationScoped && <SearchableSelect className="filter-select" hideLabel label="Filter by destination station" name={`${mode}-destination-filter`} onChange={(value) => { setDestinationFilter(value); setPage(1); setSelectedIds([]); }} options={[{ value: "all", label: "All destinations" }, ...destinations.map((destination) => ({ value: destination, label: destination }))]} value={destinationFilter} />}
            <SearchableSelect className="filter-select" hideLabel label="Filter by vehicle" name={`${mode}-vehicle-filter`} onChange={(value) => { setVehicleFilter(value); setPage(1); setSelectedIds([]); }} options={[{ value: "all", label: "All vehicles" }, ...vehicleOptions.map((vehicle) => ({ value: vehicle, label: vehicle }))]} value={vehicleFilter} />
            <SearchableSelect className="page-size-select" hideLabel label={`${mode} rows per page`} name={`${mode}-page-size`} onChange={(value) => { setPageSize(Number(value)); setPage(1); }} options={[10, 25, 50].map((size) => ({ value: String(size), label: String(size) }))} value={String(pageSize)} />
          </div>
        </div>}
          tableClassName="shipment-table station-queue-table"
        >
            <thead><tr>
              <th><input aria-label="Select visible shipments" type="checkbox" checked={pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id))} onChange={togglePageSelection} /></th>
              <th>Waybill</th><th>Sender → Recipient</th><th>Route</th><th>Vehicle</th><th>Status</th><th>Action</th>
            </tr></thead>
            <tbody>{pageRows.map((shipment) => {
              const manifest = manifestFor(shipment);
              return <tr key={shipment.id}>
                <td><input aria-label={`Select ${shipment.id}`} type="checkbox" checked={selectedIds.includes(shipment.id)} onChange={() => setSelectedIds((current) => current.includes(shipment.id) ? current.filter((id) => id !== shipment.id) : [...current, shipment.id])} /></td>
                <td><strong>{shipment.id}</strong></td><td>{shipment.sender} <span className="queue-recipient-arrow">→</span> {shipment.recipient}</td>
                <td>{shipment.from} → {shipment.to}</td><td>{manifest?.vehicle || "—"}</td>
                <td><span className={`status-badge ${shipment.status.toLowerCase().replaceAll(" ", "-")}`}>{shipment.status}</span></td>
                <td>{mode === "receive"
                  ? <button className="button button-outline button-small" disabled={!canWrite || submitting} onClick={() => void receiveOne(shipment)}><Check size={14} /> Mark received</button>
                  : <button className="button button-outline button-small" disabled={!canWrite || submitting} onClick={() => openCollectionConfirmation([shipment.id])}><CheckCheck size={14} /> Collect</button>}
                </td>
              </tr>;
            })}
            {pageRows.length === 0 && <tr><td className="empty-row" colSpan={7}>{queue.length ? "No shipments match these filters." : mode === "receive" ? "No inbound shipments are currently expected at this station." : "No parcels are currently waiting for recipient collection."}</td></tr>}</tbody>
        </SharedDataTable>
        <div className="table-pagination"><span><strong>{selectedIds.length}</strong> selected · {filtered.length} matching shipments</span><div><button className="pagination-button" disabled={visiblePage === 1} onClick={() => setPage(visiblePage - 1)}><ChevronLeft size={14} /> Previous</button><span className="page-count">{visiblePage} / {pageCount}</span><button className="pagination-button" disabled={visiblePage === pageCount} onClick={() => setPage(visiblePage + 1)}>Next <ChevronRight size={14} /></button></div></div>
      </section>

      {confirmOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (!submitting && event.target === event.currentTarget) setConfirmOpen(false); }}>
        <section className="modal-card station-action-modal" role="dialog" aria-modal="true" aria-labelledby="station-action-title">
          <div className="modal-heading"><div><span className="eyebrow">{mode === "receive" ? "INBOUND RECEIPT" : "RECIPIENT HANDOVER"}</span><h2 id="station-action-title">{mode === "receive" ? "Confirm parcel receipt" : "Record collection"}</h2><p>{selectedIds.length} parcel(s) selected</p></div><button className="icon-button" aria-label="Close confirmation" disabled={submitting} onClick={() => setConfirmOpen(false)}><X size={18} /></button></div>
          {mode === "receive"
            ? <div className="station-action-summary"><p>These parcels will be recorded as received at their destination station. The transporter and recipients will be notified.</p><ul>{queue.filter((shipment) => selectedIds.includes(shipment.id)).map((shipment) => <li key={shipment.id}><strong>{shipment.id}</strong><span>{shipment.to}</span></li>)}</ul></div>
            : <div className="station-collection-inputs">{queue.filter((shipment) => selectedIds.includes(shipment.id)).map((shipment) => <label key={shipment.id}><span><strong>{shipment.id}</strong><small>Expected recipient: {shipment.recipient}</small></span><input aria-label={`Verified recipient for ${shipment.id}`} value={recipientNames[shipment.id] ?? ""} onChange={(event) => setRecipientNames((current) => ({ ...current, [shipment.id]: event.target.value }))} placeholder="Verified recipient name" required /></label>)}</div>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="modal-actions"><button className="button button-outline" disabled={submitting} onClick={() => setConfirmOpen(false)}>Cancel</button><button className="button button-primary" disabled={submitting} onClick={() => void confirmAction()}>{submitting ? "Saving…" : mode === "receive" ? "Confirm receipt" : "Confirm collection"} <Check size={14} /></button></div>
        </section>
      </div>}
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
            <SearchableSelect
              label="Eligible shipment"
              name="waybill"
              options={eligible.map((shipment) => ({ value: shipment.id, label: `${shipment.id} · ${shipment.recipient} · ${shipment.status}` }))}
              placeholder="Select shipment"
              required
              defaultValue=""
            />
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
                <SearchableSelect
                  label="Outcome"
                  name="outcome"
                  options={[
                    { value: "Delivered", label: "Delivered" },
                    { value: "Delivery attempted", label: "Attempted — not delivered" },
                    { value: "Returned to station", label: "Return to station" },
                  ]}
                  defaultValue="Delivered"
                />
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
  const { module, shipments, stations, canWrite, onTransition, stationScoped, currentStation } = props;
  if (module.title === "Parcel Processing") return <ParcelProcessing module={module} shipments={shipments} canWrite={canWrite} onTransition={onTransition} onNotify={props.onNotify} />;
  if (module.title === "Dispatch & Manifests") return <DispatchWorkspace {...props} />;
  if (module.title === "Deliveries") return <DeliveriesWorkspace {...props} />;
  if (module.title === "Receivable") {
    return <StationQueueWorkspace module={module} shipments={shipments} manifests={props.manifests} canWrite={canWrite} stationScoped={stationScoped} currentStation={currentStation} mode="receive" onBulkStationAction={props.onBulkStationAction} />;
  }
  if (module.title === "Collection") {
    return <StationQueueWorkspace module={module} shipments={shipments} manifests={props.manifests} canWrite={canWrite} stationScoped={stationScoped} currentStation={currentStation} mode="collect" onBulkStationAction={props.onBulkStationAction} />;
  }
  if (["Outgoing Shipments"].includes(module.title)) {
    return <><PageHeader module={module} /><DataTable mode="outgoing" shipments={shipments.filter((shipment) => ["Booked", "Received", "Processing", "Sorted"].includes(shipment.status))} onTransition={onTransition} canWrite={canWrite} /></>;
  }
  if (["Inter-Station Transfers"].includes(module.title)) {
    return <TransferWorkspace module={module} shipments={shipments} stations={stations} canWrite={canWrite} stationScoped={stationScoped} currentStation={currentStation} onTransition={onTransition} />;
  }
  if (["Exceptions & Claims"].includes(module.title)) {
    return <><PageHeader module={module} /><DataTable mode="exceptions" shipments={shipments.filter((shipment) => ["Delayed", "Delivery attempted", "Damaged", "Lost", "On hold"].includes(shipment.status))} onTransition={onTransition} canWrite={canWrite} /></>;
  }
  if (["Returns Management"].includes(module.title)) {
    return <><PageHeader module={module} /><DataTable mode="returns" shipments={shipments.filter((shipment) => ["Returned", "Damaged", "Delivery attempted"].includes(shipment.status))} onTransition={onTransition} canWrite={canWrite} stationScoped={stationScoped} currentStation={currentStation} /></>;
  }
  if (module.title === "Station Reconciliation") {
    const pickup = shipments.filter((shipment) => ["At pickup station", "Awaiting collection"].includes(shipment.status));
    return <><PageHeader module={module} /><DataTable mode="collection" shipments={pickup} onTransition={onTransition} canWrite={canWrite} /></>;
  }
  return <><PageHeader module={module} /><DataTable mode="transfers" shipments={shipments} onTransition={onTransition} canWrite={canWrite} /></>;
}

function TransferWorkspace({ module, shipments, stations, canWrite, stationScoped, currentStation, onTransition }: {
  module: ModuleEntry;
  shipments: Shipment[];
  stations: StationSummary[];
  canWrite: boolean;
  stationScoped: boolean;
  currentStation: StationAssignment;
  onTransition: Props["onTransition"];
}) {
  const eligible = shipments.filter((shipment) =>
    ["Booked", "Received", "Processing", "Sorted", "Ready for dispatch", "Dispatched", "In transit", "Delayed", "On hold"].includes(shipment.status)
    && (!stationScoped || shipment.from === currentStation?.name),
  );
  const [message, setMessage] = useState("");
  function transfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const shipment = shipments.find((item) => item.id === values.get("waybill"));
    const destination = String(values.get("destination"));
    if (!shipment || !destination || destination === shipment.to) {
      setMessage("Choose a shipment and a different destination station.");
      return;
    }
    onTransition(shipment.id, shipment.status, `Inter-station transfer rerouted to ${destination}.`, shipment.from, destination);
    setMessage(`${shipment.id} destination updated to ${destination}. Dispatch it on the assigned route when ready.`);
    event.currentTarget.reset();
  }
  return <><PageHeader module={module} /><section className="workflow-layout">
    <article className="panel workflow-card"><div className="panel-heading"><div><h2>Start station transfer</h2><p>Transfer updates the shared waybill history.</p></div></div><form className="workflow-form" onSubmit={transfer}>
      <SearchableSelect
        label="Shipment"
        name="waybill"
        options={eligible.map((item) => ({ value: item.id, label: `${item.id} · ${item.station} · ${item.status}` }))}
        placeholder="Select eligible parcel"
        required
        defaultValue=""
      />
      <SearchableSelect
        label="Receiving station"
        name="destination"
        options={stations.filter((item) => item.status !== "Closed").map((item) => ({ value: item.name, label: item.name }))}
        placeholder="Select station"
        required
        defaultValue=""
      />
      <label>Transfer reference<input name="reference" placeholder="Optional handover reference" /></label>
      {message && <p role="status" className="workflow-success">{message}</p>}
      <button className="button button-primary" disabled={!canWrite}><Truck size={15} /> Create transfer</button>
    </form></article>
    <DataTable mode="transfers" shipments={shipments.filter((item) => item.status === "In transit")} onTransition={onTransition} canWrite={canWrite} />
  </section></>;
}
