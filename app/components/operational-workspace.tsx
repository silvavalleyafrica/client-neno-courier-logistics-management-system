"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  ArrowUpDown,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  Package,
  Plus,
  Search,
  ScanLine,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { ModuleEntry } from "../data/module-catalog";
import { SearchableSelect } from "./shipment-create-modal";
import ModalShell from "./modal-shell";
import SharedDataTable, { TableEmptyState } from "./data-table";
import {
  DeliveryAssignment,
  DispatchVehicle,
  DeliveryStatus,
  DispatchManifest,
  Shipment,
  StationBulkAction,
  StationBulkItem,
  ShipmentStatus,
  shipmentStatusTransitions,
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
  onManifestAction: (manifestId: string, action: "dispatch" | "arrive" | "close", detail?: string) => Promise<void>;
  onBulkStationAction: (action: StationBulkAction, items: StationBulkItem[]) => Promise<boolean>;
  onCreateDelivery: (assignment: DeliveryAssignment) => Promise<boolean>;
  onDeliveryAction: (assignmentId: string, status: DeliveryStatus, recipientName: string, proofNotes: string) => Promise<boolean>;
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
    <div className="welcome-row page-title-row flex min-w-0 items-start justify-between gap-5">
      <div>
        <p className="eyebrow">{module.groupTitle} / {module.title}</p>
        <h1>{module.title}</h1>
        <p className="page-intro">{descriptions[module.title] ?? "Manage shipment work for this part of your courier operation."}</p>
      </div>
      {children}
    </div>
  );
}

function DataTable({ shipments, onTransition, canWrite, stationScoped = false, currentStation = null, mode, onTransferRequest }: {
  shipments: Shipment[];
  onTransition: Props["onTransition"];
  canWrite: boolean;
  stationScoped?: boolean;
  currentStation?: StationAssignment;
  mode: "incoming" | "outgoing" | "collection" | "exceptions" | "returns" | "transfers";
  onTransferRequest?: (shipment: Shipment) => void;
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
  const emptyStateTitle = mode === "exceptions"
    ? shipments.length ? "No matching exceptions" : "No open exceptions"
    : mode === "returns"
      ? shipments.length ? "No matching returns" : "No active returns"
      : "No matching shipments";
  const emptyStateDescription = mode === "exceptions"
    ? shipments.length ? "Try adjusting the search or station filters." : "There are no shipments requiring exception follow-up right now."
    : mode === "returns"
      ? shipments.length ? "Try adjusting the search or station filters." : "Shipments requiring return follow-up will appear here."
      : "Try adjusting the search or station filters.";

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
        currentStation?.name || shipment.to,
      )}><Check size={14} /> Verify receipt & notify</button>;
    }
    if (mode === "outgoing") {
      return <button className="button button-outline button-small" disabled={!canManageShipment} onClick={() => onTransition(shipment.id, "Ready for dispatch", "Parcel verified and staged for dispatch.", currentStation?.name || shipment.from)}><Check size={14} /> Stage parcel</button>;
    }
    if (mode === "collection") {
      if (!stationCanManage) return <span className="muted-cell">Awaiting destination-station handover</span>;
      return <form className="inline-workflow-form" onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const name = String(form.get("recipientName")).trim();
        if (!name) return;
        onTransition(shipment.id, "Delivered", `Station handover recorded for ${name}.`, currentStation?.name || shipment.to);
        setNote(`${shipment.id} collection recorded.`);
      }}>
        <input aria-label={`Recipient name for ${shipment.id}`} name="recipientName" placeholder="Recipient name" required />
        <button className="button button-outline button-small" disabled={!canManageShipment}><Check size={14} /> Confirm collection</button>
      </form>;
    }
    if (mode === "exceptions") {
      const transitions = shipmentStatusTransitions[shipment.status];
      if (transitions.length === 0) return <span className="muted-cell">No further status actions</span>;
      return <SearchableSelect
        disabled={!canManageShipment}
        hideLabel
        label={`Exception action for ${shipment.id}`}
        name={`exception-action-${shipment.id}`}
        onChange={(value) => onTransition(shipment.id, value as ShipmentStatus, "Exception status updated by station operations.", currentStation?.name || shipment.station)}
        options={transitions.map((status) => ({ value: status, label: status }))}
        value={shipment.status}
      />;
    }
    if (mode === "returns") {
      const transitions = shipmentStatusTransitions[shipment.status];
      if (transitions.length === 0) return <span className="muted-cell">No further status actions</span>;
      return <SearchableSelect
        disabled={!canManageShipment}
        hideLabel
        label={`Return action for ${shipment.id}`}
        name={`return-action-${shipment.id}`}
        onChange={(value) => onTransition(shipment.id, value as ShipmentStatus, "Return handling status updated.", currentStation?.name || shipment.station)}
        options={transitions.map((status) => ({ value: status, label: status }))}
        value={shipment.status}
      />;
    }
    if (mode === "transfers" && onTransferRequest) {
      return <button
        className="button button-outline button-small"
        disabled={!canManageShipment}
        onClick={() => onTransferRequest(shipment)}
      >
        Reroute
      </button>;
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
          {pageRows.length === 0 && <tr><td className="empty-row" colSpan={8}><TableEmptyState
            icon={Package}
            title={emptyStateTitle}
            description={emptyStateDescription}
          /></td></tr>}</tbody>
      </SharedDataTable>
      <div className="table-pagination"><span>Showing <strong>{filtered.length ? (visiblePage - 1) * pageSize + 1 : 0}–{Math.min(visiblePage * pageSize, filtered.length)}</strong> of <strong>{filtered.length}</strong> shipments</span><div><button className="pagination-button" disabled={visiblePage === 1} onClick={() => setCurrentPage(visiblePage - 1)}><ChevronLeft size={14} /> Previous</button><span className="page-count">{visiblePage} / {pageCount}</span><button className="pagination-button" disabled={visiblePage === pageCount} onClick={() => setCurrentPage(visiblePage + 1)}>Next <ChevronRight size={14} /></button></div></div>
    </section>
  );
}

function ParcelProcessing({ module, shipments, canWrite, onTransition, onNotify }: Pick<Props, "module" | "shipments" | "canWrite" | "onTransition" | "onNotify">) {
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [waybill, setWaybill] = useState("");
  const [batch, setBatch] = useState("");
  const [condition, setCondition] = useState("Good");
  const [matched, setMatched] = useState<Shipment | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const queue = shipments.filter((item) => ["Booked", "Processing", "Received", "Sorted", "On hold", "Damaged"].includes(item.status));
  const filteredQueue = queue.filter((item) =>
    `${item.id} ${item.sender} ${item.recipient} ${item.from} ${item.to} ${item.status}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  function openVerification(shipment?: Shipment) {
    setWaybill(shipment?.id ?? "");
    setBatch("");
    setCondition("Good");
    setMatched(shipment ?? null);
    setError("");
    setVerifyOpen(true);
  }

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
    onNotify(`${matched.id}: ${status.toLowerCase()} recorded.`);
    setVerifyOpen(false);
  }

  return (
    <>
      <PageHeader module={module}>
        <button className="button button-primary" disabled={!canWrite} onClick={() => openVerification()} type="button"><ScanLine size={15} /> Verify parcel</button>
      </PageHeader>
      <section className="panel full-table-panel">
        <div className="panel-heading workflow-panel-heading"><div><h2>Processing queue</h2><p>{queue.length} shipments requiring receipt or sorting.</p></div></div>
        <SharedDataTable
          ariaLabel="Parcel processing queue"
          toolbar={<div className="table-toolbar">
            <label className="search-field module-search"><Search size={15} /><input aria-label="Search processing queue" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search waybill, person or route" /></label>
            <div className="toolbar-actions"><span className="table-record-count">{filteredQueue.length} of {queue.length} parcels</span></div>
          </div>}
          tableClassName="shipment-table processing-queue-table"
        >
          <thead><tr><th>Waybill</th><th>Sender → Recipient</th><th>Route</th><th>Current station</th><th>Status</th><th>Last updated</th><th>Action</th></tr></thead>
          <tbody>
            {filteredQueue.map((shipment) => <tr key={shipment.id}>
              <td><strong>{shipment.id}</strong></td>
              <td>{shipment.sender} → {shipment.recipient}</td>
              <td>{shipment.from} → {shipment.to}</td>
              <td>{shipment.station}</td>
              <td><span className={`status-badge ${shipment.status.toLowerCase().replaceAll(" ", "-")}`}>{shipment.status}</span></td>
              <td>{shipment.date}</td>
              <td><button className="button button-outline button-small" disabled={!canWrite} onClick={() => openVerification(shipment)} type="button"><ScanLine size={14} /> Verify</button></td>
            </tr>)}
            {filteredQueue.length === 0 && <tr><td className="empty-row" colSpan={7}><TableEmptyState
              icon={Package}
              title={queue.length ? "No parcels match these filters" : "No parcels in the processing queue"}
              description={queue.length ? "Try another waybill, sender, recipient, route, or status." : "Parcels will appear here when they are booked or received for processing."}
            /></td></tr>}
          </tbody>
        </SharedDataTable>
      </section>
      <p className="workflow-note"><ShieldCheck size={14} /> Each scan action adds a timestamped status event to shipment history. Batch closure and physical scanner integrations need a server/device connection.</p>

      {verifyOpen && <ModalShell
        titleId="parcel-verification-title"
        eyebrow="PARCEL PROCESSING"
        title="Verify shipment"
        description="Look up a shipment by its assigned waybill, confirm its condition, and record the processing action."
        onClose={() => setVerifyOpen(false)}
        closeLabel="Close parcel verification"
        className="parcel-processing-modal"
        footer={<div className="modal-actions">
          <button type="button" className="button button-outline" onClick={() => setVerifyOpen(false)}>Cancel</button>
          <button form="parcel-verification-form" className="button button-primary" type="submit"><ScanLine size={14} /> {matched ? "Verify another waybill" : "Find shipment"}</button>
        </div>}
      >
        <form id="parcel-verification-form" className="workflow-form" onSubmit={scan}>
          <label>Waybill number<input required value={waybill} onChange={(event) => { setWaybill(event.target.value); setMatched(null); }} placeholder="Enter the assigned waybill" /></label>
          <div className="workflow-two-col">
            <label>Batch / bag reference<input value={batch} onChange={(event) => setBatch(event.target.value)} placeholder="Optional batch reference" /></label>
            <SearchableSelect
              label="Parcel condition"
              name="parcel-condition"
              onChange={setCondition}
              options={["Good", "Packaging damaged", "Contents inspection required", "Unidentified"].map((item) => ({ value: item, label: item }))}
              value={condition}
            />
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
        </form>
        {matched && <div className="scan-result">
          <strong>{matched.id}</strong>
          <span>{matched.sender} → {matched.recipient}</span>
          <span>{matched.from} → {matched.to}</span>
          <span>Current status: {matched.status}</span>
          <div className="workflow-actions">
            <button type="button" className="button button-outline" disabled={!canWrite} onClick={() => update("Received")}>Receive</button>
            <button type="button" className="button button-outline" disabled={!canWrite} onClick={() => update("Sorted")}>Sort to destination</button>
            <button type="button" className="button button-outline" disabled={!canWrite || condition === "Good"} onClick={() => update(condition === "Unidentified" ? "On hold" : "Damaged")}>{condition === "Unidentified" ? "Hold unidentified parcel" : "Report damaged"}</button>
          </div>
        </div>}
      </ModalShell>}
    </>
  );
}

function DispatchWorkspace({ module, shipments, manifests, canWrite, stationScoped, currentStation, vehicles, onCreateManifest, onManifestAction }: Pick<Props, "module" | "shipments" | "manifests" | "canWrite" | "stationScoped" | "currentStation" | "vehicles" | "onCreateManifest" | "onManifestAction">) {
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
  const [closingManifestId, setClosingManifestId] = useState<string | null>(null);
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
  const arrivedManifests = manifests.filter((manifest) =>
    manifest.status === "Arrived"
    && (!stationScoped || manifest.destination === currentStation?.name),
  );

  function canCloseManifest(manifest: DispatchManifest) {
    const receiptCompleteStatuses = [
      "At pickup station",
      "Awaiting collection",
      "Out for delivery",
      "Delivery attempted",
      "Delivered",
      "Returned",
    ];
    return manifest.shipmentIds.length > 0 && manifest.shipmentIds.every((waybill) => {
      const shipment = shipments.find((item) => item.id === waybill);
      return shipment && receiptCompleteStatuses.includes(shipment.status);
    });
  }

  async function closeManifest(manifestId: string) {
    setClosingManifestId(manifestId);
    try {
      await onManifestAction(manifestId, "close");
    } finally {
      setClosingManifestId(null);
    }
  }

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
            {pageRows.length === 0 && <tr><td className="empty-row" colSpan={6}><TableEmptyState
              icon={Truck}
              title={dispatchable.length ? "No shipments match these filters" : "No shipments awaiting dispatch"}
              description={dispatchable.length ? "Try changing the search or dispatch filters." : "Eligible shipments will appear here when they are ready for a manifest."}
            /></td></tr>}</tbody>
        </SharedDataTable>
        <div className="table-pagination"><span><strong>{selectedIds.length}</strong> selected · {filtered.length} matching shipments</span><div><button className="pagination-button" disabled={visiblePage === 1} onClick={() => setPage(visiblePage - 1)}><ChevronLeft size={14} /> Previous</button><span className="page-count">{visiblePage} / {pageCount}</span><button className="pagination-button" disabled={visiblePage === pageCount} onClick={() => setPage(visiblePage + 1)}>Next <ChevronRight size={14} /></button></div></div>
      </section>

      {arrivedManifests.length > 0 && (
        <section className="panel workflow-manifests">
          <div className="panel-heading">
            <div>
              <h2>Arrived manifests</h2>
              <p>Release vehicles after destination-station receipt is complete.</p>
            </div>
          </div>
          {arrivedManifests.map((manifest) => {
            const readyToClose = canCloseManifest(manifest);
            return (
              <article className="manifest-card" key={manifest.id}>
                <div className="manifest-head">
                  <div>
                    <h3>{manifest.id}</h3>
                    <p>{manifest.route}</p>
                  </div>
                  <span className="status-badge dispatched"><i className="status-dot" /> Arrived</span>
                </div>
                <div className="manifest-info">
                  <div><span>Vehicle</span><strong>{manifest.vehicle || "Not assigned"}</strong></div>
                  <div><span>Driver</span><strong>{manifest.driver || "Not assigned"}</strong></div>
                  <div><span>Destination</span><strong>{manifest.destination}</strong></div>
                  <div><span>Parcels</span><strong>{manifest.shipmentIds.length}</strong></div>
                </div>
                {!readyToClose && (
                  <p className="dispatch-modal-help">Verify receipt of every parcel at the destination station before closing this manifest.</p>
                )}
                <button
                  className="button button-outline button-small"
                  disabled={!canWrite || !readyToClose || closingManifestId !== null}
                  onClick={() => void closeManifest(manifest.id)}
                  type="button"
                >
                  {closingManifestId === manifest.id ? "Closing manifest…" : "Close manifest and release vehicle"}
                </button>
              </article>
            );
          })}
        </section>
      )}

      {dispatchModalOpen && <ModalShell
        titleId="dispatch-modal-title"
        eyebrow="DISPATCH CONFIRMATION"
        title="Assign a vehicle"
        description={`${selectedShipments.length} parcel(s) · ${selectedRoute}`}
        onClose={() => setDispatchModalOpen(false)}
        closeLabel="Close dispatch dialog"
        closeDisabled={submitting}
        className="dispatch-modal"
        footer={<div className="modal-actions">
          <button type="button" className="button button-outline" disabled={submitting} onClick={() => setDispatchModalOpen(false)}>Cancel</button>
          <button form="dispatch-vehicle-form" className="button button-primary" type="submit" disabled={submitting || !selectedVehicle || !selectedVehicleHasDriver}>{submitting ? "Dispatching…" : "Confirm dispatch"} <Truck size={14} /></button>
        </div>}
      >
          <form id="dispatch-vehicle-form" onSubmit={submitDispatch}>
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
          </form>
      </ModalShell>}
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
            {pageRows.length === 0 && <tr><td className="empty-row" colSpan={7}><TableEmptyState
              icon={Package}
              title={queue.length ? "No shipments match these filters" : mode === "receive" ? "No inbound shipments expected" : "No parcels awaiting collection"}
              description={queue.length ? "Try changing the search or queue filters." : mode === "receive" ? "Inbound parcels will appear here when they are assigned to this station." : "Parcels will appear here after the receiving station verifies arrival."}
            /></td></tr>}</tbody>
        </SharedDataTable>
        <div className="table-pagination"><span><strong>{selectedIds.length}</strong> selected · {filtered.length} matching shipments</span><div><button className="pagination-button" disabled={visiblePage === 1} onClick={() => setPage(visiblePage - 1)}><ChevronLeft size={14} /> Previous</button><span className="page-count">{visiblePage} / {pageCount}</span><button className="pagination-button" disabled={visiblePage === pageCount} onClick={() => setPage(visiblePage + 1)}>Next <ChevronRight size={14} /></button></div></div>
      </section>

      {confirmOpen && <ModalShell
        titleId="station-action-title"
        eyebrow={mode === "receive" ? "INBOUND RECEIPT" : "RECIPIENT HANDOVER"}
        title={mode === "receive" ? "Confirm parcel receipt" : "Record collection"}
        description={`${selectedIds.length} parcel(s) selected`}
        onClose={() => setConfirmOpen(false)}
        closeLabel="Close station confirmation"
        closeDisabled={submitting}
        className="station-action-modal"
        footer={<div className="modal-actions">
          <button type="button" className="button button-outline" disabled={submitting} onClick={() => setConfirmOpen(false)}>Cancel</button>
          <button form="station-action-form" type="submit" className="button button-primary" disabled={submitting}>{submitting ? "Saving…" : mode === "receive" ? "Confirm receipt" : "Confirm collection"} <Check size={14} /></button>
        </div>}
      >
        <form id="station-action-form" onSubmit={(event) => { event.preventDefault(); void confirmAction(); }}>
          {mode === "receive"
            ? <div className="station-action-summary"><p>These parcels will be recorded as received at their destination station. The transporter and recipients will be notified.</p><ul>{queue.filter((shipment) => selectedIds.includes(shipment.id)).map((shipment) => <li key={shipment.id}><strong>{shipment.id}</strong><span>{shipment.to}</span></li>)}</ul></div>
            : <div className="station-collection-inputs">{queue.filter((shipment) => selectedIds.includes(shipment.id)).map((shipment) => <label key={shipment.id}><span><strong>{shipment.id}</strong><small>Expected recipient: {shipment.recipient}</small></span><input aria-label={`Verified recipient for ${shipment.id}`} value={recipientNames[shipment.id] ?? ""} onChange={(event) => setRecipientNames((current) => ({ ...current, [shipment.id]: event.target.value }))} placeholder="Verified recipient name" required /></label>)}</div>}
          {error && <p className="form-error" role="alert">{error}</p>}
        </form>
      </ModalShell>}
    </>
  );
}

function DeliveriesWorkspace({ module, shipments, deliveries, canWrite, onCreateDelivery, onDeliveryAction }: Pick<Props, "module" | "shipments" | "deliveries" | "canWrite" | "onCreateDelivery" | "onDeliveryAction">) {
  const [query, setQuery] = useState("");
  const [assignmentOpen, setAssignmentOpen] = useState(false);
  const [outcomeOpen, setOutcomeOpen] = useState(false);
  const [assignmentError, setAssignmentError] = useState("");
  const [outcomeError, setOutcomeError] = useState("");
  const [assignmentSubmitting, setAssignmentSubmitting] = useState(false);
  const [outcomeSubmitting, setOutcomeSubmitting] = useState(false);
  const [selectedWaybill, setSelectedWaybill] = useState("");
  const [activeAssignment, setActiveAssignment] = useState<DeliveryAssignment | null>(null);
  const [outcome, setOutcome] = useState<DeliveryStatus>("Out for delivery");
  const [recipientName, setRecipientName] = useState("");
  const [proofNotes, setProofNotes] = useState("");
  const eligible = shipments.filter((shipment) => ["Awaiting collection", "At pickup station", "Arrived at destination station", "Delivery attempted"].includes(shipment.status) && !deliveries.some((job) => job.waybill === shipment.id && ["Assigned", "Out for delivery"].includes(job.status)));
  const filteredDeliveries = deliveries.filter((assignment) => {
    const shipment = shipments.find((item) => item.id === assignment.waybill);
    return `${assignment.id} ${assignment.waybill} ${assignment.rider} ${assignment.riderPhone ?? ""} ${assignment.route} ${assignment.status} ${shipment?.recipient ?? ""}`.toLowerCase().includes(query.trim().toLowerCase());
  });

  function openAssignment() {
    setSelectedWaybill("");
    setAssignmentError("");
    setAssignmentOpen(true);
  }

  function openOutcome(assignment: DeliveryAssignment) {
    setActiveAssignment(assignment);
    setOutcome(assignment.status === "Out for delivery" ? "Delivered" : "Out for delivery");
    setRecipientName("");
    setProofNotes("");
    setOutcomeError("");
    setOutcomeOpen(true);
  }

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const waybill = String(values.get("waybill") ?? "");
    const shipment = eligible.find((item) => item.id === waybill);
    if (!shipment) {
      setAssignmentError("Select an eligible shipment that is not already assigned to an active delivery.");
      return;
    }
    const rider = String(values.get("rider") ?? "").trim();
    const assignment: DeliveryAssignment = {
      id: `DLV-${waybill}-${deliveries.length + 1}`,
      waybill,
      rider,
      riderPhone: String(values.get("riderPhone") ?? "").trim(),
      route: `${shipment.station} → ${shipment.deliveryAddress || shipment.to}`,
      instructions: String(values.get("instructions") ?? "").trim(),
      scheduledAt: String(values.get("scheduledAt") ?? ""),
      status: "Assigned",
      attemptCount: 0,
    };
    setAssignmentError("");
    setAssignmentSubmitting(true);
    try {
      const saved = await onCreateDelivery(assignment);
      if (saved) {
        form.reset();
        setAssignmentOpen(false);
      } else {
        setAssignmentError("The delivery assignment was not saved. Review the notification and try again.");
      }
    } finally {
      setAssignmentSubmitting(false);
    }
  }

  async function saveOutcome(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeAssignment) return;
    if (outcome === "Delivered" && !recipientName.trim()) {
      setOutcomeError("Enter the name of the person who received the parcel.");
      return;
    }
    if (outcome !== "Out for delivery" && !proofNotes.trim()) {
      setOutcomeError("Add handover or delivery-attempt notes.");
      return;
    }
    setOutcomeError("");
    setOutcomeSubmitting(true);
    try {
      const saved = await onDeliveryAction(activeAssignment.id, outcome, recipientName.trim(), proofNotes.trim());
      if (saved) setOutcomeOpen(false);
      else setOutcomeError("The delivery update was not saved. Review the notification and try again.");
    } finally {
      setOutcomeSubmitting(false);
    }
  }

  return (
    <>
      <PageHeader module={module}>
        <button className="button button-primary" disabled={!canWrite || eligible.length === 0} onClick={openAssignment} type="button"><Plus size={15} /> Assign delivery</button>
      </PageHeader>
      <section className="panel full-table-panel">
        <div className="panel-heading workflow-panel-heading"><div><h2>Delivery assignments</h2><p>{deliveries.length} assignments · Record attempts and recipient confirmation.</p></div></div>
        <SharedDataTable
          ariaLabel="Delivery assignments"
          toolbar={<div className="table-toolbar">
            <label className="search-field module-search"><Search size={15} /><input aria-label="Search delivery assignments" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search waybill, recipient, rider or route" /></label>
            <div className="toolbar-actions"><span className="table-record-count">{filteredDeliveries.length} of {deliveries.length} assignments</span></div>
          </div>}
          tableClassName="shipment-table delivery-assignment-table"
        >
          <thead><tr><th>Waybill / recipient</th><th>Rider</th><th>Route</th><th>Scheduled</th><th>Status</th><th>Attempts</th><th>Outcome notes</th><th>Action</th></tr></thead>
          <tbody>
            {filteredDeliveries.map((assignment) => {
              const shipment = shipments.find((item) => item.id === assignment.waybill);
              const scheduled = new Date(assignment.scheduledAt);
              const scheduledLabel = Number.isNaN(scheduled.getTime()) ? assignment.scheduledAt : scheduled.toLocaleString();
              const active = ["Assigned", "Out for delivery", "Delivery attempted"].includes(assignment.status);
              return <tr key={assignment.id}>
                <td title={assignment.instructions || undefined}><strong>{assignment.waybill}</strong><small>{shipment?.recipient ?? "Shipment record unavailable"} · {assignment.id}</small></td>
                <td><strong>{assignment.rider}</strong><small>{assignment.riderPhone || "No phone recorded"}</small></td>
                <td>{assignment.route}</td>
                <td>{scheduledLabel}</td>
                <td><span className={`status-badge ${assignment.status.toLowerCase().replaceAll(" ", "-")}`}>{assignment.status}</span></td>
                <td>{assignment.attemptCount}</td>
                <td>{assignment.proofNotes ? <><strong>{assignment.recipientName || "Delivery note"}</strong><small>{assignment.proofNotes}</small></> : <span className="muted-cell">No outcome recorded</span>}</td>
                <td>{active
                  ? <button className="button button-outline button-small" disabled={!canWrite} onClick={() => openOutcome(assignment)} type="button">Manage</button>
                  : <span className="muted-cell">Closed</span>}</td>
              </tr>;
            })}
            {filteredDeliveries.length === 0 && <tr><td className="empty-row" colSpan={8}><TableEmptyState
              icon={Truck}
              title={deliveries.length ? "No assignments match these filters" : "No delivery assignments yet"}
              description={deliveries.length ? "Try another search term." : eligible.length ? "Create an assignment for an eligible parcel to begin delivery tracking." : "Eligible shipments will appear here after they are available for home delivery."}
              action={canWrite && eligible.length > 0 ? <button className="text-button" onClick={openAssignment} type="button">Assign a delivery <Plus size={13} /></button> : undefined}
            /></td></tr>}
          </tbody>
        </SharedDataTable>
      </section>
      <p className="workflow-note"><ShieldCheck size={14} /> Record the handover recipient and delivery notes. Photo or signature proof requires a configured secure file-storage provider.</p>

      {assignmentOpen && <ModalShell
        titleId="delivery-assignment-title"
        eyebrow="DELIVERY OPERATIONS"
        title="Assign a delivery"
        description="Select an eligible shipment and record the assigned rider, schedule, and handover instructions."
        onClose={() => setAssignmentOpen(false)}
        closeLabel="Close delivery assignment"
        closeDisabled={assignmentSubmitting}
        className="delivery-assignment-modal"
        footer={<div className="modal-actions">
          <button type="button" className="button button-outline" disabled={assignmentSubmitting} onClick={() => setAssignmentOpen(false)}>Cancel</button>
          <button form="delivery-assignment-form" className="button button-primary" type="submit" disabled={assignmentSubmitting || !selectedWaybill}>
            {assignmentSubmitting ? <><LoaderCircle className="animate-spin" size={14} /> Assigning…</> : <><Truck size={14} /> Assign rider</>}
          </button>
        </div>}
      >
        <form id="delivery-assignment-form" className="workflow-form" onSubmit={(event) => void assign(event)}>
          <SearchableSelect
            label="Eligible shipment"
            name="waybill"
            options={eligible.map((shipment) => ({ value: shipment.id, label: `${shipment.id} · ${shipment.recipient} · ${shipment.status}` }))}
            placeholder="Select shipment"
            required
            value={selectedWaybill}
            onChange={setSelectedWaybill}
          />
          <label>Rider / delivery agent<input name="rider" required placeholder="Enter rider name or staff reference" /></label>
          <label>Rider phone<input name="riderPhone" type="tel" placeholder="Enter rider contact number" /></label>
          <label>Scheduled delivery<input name="scheduledAt" type="datetime-local" defaultValue={currentTime()} required /></label>
          <label>Delivery instructions<textarea name="instructions" rows={3} placeholder="Optional safe-handover or access instructions" /></label>
          {eligible.length === 0 && <p className="form-error" role="status">There are no shipments currently eligible for home delivery.</p>}
          {assignmentError && <p className="form-error" role="alert">{assignmentError}</p>}
        </form>
      </ModalShell>}

      {outcomeOpen && activeAssignment && <ModalShell
        titleId="delivery-outcome-title"
        eyebrow="DELIVERY UPDATE"
        title="Manage delivery"
        description={`${activeAssignment.waybill} · ${activeAssignment.rider}`}
        onClose={() => setOutcomeOpen(false)}
        closeLabel="Close delivery update"
        closeDisabled={outcomeSubmitting}
        className="delivery-outcome-modal"
        footer={<div className="modal-actions">
          <button type="button" className="button button-outline" disabled={outcomeSubmitting} onClick={() => setOutcomeOpen(false)}>Cancel</button>
          <button form="delivery-outcome-form" className="button button-primary" type="submit" disabled={outcomeSubmitting}>
            {outcomeSubmitting ? <><LoaderCircle className="animate-spin" size={14} /> Saving…</> : <><Check size={14} /> {outcome === "Out for delivery" ? "Start delivery run" : "Record outcome"}</>}
          </button>
        </div>}
      >
        <form id="delivery-outcome-form" className="workflow-form" onSubmit={(event) => void saveOutcome(event)}>
          <SearchableSelect
            label="Delivery status"
            name="outcome"
            options={[
              { value: "Out for delivery", label: "Out for delivery" },
              { value: "Delivered", label: "Delivered" },
              { value: "Delivery attempted", label: "Delivery attempted" },
              { value: "Returned to station", label: "Returned to station" },
            ]}
            value={outcome}
            onChange={(value) => { setOutcome(value as DeliveryStatus); setOutcomeError(""); }}
          />
          {outcome === "Delivered" && <label>Recipient name<input value={recipientName} onChange={(event) => setRecipientName(event.target.value)} required placeholder="Name of the person who received the parcel" /></label>}
          {outcome !== "Out for delivery" && <label>Proof / attempt notes<textarea value={proofNotes} onChange={(event) => setProofNotes(event.target.value)} rows={3} required placeholder={outcome === "Delivered" ? "Record handover details or proof reference" : "Explain why delivery was unsuccessful or returned"} /></label>}
          {outcomeError && <p className="form-error" role="alert">{outcomeError}</p>}
        </form>
      </ModalShell>}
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
  const [transferOpen, setTransferOpen] = useState(false);
  const [selectedWaybill, setSelectedWaybill] = useState("");
  const [destination, setDestination] = useState("");
  const [reference, setReference] = useState("");
  const [error, setError] = useState("");
  const receivingStations = stations.filter((item) => item.status !== "Closed");

  function openTransfer(shipment?: Shipment) {
    setSelectedWaybill(shipment?.id ?? "");
    setDestination("");
    setReference("");
    setError("");
    setMessage("");
    setTransferOpen(true);
  }

  function transfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const shipment = eligible.find((item) => item.id === selectedWaybill);
    if (!shipment || !destination || destination === shipment.to) {
      setError("Choose an eligible shipment and a receiving station different from its current destination.");
      return;
    }
    const transferDetail = `Inter-station transfer rerouted to ${destination}${reference.trim() ? `; reference ${reference.trim()}` : ""}.`;
    onTransition(shipment.id, shipment.status, transferDetail, shipment.from, destination);
    setMessage(`${shipment.id} destination updated to ${destination}. Dispatch it on the assigned route when ready.`);
    setTransferOpen(false);
  }
  return <>
    <PageHeader module={module}>
      <button className="button button-primary" disabled={!canWrite || eligible.length === 0 || receivingStations.length === 0} onClick={() => openTransfer()} type="button"><Plus size={15} /> Start station transfer</button>
    </PageHeader>
    {message && <p role="status" className="workflow-success transfer-success">{message}</p>}
    <DataTable
      mode="transfers"
      shipments={eligible}
      onTransition={onTransition}
      canWrite={canWrite}
      stationScoped={stationScoped}
      currentStation={currentStation}
      onTransferRequest={openTransfer}
    />
    {transferOpen && <ModalShell
      titleId="station-transfer-title"
      eyebrow="INTER-STATION TRANSFER"
      title="Reroute shipment"
      description="Choose the receiving station. The updated destination and transfer reference will be added to the waybill history."
      onClose={() => setTransferOpen(false)}
      closeLabel="Close station transfer"
      className="station-transfer-modal"
      footer={<div className="modal-actions">
        <button type="button" className="button button-outline" onClick={() => setTransferOpen(false)}>Cancel</button>
        <button form="station-transfer-form" className="button button-primary" type="submit" disabled={!canWrite || !selectedWaybill || !destination}><Truck size={14} /> Update destination</button>
      </div>}
    >
      <form id="station-transfer-form" className="workflow-form" onSubmit={transfer}>
        <SearchableSelect
          label="Eligible shipment"
          name="waybill"
          options={eligible.map((item) => ({ value: item.id, label: `${item.id} · ${item.station} · ${item.status}` }))}
          placeholder="Select eligible parcel"
          required
          value={selectedWaybill}
          onChange={setSelectedWaybill}
        />
        <SearchableSelect
          label="Receiving station"
          name="destination"
          options={receivingStations.map((item) => ({ value: item.name, label: item.name }))}
          placeholder="Select station"
          required
          value={destination}
          onChange={(value) => { setDestination(value); setError(""); }}
        />
        <label>Transfer reference<input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Optional handover reference" /></label>
        {error && <p role="alert" className="form-error">{error}</p>}
      </form>
    </ModalShell>}
  </>;
}
