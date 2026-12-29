"use client";

import {
  ArrowRight,
  ArrowUpDown,
  Building2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  FileText,
  Filter,
  KeyRound,
  MapPin,
  MoreHorizontal,
  Package,
  Plus,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import { getCountries, parsePhoneNumberFromString } from "libphonenumber-js";
import type { Range, RangeKeyDict, StaticRange } from "react-date-range";
import {
  FormEvent,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ModuleEntry,
  moduleByKey,
  moduleByTitle,
  moduleGroups,
} from "../data/module-catalog";
import type { CashflowEntry, KenyaStation } from "../data/kenya";
import {
  tenantResourceActionsForScope,
  tenantResourceCatalog,
  type TenantAction,
} from "../lib/tenant-permissions";
import { SearchableSelect, phoneCountryOptions } from "./shipment-create-modal";
import ModalShell from "./modal-shell";
import {
  getModuleStatuses,
  getRecordFields,
  type InventoryStockLevel,
  type ModuleFormField,
  type ModuleRecord,
} from "../data/module-records";
import {
  DispatchManifest,
  shipmentStatuses,
  Shipment,
} from "../data/operations";
import { formatKenyanCurrency, formatKenyanDateTime } from "../data/kenya";
import DataTable, { TableEmptyState } from "./data-table";
import StatCard from "./stat-card";
import ExportMenu from "./export-menu";

const FinancialDateRangePicker = lazy(() =>
  import("react-date-range").then((module) => ({
    default: module.DateRangePicker,
  })),
);

type Props = {
  module: ModuleEntry;
  records: ModuleRecord[];
  inventoryStockLevels: InventoryStockLevel[];
  cashflowEntries: CashflowEntry[];
  stations: KenyaStation[];
  shipments: Shipment[];
  manifests: DispatchManifest[];
  onCreate: (record: ModuleRecord) => Promise<void>;
  onUpdate: (record: ModuleRecord) => Promise<void>;
  onDelete: (recordId: string) => Promise<void>;
  onCreateInvoiceFromQuotation: (quotationId: string) => Promise<void>;
  onRecordCashflow: (type: CashflowEntry["type"]) => void;
  onInviteDriver: (employeeId: string) => Promise<string>;
  onManifestAction: (
    manifestId: string,
    action: "dispatch" | "arrive" | "close",
    detail?: string,
  ) => void;
  onNotify: (message: string) => void;
  canWrite: boolean;
  canManagePermissions: boolean;
  onTrack: (waybill: string) => void;
};

const internalRecordFieldKeys = new Set(["previousAssetStatus"]);

function recordStationName(record: ModuleRecord) {
  return (
    record.fields.station?.trim() ||
    record.fields.location?.trim() ||
    record.location.trim()
  );
}

function shipmentStationName(shipment: Shipment) {
  return shipment.destinationStation || shipment.to || shipment.station;
}

function recordBelongsToStation(record: ModuleRecord, stationName: string) {
  return recordStationName(record).toLowerCase() === stationName.toLowerCase();
}

function canonicalStationLocation(value: string) {
  return ["hq", "headquarters", "headquarters / hq", "network-wide"].includes(value.trim().toLowerCase())
    ? "HQ"
    : value;
}

type EmployeePermissionAction = TenantAction;

function isHeadquartersLocation(value: string) {
  return ["hq", "headquarters", "headquarters / hq", "network-wide"].includes(value.trim().toLowerCase());
}

function permissionsForWorkLocation(
  permissions: Record<string, EmployeePermissionAction[]>,
  location: string,
) {
  const stationLevel = !isHeadquartersLocation(location);
  if (!stationLevel) return permissions;
  const scopedPermissions: Record<string, EmployeePermissionAction[]> = {};
  for (const [resourceKey, actions] of Object.entries(permissions)) {
    const availableActions = tenantResourceActionsForScope(resourceKey, stationLevel);
    const permittedActions = actions.filter((action): action is EmployeePermissionAction =>
      availableActions.includes(action),
    );
    if (permittedActions.length > 0) scopedPermissions[resourceKey] = permittedActions;
  }
  return scopedPermissions;
}

function employeePermissionPreset(role: string) {
  const groupsByRole: Record<string, string[]> = {
    manager: moduleGroups.map((group) => group.key).filter((key) => key !== "administration" && key !== "workspace"),
    operations: ["courier-operations", "station-management"],
    finance: ["sales-billing", "finance-accounting", "procurement", "reports-analytics"],
    station_agent: ["courier-operations", "station-management"],
    rider: ["rider-portal"],
    driver: ["driver-workspace"],
    viewer: [],
  };
  const permittedGroups = new Set(groupsByRole[role] ?? []);
  const result: Record<string, EmployeePermissionAction[]> = {};
  for (const module of tenantResourceCatalog) {
    if (!permittedGroups.has(module.groupKey)) continue;
    result[module.key] = [...module.actions];
  }
  return result;
}

function parseEmployeePermissions(value: string | undefined, role: string) {
  if (value) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        return parsed as Record<string, EmployeePermissionAction[]>;
      }
    } catch {
      return employeePermissionPreset(role);
    }
  }
  return employeePermissionPreset(role);
}

function recordMatchesStationScope(record: ModuleRecord, stationName: string) {
  const recordStation = recordStationName(record);
  return (
    !recordStation ||
    recordStation.toLowerCase() === "network-wide" ||
    ["hq", "headquarters", "headquarters / hq"].includes(recordStation.toLowerCase()) ||
    recordBelongsToStation(record, stationName)
  );
}

type ShipmentRevenueRow = {
  shipment: Shipment;
  amount: number;
  station: string;
  paymentSource: string;
};

function paidShipmentRevenue(
  shipments: Shipment[],
  records: ModuleRecord[],
): ShipmentRevenueRow[] {
  const invoiceModuleKey = moduleByTitle.get("Invoices")?.key;
  const paymentModuleKey = moduleByTitle.get("Payments")?.key;
  const invoicesByWaybill = new Map<string, ModuleRecord>();
  const verifiedPaymentsByInvoice = new Map<string, number>();

  for (const record of records) {
    if (
      record.moduleKey === invoiceModuleKey &&
      record.fields.waybill?.trim()
    ) {
      invoicesByWaybill.set(record.fields.waybill.trim().toUpperCase(), record);
    }
    if (
      record.moduleKey === paymentModuleKey &&
      record.status.toLowerCase() === "verified" &&
      record.fields.invoiceId?.trim()
    ) {
      const invoiceId = record.fields.invoiceId.trim();
      verifiedPaymentsByInvoice.set(
        invoiceId,
        (verifiedPaymentsByInvoice.get(invoiceId) ?? 0) +
          Number(record.amount || record.fields.amount || 0),
      );
    }
  }

  return shipments.flatMap((shipment) => {
    const invoice = invoicesByWaybill.get(shipment.id.trim().toUpperCase());
    const verifiedAmount = invoice
      ? (verifiedPaymentsByInvoice.get(invoice.id) ?? 0)
      : 0;
    const invoiceAmount = invoice
      ? Number(invoice.amount || invoice.fields.total || 0)
      : 0;
    const manuallyPaid =
      shipment.paymentStatus?.toLowerCase().startsWith("paid") ?? false;
    const invoiceMarkedPaid = invoice
      ? ["paid", "paid — manually recorded"].includes(
          invoice.status.toLowerCase(),
        ) ||
        invoice.fields.paymentStatus?.toLowerCase().startsWith("paid") === true
      : false;
    const verifiedInvoicePaid =
      invoiceAmount > 0 && verifiedAmount >= invoiceAmount;

    if (manuallyPaid) {
      return [
        {
          shipment,
          amount: shipment.amount,
          station: shipmentStationName(shipment),
          paymentSource: "Manually recorded",
        },
      ];
    }
    if (verifiedInvoicePaid) {
      return [
        {
          shipment,
          amount: verifiedAmount,
          station: shipmentStationName(shipment),
          paymentSource: "Verified invoice payment",
        },
      ];
    }
    if (invoiceMarkedPaid) {
      return [
        {
          shipment,
          amount: invoiceAmount || shipment.amount,
          station: shipmentStationName(shipment),
          paymentSource: "Invoice marked paid",
        },
      ];
    }
    return [];
  });
}

function toCsv(records: ModuleRecord[]) {
  const fieldKeys = Array.from(
    new Set(
      records.flatMap((record) =>
        Object.keys(record.fields).filter(
          (key) => !internalRecordFieldKeys.has(key),
        ),
      ),
    ),
  );
  const rows = [
    [
      "Reference",
      "Name",
      "Status",
      "Owner",
      "Location",
      "Amount",
      "Notes",
      ...fieldKeys,
    ],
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
  return rows
    .map((row) =>
      row.map((field) => `"${field.replaceAll('"', '""')}"`).join(","),
    )
    .join("\r\n");
}

function StationPerformanceSummary({
  module,
  stations,
  shipments,
  employees,
  onNotify,
}: {
  module: ModuleEntry;
  stations: KenyaStation[];
  shipments: Shipment[];
  employees: ModuleRecord[];
  onNotify: (message: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [stationStatusFilter, setStationStatusFilter] = useState("all");
  const stationMetrics = stations.map((station) => {
    const stationShipments = shipments.filter(
      (shipment) => shipment.station === station.name,
    );
    const activeParcels = stationShipments.filter(
      (shipment) =>
        !["Delivered", "Cancelled", "Returned"].includes(shipment.status),
    ).length;
    const assignedStaff = employees.filter(
      (employee) =>
        employee.status.toLowerCase() === "active" &&
        (employee.fields.location || employee.location).trim() === station.name,
    ).length;

    return {
      station,
      activeParcels,
      assignedStaff,
      awaitingCollection: stationShipments.filter(
        (shipment) =>
          shipment.status === "At pickup station" ||
          shipment.status === "Awaiting collection",
      ).length,
      collectedToday: stationShipments.filter(
        (shipment) =>
          shipment.status === "Delivered" &&
          shipment.events[0]?.time.startsWith("Today"),
      ).length,
      occupancy:
        station.capacity > 0
          ? Math.min(100, Math.round((activeParcels / station.capacity) * 100))
          : 0,
    };
  });
  const activeStationCount = stations.filter(
    (station) => station.status !== "Closed",
  ).length;
  const totalActiveParcels = stationMetrics.reduce(
    (total, metric) => total + metric.activeParcels,
    0,
  );
  const totalAwaitingCollection = stationMetrics.reduce(
    (total, metric) => total + metric.awaitingCollection,
    0,
  );
  const totalCapacity = stations.reduce(
    (total, station) => total + station.capacity,
    0,
  );
  const networkOccupancy =
    totalCapacity > 0
      ? Math.round((totalActiveParcels / totalCapacity) * 1000) / 10
      : 0;
  const filteredStationMetrics = stationMetrics.filter(({ station }) => {
    const searchText =
      `${station.name} ${station.location} ${station.code ?? ""}`.toLowerCase();
    return (
      searchText.includes(query.trim().toLowerCase()) &&
      (stationStatusFilter === "all" || station.status === stationStatusFilter)
    );
  });

  function exportRows() {
    const rows = [
      [
        "Station",
        "Location",
        "Status",
        "Active parcels",
        "Awaiting collection",
        "Collected today",
        "Assigned staff",
        "Capacity",
        "Occupancy",
      ],
      ...filteredStationMetrics.map(
        ({
          station,
          activeParcels,
          awaitingCollection,
          collectedToday,
          assignedStaff,
          occupancy,
        }) => [
          station.name,
          station.location,
          station.status,
          String(activeParcels),
          String(awaitingCollection),
          String(collectedToday),
          String(assignedStaff),
          String(station.capacity),
          `${occupancy}%`,
        ],
      ),
    ];
    const csv = rows
      .map((row) =>
        row.map((value) => `"${value.replaceAll('"', '""')}"`).join(","),
      )
      .join("\r\n");
    const href = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = href;
    link.download = `${module.key}-station-report.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    onNotify("Station report CSV downloaded.");
  }

  return (
    <>
      <div className="welcome-row page-title-row module-title-row">
        <div>
          <p className="eyebrow">
            {module.groupTitle} / {module.title}
          </p>
          <h1>{module.title}</h1>
          <p className="page-intro">{descriptionFor(module)}</p>
        </div>
        <div className="toolbar-actions">
          <ExportMenu filename="station-reports" onExportCSV={exportRows} />
        </div>
      </div>
      <section className="metrics-grid">
        <StatCard
          icon={Building2}
          tone="blue"
          tag="Network"
          label="Active stations"
          value={activeStationCount}
          unit="stations"
          caption="Not marked closed"
          href="#station-performance-table"
        />
        <StatCard
          icon={Package}
          tone="purple"
          tag="Current"
          label="Active parcels"
          value={totalActiveParcels}
          unit="parcels"
          caption="Linked to station locations"
          href="#station-performance-table"
        />
        <StatCard
          icon={Clock3}
          tone="orange"
          tag="Pickup"
          label="Awaiting collection"
          value={totalAwaitingCollection}
          unit="parcels"
          caption="At pickup stations"
          href="#station-performance-table"
        />
        <StatCard
          icon={MapPin}
          tone="green"
          tag="Capacity"
          label="Network occupancy"
          value={`${networkOccupancy}%`}
          caption="Active parcels against total capacity"
          href="#station-performance-table"
        />
      </section>
      <section
        className="panel full-table-panel"
        id="station-performance-table"
      >
        <div className="panel-heading">
          <div>
            <h2>
              {module.title === "Station Reports"
                ? "Station activity by location"
                : "Station performance"}
            </h2>
            <p>
              Current parcel volume, pickup queue, staffing and capacity by
              station.
            </p>
          </div>
        </div>
        <DataTable
          ariaLabel="Station performance by location"
          tableClassName="shipment-table module-record-table"
          toolbar={
            <div className="table-toolbar">
              <div className="search-field module-search">
                <Search size={16} />
                <input
                  aria-label="Search stations"
                  placeholder="Search station, location or code..."
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <div className="toolbar-actions">
                <select
                  aria-label="Filter by station status"
                  className="page-size-select"
                  value={stationStatusFilter}
                  onChange={(event) =>
                    setStationStatusFilter(event.target.value)
                  }
                >
                  <option value="all">All statuses</option>
                  <option value="Open">Open</option>
                  <option value="Busy">Busy</option>
                  <option value="Closed">Closed</option>
                </select>
              </div>
            </div>
          }
        >
          <thead>
            <tr>
              <th>#</th>
              <th>Station</th>
              <th>Status</th>
              <th>Active parcels</th>
              <th>Awaiting collection</th>
              <th>Collected today</th>
              <th>Assigned staff</th>
              <th>Capacity</th>
              <th>Occupancy</th>
            </tr>
          </thead>
          <tbody>
            {filteredStationMetrics.map(
              (
                {
                  station,
                  activeParcels,
                  awaitingCollection,
                  collectedToday,
                  assignedStaff,
                  occupancy,
                },
                index,
              ) => (
                <tr key={station.id ?? station.name}>
                  <td>{index + 1}</td>
                  <td>
                    <strong>{station.name}</strong>
                    <span className="cell-caption">{station.location}</span>
                  </td>
                  <td>
                    <StatusTag status={station.status} />
                  </td>
                  <td>{activeParcels}</td>
                  <td>{awaitingCollection}</td>
                  <td>{collectedToday}</td>
                  <td>{assignedStaff}</td>
                  <td>{station.capacity}</td>
                  <td>{occupancy}%</td>
                </tr>
              ),
            )}
            {filteredStationMetrics.length === 0 && (
              <tr>
                <td className="empty-row" colSpan={9}>
                  <TableEmptyState
                    icon={Building2}
                    title={
                      stationMetrics.length === 0
                        ? "No stations configured"
                        : "No stations match these filters"
                    }
                    description={
                      stationMetrics.length === 0
                        ? "Station performance will appear here after pickup stations are added."
                        : "Try changing the search or station status filter."
                    }
                  />
                </td>
              </tr>
            )}
          </tbody>
        </DataTable>
      </section>
    </>
  );
}

function ShipmentReportSummary({
  module,
  shipments,
  stations,
  onNotify,
}: {
  module: ModuleEntry;
  shipments: Shipment[];
  stations: KenyaStation[];
  onNotify: (message: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [stationFilter, setStationFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const filteredShipments = shipments.filter((shipment) => {
    const searchText = [
      shipment.id,
      shipment.sender,
      shipment.recipient,
      shipment.from,
      shipment.to,
      shipment.station,
      shipment.status,
    ]
      .join(" ")
      .toLowerCase();
    const shipmentDate = new Date(shipment.date);
    const dateKey = Number.isNaN(shipmentDate.getTime())
      ? ""
      : shipmentDate.toISOString().slice(0, 10);
    return (
      searchText.includes(query.trim().toLowerCase()) &&
      (statusFilter === "all" || shipment.status === statusFilter) &&
      (stationFilter === "all" || shipment.station === stationFilter) &&
      (!fromDate || dateKey >= fromDate) &&
      (!toDate || dateKey <= toDate)
    );
  });
  const deliveredCount = filteredShipments.filter(
    (shipment) => shipment.status === "Delivered",
  ).length;
  const inTransitCount = filteredShipments.filter((shipment) =>
    ["Dispatched", "In transit"].includes(shipment.status),
  ).length;
  const awaitingCollectionCount = filteredShipments.filter((shipment) =>
    ["At pickup station", "Awaiting collection"].includes(shipment.status),
  ).length;
  const exceptionCount = filteredShipments.filter((shipment) =>
    ["Delayed", "Delivery attempted", "Damaged", "Lost", "On hold"].includes(
      shipment.status,
    ),
  ).length;

  function exportRows() {
    const rows = [
      [
        "Waybill",
        "Sender",
        "Recipient",
        "Origin",
        "Destination",
        "Station",
        "Booking date",
        "Status",
        "Recorded charge (KES)",
      ],
      ...filteredShipments.map((shipment) => [
        shipment.id,
        shipment.sender,
        shipment.recipient,
        shipment.from,
        shipment.to,
        shipment.station,
        shipment.date,
        shipment.status,
        String(shipment.amount),
      ]),
    ];
    const csv = rows
      .map((row) =>
        row.map((value) => `"${value.replaceAll('"', '""')}"`).join(","),
      )
      .join("\r\n");
    const href = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = href;
    link.download = `${module.key}-shipments.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    onNotify("Shipment report CSV downloaded.");
  }

  return (
    <>
      <div className="welcome-row page-title-row module-title-row">
        <div>
          <p className="eyebrow">
            {module.groupTitle} / {module.title}
          </p>
          <h1>{module.title}</h1>
          <p className="page-intro">{descriptionFor(module)}</p>
        </div>
        <div className="toolbar-actions">
          <ExportMenu filename="shipment-reports" onExportCSV={exportRows} />
        </div>
      </div>
      <section className="metrics-grid">
        <StatCard
          icon={Package}
          tone="blue"
          tag="Filtered results"
          label="Shipments"
          value={filteredShipments.length}
          caption="Matching current report filters"
          href="#shipment-report-table"
        />
        <StatCard
          icon={ShieldCheck}
          tone="green"
          tag="Delivery"
          label="Delivered"
          value={deliveredCount}
          unit="shipments"
          caption="Marked delivered"
          href="#shipment-report-table"
        />
        <StatCard
          icon={MapPin}
          tone="purple"
          tag="Network"
          label="In transit"
          value={inTransitCount}
          unit="shipments"
          caption={`${awaitingCollectionCount} awaiting collection`}
          href="#shipment-report-table"
        />
        <StatCard
          icon={Clock3}
          tone="orange"
          tag="Review"
          label="Exceptions"
          value={exceptionCount}
          unit="shipments"
          caption="Delayed, attempted, damaged, lost or on hold"
          href="#shipment-report-table"
        />
      </section>
      <section className="panel full-table-panel" id="shipment-report-table">
        <div className="panel-heading">
          <div>
            <h2>Shipment activity</h2>
            <p>
              Recorded shipment statuses and charges; charges are not proof of
              settlement.
            </p>
          </div>
        </div>
        <DataTable
          ariaLabel={`${module.title} shipment report`}
          tableClassName="shipment-table module-record-table"
          toolbar={
            <div className="table-toolbar">
              <div className="search-field module-search">
                <Search size={16} />
                <input
                  aria-label="Search shipment report"
                  placeholder="Search waybill, person, route or station..."
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <div className="toolbar-actions">
                <select
                  aria-label="Filter shipment report by status"
                  className="page-size-select"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                >
                  <option value="all">All statuses</option>
                  {shipmentStatuses.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter shipment report by station"
                  className="page-size-select"
                  value={stationFilter}
                  onChange={(event) => setStationFilter(event.target.value)}
                >
                  <option value="all">All stations</option>
                  {stations.map((station) => (
                    <option
                      key={station.id ?? station.name}
                      value={station.name}
                    >
                      {station.name}
                    </option>
                  ))}
                </select>
                <label className="search-field module-search">
                  <span>From</span>
                  <input
                    aria-label="Shipment report from date"
                    type="date"
                    value={fromDate}
                    onChange={(event) => setFromDate(event.target.value)}
                  />
                </label>
                <label className="search-field module-search">
                  <span>To</span>
                  <input
                    aria-label="Shipment report to date"
                    type="date"
                    value={toDate}
                    onChange={(event) => setToDate(event.target.value)}
                  />
                </label>
              </div>
            </div>
          }
        >
          <thead>
            <tr>
              <th>Waybill</th>
              <th>Sender → Recipient</th>
              <th>Origin → Destination</th>
              <th>Station</th>
              <th>Booking date</th>
              <th>Status</th>
              <th>Recorded charge</th>
            </tr>
          </thead>
          <tbody>
            {filteredShipments.map((shipment) => (
              <tr key={shipment.id}>
                <td>
                  <strong>{shipment.id}</strong>
                </td>
                <td>
                  {shipment.sender} → {shipment.recipient}
                </td>
                <td>
                  {shipment.from} → {shipment.to}
                </td>
                <td>{shipment.station}</td>
                <td>{shipment.date}</td>
                <td>
                  <StatusTag status={shipment.status} />
                </td>
                <td>{formatKenyanCurrency(shipment.amount)}</td>
              </tr>
            ))}
            {filteredShipments.length === 0 && (
              <tr>
                <td className="empty-row" colSpan={7}>
                  <TableEmptyState
                    icon={Package}
                    title={
                      shipments.length
                        ? "No shipments match these filters"
                        : "No shipment data"
                    }
                    description={
                      shipments.length
                        ? "Try changing the search, station, status or date range."
                        : "Shipment activity will appear here when the workspace has shipment records."
                    }
                  />
                </td>
              </tr>
            )}
          </tbody>
        </DataTable>
      </section>
    </>
  );
}

function StatusTag({ status }: { status: string }) {
  const className = status
    .toLowerCase()
    .replaceAll(" ", "-")
    .replaceAll("—", "");
  return (
    <span className={`status-badge ${className}`}>
      <i className="status-dot" />
      {status}
    </span>
  );
}

type RecordFormCopy = {
  createTitle: string;
  editTitle: string;
  createAction: string;
  editAction: string;
  description: string;
};

const recordFormCopyByTitle: Record<string, RecordFormCopy> = {
  "All Stations": {
    createTitle: "Add pickup station",
    editTitle: "Update pickup station",
    createAction: "Add station",
    editAction: "Save station",
    description:
      "Add a station location, operating details and local contact information.",
  },
  Employees: {
    createTitle: "Add employee",
    editTitle: "Update employee profile",
    createAction: "Add employee",
    editAction: "Save employee",
    description:
      "Create a staff profile with role, contact, department and work-station details.",
  },
  Departments: {
    createTitle: "Add department",
    editTitle: "Update department",
    createAction: "Add department",
    editAction: "Save department",
    description:
      "Maintain the organization’s department directory for staff assignments.",
  },
  "Positions & Job Titles": {
    createTitle: "Add position",
    editTitle: "Update position",
    createAction: "Add position",
    editAction: "Save position",
    description:
      "Define a job title and its department for workforce planning.",
  },
  "Employee Contracts": {
    createTitle: "Add employee contract",
    editTitle: "Update employee contract",
    createAction: "Add contract",
    editAction: "Save contract",
    description:
      "Record an employee’s contract type, dates and employment terms.",
  },
  Onboarding: {
    createTitle: "Start employee onboarding",
    editTitle: "Update onboarding plan",
    createAction: "Start onboarding",
    editAction: "Save onboarding plan",
    description:
      "Track an employee’s start date, assigned support and onboarding progress.",
  },
  Attendance: {
    createTitle: "Record attendance",
    editTitle: "Update attendance",
    createAction: "Record attendance",
    editAction: "Save attendance",
    description:
      "Log an employee’s attendance date, working hours and attendance outcome.",
  },
  "Shifts & Scheduling": {
    createTitle: "Add staff shift",
    editTitle: "Update staff shift",
    createAction: "Add shift",
    editAction: "Save shift",
    description:
      "Schedule station coverage and record the time window for each shift.",
  },
  "Leave Management": {
    createTitle: "Submit leave request",
    editTitle: "Update leave request",
    createAction: "Submit request",
    editAction: "Save request",
    description:
      "Record a leave request with the employee, leave type and requested dates.",
  },
  Overtime: {
    createTitle: "Record overtime",
    editTitle: "Update overtime",
    createAction: "Record overtime",
    editAction: "Save overtime",
    description: "Log additional hours worked and the reason for the overtime.",
  },
  "Employee Loans & Advances": {
    createTitle: "Add employee loan or advance",
    editTitle: "Update loan or advance",
    createAction: "Add loan",
    editAction: "Save loan",
    description:
      "Track an employee advance, approved amount and repayment details.",
  },
  "Performance Management": {
    createTitle: "Create performance review",
    editTitle: "Update performance review",
    createAction: "Create review",
    editAction: "Save review",
    description:
      "Record a performance review period, assessment and follow-up actions.",
  },
  "Disciplinary Records": {
    createTitle: "Record disciplinary case",
    editTitle: "Update disciplinary case",
    createAction: "Record case",
    editAction: "Save case",
    description:
      "Document an employee incident, review outcome and agreed action.",
  },
  "Employee Documents": {
    createTitle: "Add employee document",
    editTitle: "Update employee document",
    createAction: "Add document",
    editAction: "Save document",
    description:
      "Track an employee document, its reference and any relevant expiry date.",
  },
  "Staff Transfers": {
    createTitle: "Record staff transfer",
    editTitle: "Update staff transfer",
    createAction: "Record transfer",
    editAction: "Save transfer",
    description:
      "Record an employee’s move between stations or departments and its effective date.",
  },
  "Employee Exit Management": {
    createTitle: "Start employee offboarding",
    editTitle: "Update offboarding",
    createAction: "Start offboarding",
    editAction: "Save offboarding",
    description:
      "Track an employee’s exit date, reason and clearance progress.",
  },
  Vehicles: {
    createTitle: "Add fleet vehicle",
    editTitle: "Update fleet vehicle",
    createAction: "Add vehicle",
    editAction: "Save vehicle",
    description:
      "Register a vehicle and assign it to an active driver in the organization.",
  },
  "Journal Entries": {
    createTitle: "Prepare journal entry",
    editTitle: "Update journal entry",
    createAction: "Save journal draft",
    editAction: "Save journal draft",
    description:
      "Prepare a balanced journal draft with a traceable source reference.",
  },
  "All Customers": {
    createTitle: "Add customer",
    editTitle: "Update customer account",
    createAction: "Add customer",
    editAction: "Save customer",
    description:
      "Create an individual or corporate customer profile with contact and account details.",
  },
  "Individual Customers": {
    createTitle: "Add individual customer",
    editTitle: "Update customer profile",
    createAction: "Add customer",
    editAction: "Save customer",
    description:
      "Record an individual customer's contact details and account status.",
  },
  "Corporate Accounts": {
    createTitle: "Add corporate account",
    editTitle: "Update corporate account",
    createAction: "Add account",
    editAction: "Save account",
    description:
      "Set up a business account with its primary contact and billing address.",
  },
  "Customer Enquiries": {
    createTitle: "Log customer enquiry",
    editTitle: "Update customer enquiry",
    createAction: "Log enquiry",
    editAction: "Save enquiry",
    description:
      "Capture a customer question, contact channel and follow-up status.",
  },
  "Complaints & Support": {
    createTitle: "Open customer case",
    editTitle: "Update customer case",
    createAction: "Open case",
    editAction: "Save case",
    description:
      "Track a customer issue, related shipment and resolution progress.",
  },
  "Customer Contracts": {
    createTitle: "Add customer contract",
    editTitle: "Update customer contract",
    createAction: "Add contract",
    editAction: "Save contract",
    description:
      "Link service terms and contract dates to an existing customer account.",
  },
  "Customer Rate Cards": {
    createTitle: "Add customer rate card",
    editTitle: "Update customer rate card",
    createAction: "Add rate card",
    editAction: "Save rate card",
    description:
      "Set route-specific service pricing for an existing customer account.",
  },
  "Vehicle Assignments": {
    createTitle: "Assign vehicle",
    editTitle: "Update vehicle assignment",
    createAction: "Assign vehicle",
    editAction: "Save assignment",
    description:
      "Choose an active employee in the Driver department and a vehicle.",
  },
  "Fuel Management": {
    createTitle: "Record fuel purchase",
    editTitle: "Update fuel record",
    createAction: "Record fuel",
    editAction: "Save fuel record",
    description:
      "Log fuel volume and cost against a registered vehicle and station.",
  },
  "Vehicle Maintenance": {
    createTitle: "Schedule vehicle maintenance",
    editTitle: "Update maintenance job",
    createAction: "Schedule maintenance",
    editAction: "Save maintenance",
    description:
      "Track maintenance work, service dates and costs for a fleet vehicle.",
  },
  "Vehicle Documents": {
    createTitle: "Add vehicle document",
    editTitle: "Update vehicle document",
    createAction: "Add document",
    editAction: "Save document",
    description:
      "Track vehicle document references and expiry dates without storing document secrets.",
  },
  "Fleet Expenses": {
    createTitle: "Record fleet expense",
    editTitle: "Update fleet expense",
    createAction: "Record expense",
    editAction: "Save expense",
    description:
      "Record vehicle operating costs with a station, date and receipt reference.",
  },
  Quotations: {
    createTitle: "Prepare customer quotation",
    editTitle: "Update quotation",
    createAction: "Prepare quotation",
    editAction: "Save quotation",
    description:
      "Prepare a service quotation for an existing customer account.",
  },
  "Rate Cards & Pricing": {
    createTitle: "Add service rate",
    editTitle: "Update service rate",
    createAction: "Add rate",
    editAction: "Save rate",
    description: "Set a service price between existing pickup stations.",
  },
  Invoices: {
    createTitle: "Record customer invoice",
    editTitle: "Update customer invoice",
    createAction: "Add invoice",
    editAction: "Save invoice",
    description:
      "Record an invoice against a customer account and optional shipment.",
  },
  "Recurring Billing": {
    createTitle: "Set up recurring billing",
    editTitle: "Update billing plan",
    createAction: "Add billing plan",
    editAction: "Save billing plan",
    description: "Schedule recurring charges for an existing customer account.",
  },
  "Credit Management": {
    createTitle: "Set customer credit terms",
    editTitle: "Update credit terms",
    createAction: "Add credit facility",
    editAction: "Save credit facility",
    description: "Track an account credit limit and its review status.",
  },
  Payments: {
    createTitle: "Record customer payment",
    editTitle: "Update payment record",
    createAction: "Record payment",
    editAction: "Save payment",
    description:
      "Record a payment reference and amount; provider settlement must be verified separately.",
  },
  "Credit Notes": {
    createTitle: "Issue credit note",
    editTitle: "Update credit note",
    createAction: "Issue credit note",
    editAction: "Save credit note",
    description:
      "Record a credit adjustment for a customer account and related invoice.",
  },
  "Debit Notes": {
    createTitle: "Issue debit note",
    editTitle: "Update debit note",
    createAction: "Issue debit note",
    editAction: "Save debit note",
    description:
      "Record a debit adjustment for a customer account and related invoice.",
  },
  "Chart of Accounts": {
    createTitle: "Add ledger account",
    editTitle: "Update ledger account",
    createAction: "Add account",
    editAction: "Save account",
    description:
      "Define an account code and classification for the chart of accounts.",
  },
  Cashbook: {
    createTitle: "Record cashbook entry",
    editTitle: "Update cashbook entry",
    createAction: "Record entry",
    editAction: "Save entry",
    description:
      "Record a station receipt or payment for later reconciliation.",
  },
  "Bank Accounts": {
    createTitle: "Add bank account reference",
    editTitle: "Update bank account",
    createAction: "Add account",
    editAction: "Save account",
    description:
      "Store a masked bank account reference and account status; never enter full credentials.",
  },
  "M-Pesa Accounts": {
    createTitle: "Add M-Pesa account reference",
    editTitle: "Update M-Pesa account",
    createAction: "Add account",
    editAction: "Save account",
    description: "Track a Till or Paybill reference and its assigned station.",
  },
  Budgets: {
    createTitle: "Create department budget",
    editTitle: "Update budget",
    createAction: "Create budget",
    editAction: "Save budget",
    description:
      "Set an approved budget amount for an existing department and period.",
  },
  "Cost Centres": {
    createTitle: "Add cost centre",
    editTitle: "Update cost centre",
    createAction: "Add cost centre",
    editAction: "Save cost centre",
    description:
      "Create a cost centre code and link it to a station or department.",
  },
  Suppliers: {
    createTitle: "Add supplier",
    editTitle: "Update supplier",
    createAction: "Add supplier",
    editAction: "Save supplier",
    description: "Maintain supplier contact information and approval status.",
  },
  "Purchase Requisitions": {
    createTitle: "Submit purchase requisition",
    editTitle: "Update purchase requisition",
    createAction: "Submit requisition",
    editAction: "Save requisition",
    description:
      "Request goods or services for a department with an estimated cost and due date.",
  },
  "Purchase Orders": {
    createTitle: "Create purchase order",
    editTitle: "Update purchase order",
    createAction: "Create order",
    editAction: "Save order",
    description: "Record an approved order for an existing supplier.",
  },
  "Goods Received": {
    createTitle: "Record goods received",
    editTitle: "Update receipt",
    createAction: "Record receipt",
    editAction: "Save receipt",
    description:
      "Match received goods to a purchase order and receiving warehouse.",
  },
  "Supplier Invoices": {
    createTitle: "Record supplier invoice",
    editTitle: "Update supplier invoice",
    createAction: "Record invoice",
    editAction: "Save invoice",
    description:
      "Record an invoice from an existing supplier and optional purchase order.",
  },
  "Supplier Payments": {
    createTitle: "Record supplier payment",
    editTitle: "Update supplier payment",
    createAction: "Record payment",
    editAction: "Save payment",
    description:
      "Track a supplier payment reference, amount and approval state.",
  },
  "Purchase Returns": {
    createTitle: "Record purchase return",
    editTitle: "Update purchase return",
    createAction: "Record return",
    editAction: "Save return",
    description:
      "Record goods returned against an existing supplier and purchase order.",
  },
  "Products & Items": {
    createTitle: "Add inventory item",
    editTitle: "Update inventory item",
    createAction: "Add item",
    editAction: "Save item",
    description:
      "Define a product or asset SKU, unit of measure and reorder level.",
  },
  Categories: {
    createTitle: "Add inventory category",
    editTitle: "Update inventory category",
    createAction: "Add category",
    editAction: "Save category",
    description: "Organize inventory and asset items into named categories.",
  },
  Warehouses: {
    createTitle: "Add warehouse",
    editTitle: "Update warehouse",
    createAction: "Add warehouse",
    editAction: "Save warehouse",
    description:
      "Register a warehouse and associate it with an existing station.",
  },
  "Stock Receipts": {
    createTitle: "Record stock receipt",
    editTitle: "Update stock receipt",
    createAction: "Record receipt",
    editAction: "Save receipt",
    description:
      "Record received quantities against an existing product and warehouse.",
  },
  "Stock Issuance": {
    createTitle: "Issue stock",
    editTitle: "Update stock issuance",
    createAction: "Issue stock",
    editAction: "Save issuance",
    description:
      "Record an item and quantity issued from a warehouse to an employee.",
  },
  "Stock Transfers": {
    createTitle: "Transfer stock",
    editTitle: "Update stock transfer",
    createAction: "Transfer stock",
    editAction: "Save transfer",
    description: "Move an existing product between registered warehouses.",
  },
  "Stock Adjustments": {
    createTitle: "Record stock adjustment",
    editTitle: "Update stock adjustment",
    createAction: "Record adjustment",
    editAction: "Save adjustment",
    description:
      "Record an approved quantity correction for a product at a warehouse.",
  },
  "Stock Counts": {
    createTitle: "Schedule stock count",
    editTitle: "Update stock count",
    createAction: "Schedule count",
    editAction: "Save count",
    description: "Schedule a warehouse count and assign a count lead.",
  },
  "Asset Register": {
    createTitle: "Register asset",
    editTitle: "Update asset record",
    createAction: "Register asset",
    editAction: "Save asset",
    description:
      "Register a company asset with its tag, purchase details and current station.",
  },
  "Asset Allocation": {
    createTitle: "Allocate asset",
    editTitle: "Update asset allocation",
    createAction: "Allocate asset",
    editAction: "Save allocation",
    description: "Assign a registered asset to an employee and station.",
  },
  "Asset Maintenance": {
    createTitle: "Record asset maintenance",
    editTitle: "Update asset maintenance",
    createAction: "Record maintenance",
    editAction: "Save maintenance",
    description: "Track maintenance against an existing registered asset.",
  },
  "Asset Disposal": {
    createTitle: "Record asset disposal",
    editTitle: "Update asset disposal",
    createAction: "Record disposal",
    editAction: "Save disposal",
    description:
      "Record an approved disposal for an existing registered asset.",
  },
  "Station Staff": {
    createTitle: "Assign station staff",
    editTitle: "Update station assignment",
    createAction: "Assign staff",
    editAction: "Save assignment",
    description:
      "Assign an existing employee to a station role for the organization.",
  },
  "Station Cashbook": {
    createTitle: "Record station cashbook entry",
    editTitle: "Update cashbook entry",
    createAction: "Record entry",
    editAction: "Save entry",
    description:
      "Record a station receipt or payment with a traceable reference.",
  },
  "Station Expenses": {
    createTitle: "Record station expense",
    editTitle: "Update station expense",
    createAction: "Record expense",
    editAction: "Save expense",
    description:
      "Record a station operating expense for approval and reconciliation.",
  },
  "Tasks & Assignments": {
    createTitle: "Assign workspace task",
    editTitle: "Update task",
    createAction: "Assign task",
    editAction: "Save task",
    description:
      "Assign a work item to an existing employee and track its due date.",
  },
  "Internal Memos": {
    createTitle: "Create internal memo",
    editTitle: "Update memo",
    createAction: "Create memo",
    editAction: "Save memo",
    description:
      "Prepare a department memo with an author, date and publication status.",
  },
  "Approval Requests": {
    createTitle: "Submit approval request",
    editTitle: "Update approval request",
    createAction: "Submit request",
    editAction: "Save request",
    description:
      "Submit a request for review and assign an authorized workspace approver.",
  },
  "Workflow Management": {
    createTitle: "Configure workflow",
    editTitle: "Update workflow",
    createAction: "Configure workflow",
    editAction: "Save workflow",
    description:
      "Document workflow ownership, trigger conditions and operating steps.",
  },
  "Internal Communication": {
    createTitle: "Create internal message",
    editTitle: "Update internal message",
    createAction: "Create message",
    editAction: "Save message",
    description:
      "Prepare a dated internal message for a department or the wider team.",
  },
  "Salary Structures": {
    createTitle: "Add salary structure",
    editTitle: "Update salary structure",
    createAction: "Add structure",
    editAction: "Save structure",
    description:
      "Define a base salary for an existing position and effective date.",
  },
  "Allowances & Benefits": {
    createTitle: "Add allowance or benefit",
    editTitle: "Update allowance or benefit",
    createAction: "Add benefit",
    editAction: "Save benefit",
    description:
      "Record an employee or position allowance and its payment frequency.",
  },
  Deductions: {
    createTitle: "Add payroll deduction",
    editTitle: "Update payroll deduction",
    createAction: "Add deduction",
    editAction: "Save deduction",
    description:
      "Record a recurring or one-time deduction for an existing employee.",
  },
  "Payroll Processing": {
    createTitle: "Prepare payroll run",
    editTitle: "Update payroll run",
    createAction: "Prepare payroll",
    editAction: "Save payroll run",
    description:
      "Prepare a payroll period summary for review before processing.",
  },
  "Statutory Deductions": {
    createTitle: "Configure statutory deduction",
    editTitle: "Update deduction rule",
    createAction: "Add deduction rule",
    editAction: "Save rule",
    description:
      "Record an effective-dated statutory deduction rule for payroll preparation.",
  },
};

const readOnlyModuleTitles = new Set([
  "Drivers",
  "Station Staff",
  "Station Overview",
  "Station Inventory",
  "Station Performance",
  "Customer Statements",
  "Customer Communication History",
  "Fleet Overview",
  "Fleet Performance",
  "Sales Overview",
  "Financial Overview",
  "Revenue Reports",
  "General Ledger",
  "Income",
  "Expenses",
  "Accounts Receivable",
  "Accounts Payable",
  "Bank Reconciliation",
  "M-Pesa Reconciliation",
  "Financial Statements",
  "Procurement Overview",
  "Purchase Approvals",
  "Procurement Reports",
  "Inventory Overview",
  "Station Stock",
  "Reorder Management",
  "HR Dashboard",
  "Payroll Overview",
  "Payroll Approvals",
  "Payslips",
  "Payroll History",
  "Payroll Reports",
  "Document Repository",
  "Activity History",
  "Operational Reports",
  "Shipment Reports",
  "Delivery Reports",
  "Station Reports",
  "Customer Reports",
  "Fleet Reports",
  "Financial Reports",
  "Sales Reports",
  "Inventory Reports",
  "HR Reports",
  "Audit Reports",
  "Custom Report Builder",
  "Integration Overview",
  "SellaExpress Integration",
  "M-Pesa Integration",
  "SMS Gateway",
  "WhatsApp Integration",
  "Email Configuration",
  "API Management",
  "Webhooks",
  "Integration Logs",
  "Failed Transactions",
  "Users",
  "Teams & Departments",
  "Roles & Permissions",
  "Access Control",
  "Approval Policies",
  "Audit Logs",
  "Login History",
  "Security Settings",
  "Notification Settings",
  "System Configuration",
  "Backup & Recovery",
  "System Monitoring",
  "Customer Portal",
  "Rider Mobile Portal",
  "Driver Portal",
  "Public Shipment Tracking",
]);

function getRecordFormCopy(module: ModuleEntry): RecordFormCopy {
  if (readOnlyModuleTitles.has(module.title)) {
    return {
      createTitle: module.title,
      editTitle: module.title,
      createAction: "",
      editAction: "",
      description: descriptionFor(module),
    };
  }
  const configured = recordFormCopyByTitle[module.title];
  if (configured) return configured;

  const nouns: Record<string, string> = {
    "Employee Loans & Advances": "employee loan or advance",
    "Individual Customers": "individual customer",
    "Corporate Accounts": "corporate account",
    "Customer Rate Cards": "customer rate card",
    "Vehicle Assignments": "vehicle assignment",
    "Products & Items": "inventory item",
    "Purchase Requisitions": "purchase requisition",
    "Purchase Returns": "purchase return",
    "Stock Adjustments": "stock adjustment",
    "Stock Transfers": "stock transfer",
    "Stock Receipts": "stock receipt",
    "Stock Counts": "stock count",
    "Asset Register": "asset",
    "Asset Allocation": "asset allocation",
    "Asset Maintenance": "asset maintenance record",
    "Asset Disposal": "asset disposal record",
    "M-Pesa Accounts": "M-Pesa account",
    "Cost Centres": "cost centre",
    "Customer Enquiries": "customer enquiry",
    "Fleet Expenses": "fleet expense",
  };
  const noun = module.title
    .replace(/^(All|Manage)\s+/i, "")
    .replace(/ies$/i, "y")
    .replace(/s$/i, "")
    .toLowerCase();
  const recordNoun = nouns[module.title] ?? noun;
  return {
    createTitle: `Add ${recordNoun}`,
    editTitle: `Update ${recordNoun}`,
    createAction: `Add ${recordNoun}`,
    editAction: `Save ${recordNoun}`,
    description: `Record the details needed for this ${recordNoun} workflow.`,
  };
}

export default function ModuleWorkspace({
  module,
  records,
  inventoryStockLevels,
  cashflowEntries,
  stations,
  shipments,
  manifests,
  onCreate,
  onUpdate,
  onDelete,
  onCreateInvoiceFromQuotation,
  onRecordCashflow,
  onInviteDriver,
  onManifestAction,
  onNotify,
  canWrite,
  canManagePermissions,
  onTrack,
}: Props) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [sortKey, setSortKey] = useState<
    | "name"
    | "owner"
    | "location"
    | "status"
    | "amount"
    | "debit"
    | "credit"
    | "updatedAt"
  >("name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);
  const [detailRecord, setDetailRecord] = useState<ModuleRecord | null>(null);
  const [editingRecord, setEditingRecord] = useState<ModuleRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [isRecordSubmitting, setIsRecordSubmitting] = useState(false);
  const [trackingLookup, setTrackingLookup] = useState("");
  const [financeStationFilter, setFinanceStationFilter] = useState("all");
  const recordSubmissionInFlight = useRef(false);

  const isFinanceModule =
    module.groupKey === "finance-accounting" ||
    module.title === "Financial Reports";
  const moduleRecords = records.filter(
    (record) => record.moduleKey === module.key,
  );
  const scopedModuleRecords =
    isFinanceModule && financeStationFilter !== "all"
      ? moduleRecords.filter((record) =>
          recordMatchesStationScope(record, financeStationFilter),
        )
      : moduleRecords;
  const scopedCashflowEntries =
    isFinanceModule && financeStationFilter !== "all"
      ? cashflowEntries.filter(
          (entry) => entry.station === financeStationFilter,
        )
      : cashflowEntries;
  const scopedShipments =
    isFinanceModule && financeStationFilter !== "all"
      ? shipments.filter(
          (shipment) => shipmentStationName(shipment) === financeStationFilter,
        )
      : shipments;
  const financeStationFilterControl = isFinanceModule ? (
    <FinanceStationFilter
      stations={stations}
      value={financeStationFilter}
      onChange={(station) => {
        setFinanceStationFilter(station);
        setCurrentPage(1);
        setStatusFilter("All statuses");
      }}
    />
  ) : null;
  const recordNamesById = useMemo(
    () => new Map(records.map((record) => [record.id, record.name])),
    [records],
  );
  const fields = useMemo(() => getRecordFields(module), [module]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return scopedModuleRecords
      .filter((record) => {
        const matchesQuery =
          !needle ||
          [
            record.id,
            record.reference,
            record.name,
            record.status,
            record.owner,
            record.location,
            record.notes,
            ...Object.values(record.fields),
          ]
            .join(" ")
            .toLowerCase()
            .includes(needle);
        const matchesStatus =
          statusFilter === "All statuses" || record.status === statusFilter;
        return matchesQuery && matchesStatus;
      })
      .sort((a, b) => {
        const aValue =
          sortKey === "amount"
            ? a.amount
            : sortKey === "debit" || sortKey === "credit"
              ? Number(a.fields[sortKey]) || 0
              : a[sortKey];
        const bValue =
          sortKey === "amount"
            ? b.amount
            : sortKey === "debit" || sortKey === "credit"
              ? Number(b.fields[sortKey]) || 0
              : b[sortKey];
        const comparison =
          typeof aValue === "number" && typeof bValue === "number"
            ? aValue - bValue
            : String(aValue).localeCompare(String(bValue), undefined, {
                numeric: true,
                sensitivity: "base",
              });
        return comparison * (sortDirection === "asc" ? 1 : -1);
      });
  }, [scopedModuleRecords, query, statusFilter, sortKey, sortDirection]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visiblePage = Math.min(currentPage, pageCount);
  const pageRecords = filtered.slice(
    (visiblePage - 1) * pageSize,
    visiblePage * pageSize,
  );
  const statuses = Array.from(
    new Set(scopedModuleRecords.map((record) => record.status)),
  );
  const isJournal = module.title === "Journal Entries";
  const isIntegration = module.groupKey === "integrations";
  const isCustomerPortal = module.title === "Customer Portal";
  const isRiderPortal = module.title === "Rider Mobile Portal";
  const isDriverPortal = module.title === "Driver Portal";
  const isEmployeeModule = module.title === "Employees";
  const isPeopleModule = module.groupKey === "human-resources";
  const isReadOnlyModule = readOnlyModuleTitles.has(module.title);
  const employeeModuleKey = moduleByTitle.get("Employees")?.key;
  const departmentModuleKey = moduleByTitle.get("Departments")?.key;
  const employeeRecords = records.filter(
    (record) => record.moduleKey === employeeModuleKey,
  );
  const positionModuleKey = moduleByTitle.get("Positions & Job Titles")?.key;
  const positionRecords = records.filter(
    (record) => record.moduleKey === positionModuleKey,
  );
  const departmentRecords = records.filter(
    (record) => record.moduleKey === departmentModuleKey,
  );
  const driverEmployees = employeeRecords.filter(
    (record) =>
      record.status.toLowerCase() === "active" &&
      record.fields.department?.trim().toLowerCase() === "driver" &&
      record.fields.email?.trim() &&
      record.fields.phone?.trim(),
  );
  const customFields = isJournal
    ? []
    : fields
        .filter(
          (field) =>
            ![
              "name",
              "reference",
              "owner",
              "location",
              "status",
              "notes",
              "amount",
            ].includes(field.key),
        )
        .slice(0, 2);
  const hasOwnerColumn = fields.some((field) => field.key === "owner");
  const hasLocationColumn = fields.some((field) => field.key === "location");
  const hasAmountColumn = fields.some((field) => field.key === "amount");
  const tableColumnCount =
    1 +
    1 +
    Number(hasOwnerColumn) +
    Number(hasLocationColumn) +
    customFields.length +
    1 +
    (isJournal ? 2 : Number(hasAmountColumn)) +
    1 +
    1;
  const recordTabs = [
    {
      value: "All statuses",
      label: "All records",
      count: scopedModuleRecords.length,
    },
    ...statuses.map((status) => ({
      value: status,
      label: status,
      count: scopedModuleRecords.filter((record) => record.status === status)
        .length,
    })),
  ];

  function sortHeading(label: string, key: typeof sortKey) {
    return (
      <button
        className="sort-heading"
        onClick={() => {
          if (sortKey === key)
            setSortDirection((value) => (value === "asc" ? "desc" : "asc"));
          else {
            setSortKey(key);
            setSortDirection("asc");
          }
          setCurrentPage(1);
        }}
      >
        {label}
        <ArrowUpDown size={12} />
      </button>
    );
  }

  function exportRows() {
    const blob = new Blob([toCsv(filtered)], {
      type: "text/csv;charset=utf-8",
    });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = `${module.key}-records.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    onNotify("CSV export downloaded from workspace records.");
  }

  async function saveRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (recordSubmissionInFlight.current) return;
    recordSubmissionInFlight.current = true;
    setIsRecordSubmitting(true);
    try {
      setFormError("");
      const formData = new FormData(event.currentTarget);
      const values = Object.fromEntries(formData.entries());
      const debit = Number(values.debit || 0);
      const credit = Number(values.credit || 0);
      const isVehicleAssignment = module.title === "Vehicle Assignments";
      const assignmentDriver = isVehicleAssignment
        ? driverEmployees.find(
            (employee) =>
              employee.id === String(values.employeeId ?? "").trim(),
          )
        : undefined;
      const assignmentVehicle = isVehicleAssignment
        ? records.find(
            (item) =>
              item.id === String(values.vehicleId ?? "").trim() &&
              moduleByKey.get(item.moduleKey)?.title === "Vehicles",
          )
        : undefined;
      if (isJournal && (debit <= 0 || credit <= 0 || debit !== credit)) {
        setFormError(
          "Journal entries must have equal, positive debit and credit totals.",
        );
        return;
      }
      if (isVehicleAssignment && (!assignmentDriver || !assignmentVehicle)) {
        setFormError(
          "Select an active driver from the Driver department and a vehicle.",
        );
        return;
      }

      const recordValues: Record<string, string> = isVehicleAssignment || module.title === "Employees"
        ? { ...(editingRecord?.fields ?? {}) }
        : {};
      for (const field of fields) {
        recordValues[field.key] = String(values[field.key] ?? "").trim();
      }
      if (module.title === "Employees") {
        if (typeof values.accessPermissions === "string") {
          recordValues.accessPermissions = values.accessPermissions;
        }
        if (String(values.accessRole ?? recordValues.accessRole ?? "") === "admin") {
          delete recordValues.accessPermissions;
        }
        const country = getCountries().find(
          (code) => code === String(values.phoneCountry ?? "KE"),
        );
        const phone = String(values.phone ?? "").trim();
        if (phone) {
          const parsedPhone = country
            ? parsePhoneNumberFromString(phone, country)
            : undefined;
          if (!parsedPhone?.isValid()) {
            setFormError("Enter a valid phone number for the selected country.");
            return;
          }
          recordValues.phone = parsedPhone.number;
        } else if (String(values.platformAccess ?? "") === "true") {
          setFormError("Enter a valid phone number for the selected country.");
          return;
        } else {
          delete recordValues.phone;
        }
      }
      if (isJournal) {
        recordValues.debit = String(debit);
        recordValues.credit = String(credit);
      }
      const saved: ModuleRecord = {
        id: editingRecord?.id ?? `${module.key}-${Date.now()}`,
        moduleKey: module.key,
        name: isVehicleAssignment
          ? `${assignmentDriver?.name} · ${assignmentVehicle?.name}`
          : String(values.name ?? "").trim(),
        reference: isVehicleAssignment
          ? (assignmentVehicle?.reference ?? editingRecord?.reference ?? "")
          : String(values.reference ?? "").trim(),
        status: isVehicleAssignment
          ? "Active"
          : String(values.status ?? "Draft"),
        owner:
          (isVehicleAssignment ? assignmentDriver?.name : undefined) ??
          employeeRecords.find(
            (employee) => employee.id === String(values.owner ?? "").trim(),
          )?.name ??
          String(values.owner ?? "").trim(),
        location: isVehicleAssignment
          ? (assignmentVehicle?.location ?? editingRecord?.location ?? "")
          : String(values.location ?? "").trim(),
        amount: Number(values.amount ?? debit ?? 0) || (isJournal ? debit : 0),
        notes: isVehicleAssignment
          ? (editingRecord?.notes ?? "")
          : String(values.notes ?? "").trim(),
        updatedAt: formatKenyanDateTime(),
        fields: recordValues,
      };
      if (editingRecord) await onUpdate(saved);
      else await onCreate(saved);
      setFormOpen(false);
      setEditingRecord(null);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Could not save this record.",
      );
    } finally {
      recordSubmissionInFlight.current = false;
      setIsRecordSubmitting(false);
    }
  }

  async function requestDelete(record: ModuleRecord) {
    if (
      !window.confirm(
        `Permanently remove "${record.name}" from this workspace?`,
      )
    )
      return;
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
  if (module.title === "Financial Reports") {
    return (
      <FinancialReportSummary
        module={module}
        entries={scopedCashflowEntries}
        stations={stations}
        stationFilter={financeStationFilter}
        onStationChange={setFinanceStationFilter}
        onNotify={onNotify}
      />
    );
  }
  if (module.title === "Revenue Reports") {
    return (
      <RevenueReportSummary
        module={module}
        stations={stations}
        shipments={scopedShipments}
        records={records}
        stationFilter={financeStationFilter}
        onStationChange={setFinanceStationFilter}
      />
    );
  }
  if (module.title === "Financial Overview") {
    return (
      <FinancialOverviewSummary
        module={module}
        stations={stations}
        shipments={scopedShipments}
        records={records}
        entries={scopedCashflowEntries}
        stationFilter={financeStationFilter}
        onStationChange={setFinanceStationFilter}
      />
    );
  }

  if (isRiderPortal) {
    return <RiderPortal />;
  }

  if (isDriverPortal) {
    return (
      <DriverPortal
        shipments={shipments}
        manifests={manifests}
        onManifestAction={onManifestAction}
      />
    );
  }

  const titleDescription = descriptionFor(module);
  const moduleFormCopy = getRecordFormCopy(module);
  const emptyStateMessage = isEmployeeModule
    ? "No employee profiles have been added yet."
    : `No ${moduleFormCopy.createTitle.replace(/^(Add|Create|Record|Log|Submit|Prepare|Schedule|Assign|Issue)\s+/i, "").toLowerCase()} records have been recorded yet.`;

  if (isReadOnlyModule) {
    return (
      <ReadOnlyModuleWorkspace
        module={module}
        records={records}
        inventoryStockLevels={inventoryStockLevels}
        cashflowEntries={scopedCashflowEntries}
        employees={employeeRecords}
        departments={departmentRecords}
        shipments={scopedShipments}
        stations={stations}
        financeStationFilter={financeStationFilter}
        onFinanceStationChange={setFinanceStationFilter}
        canWrite={canWrite}
        onRecordCashflow={onRecordCashflow}
        onNotify={onNotify}
      />
    );
  }

  return (
    <>
      <div className="welcome-row page-title-row module-title-row flex min-w-0 items-start justify-between gap-5">
        <div>
          <p className="eyebrow">
            {module.groupTitle} / {module.title}
          </p>
          <h1>{module.title}</h1>
          <p className="page-intro">{titleDescription}</p>
        </div>
        <div className="welcome-actions">
          {canWrite && (
            <button
              className="button button-primary"
              onClick={() => {
                setEditingRecord(null);
                setFormError("");
                setFormOpen(true);
              }}
            >
              <Plus size={16} /> {moduleFormCopy.createAction}
            </button>
          )}
        </div>
      </div>

      {isIntegration && <IntegrationReadiness canManage={canWrite} />}
      {isJournal && <JournalGuidance />}

      <section
        className={`panel full-table-panel module-record-panel${isPeopleModule ? " people-record-panel" : ""}`}
        id="records"
      >
        {!isPeopleModule && (
          <div className="panel-heading module-record-heading">
            <div>
              <h2>{module.title}</h2>
              <p>{titleDescription}</p>
            </div>
          </div>
        )}
        <DataTable
          activeTab={statusFilter}
          ariaLabel={`${module.title} records`}
          onTabChange={(value) => {
            setStatusFilter(value);
            setCurrentPage(1);
          }}
          tabs={recordTabs}
          toolbar={
            <div className="table-toolbar">
              <div className="search-field module-search">
                <Search size={16} />
                <input
                  aria-label={`Search ${module.title}`}
                  placeholder={`Search ${module.title.toLowerCase()}...`}
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setCurrentPage(1);
                  }}
                />
              </div>
              <div className="toolbar-actions">
                {financeStationFilterControl}
                <SearchableSelect
                  className="page-size-select"
                  hideLabel
                  label="Rows per page"
                  name="module-page-size"
                  onChange={(value) => {
                    setPageSize(Number(value));
                    setCurrentPage(1);
                  }}
                  options={[8, 15, 25].map((size) => ({
                    value: String(size),
                    label: String(size),
                  }))}
                  value={String(pageSize)}
                />
                <ExportMenu
                  filename={module.key}
                  onExportCSV={exportRows}
                  small
                />
              </div>
            </div>
          }
          tableClassName={`shipment-table module-record-table${isPeopleModule ? " people-record-table" : ""}`}
        >
          <thead>
            <tr>
              <th>#</th>
              <th>{sortHeading("Record / reference", "name")}</th>
              {hasOwnerColumn && <th>{sortHeading("Responsible", "owner")}</th>}
              {hasLocationColumn && (
                <th>{sortHeading("Station / location", "location")}</th>
              )}
              {customFields.map((field) => (
                <th key={field.key}>{field.label}</th>
              ))}
              {isJournal && (
                <>
                  <th>{sortHeading("Debit", "debit")}</th>
                  <th>{sortHeading("Credit", "credit")}</th>
                </>
              )}
              <th>{sortHeading("Status", "status")}</th>
              {hasAmountColumn && <th>{sortHeading("Amount", "amount")}</th>}
              <th>{sortHeading("Updated", "updatedAt")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {pageRecords.map((record, index) => (
              <tr key={record.id}>
                <td>{(visiblePage - 1) * pageSize + index + 1}</td>
                <td>
                  <button
                    className="waybill-link module-record-link"
                    onClick={() => setDetailRecord(record)}
                  >
                    {record.name}
                  </button>
                  <span className="cell-caption">{record.reference}</span>
                </td>
                {hasOwnerColumn && (
                  <td className="strong-cell">{record.owner || "—"}</td>
                )}
                {hasLocationColumn && (
                  <td>
                    {(recordNamesById.get(record.location) ??
                      record.location) ||
                      "—"}
                  </td>
                )}
                {customFields.map((field) => {
                  const value = record.fields[field.key];
                  const displayValue =
                    module.title === "Invoices" &&
                    field.key === "customerId" &&
                    !value
                      ? record.fields.customer
                        ? `${record.fields.customer} · unlinked contact`
                        : value
                      : field.key.endsWith("Id")
                        ? (records.find(
                            (relatedRecord) => relatedRecord.id === value,
                          )?.name ?? value)
                        : module.title === "Vehicles" &&
                            field.key === "assignedDriver"
                          ? record.fields["Default driver"]
                          : value;
                  return <td key={field.key}>{displayValue || "—"}</td>;
                })}
                {isJournal && (
                  <>
                    <td>
                      {record.fields.debit
                        ? formatKenyanCurrency(Number(record.fields.debit))
                        : "—"}
                    </td>
                    <td>
                      {record.fields.credit
                        ? formatKenyanCurrency(Number(record.fields.credit))
                        : "—"}
                    </td>
                  </>
                )}
                <td>
                  <StatusTag status={record.status} />
                </td>
                {hasAmountColumn && (
                  <td className="strong-cell">
                    {record.amount ? formatKenyanCurrency(record.amount) : "—"}
                  </td>
                )}
                <td className="muted-cell">{record.updatedAt}</td>
                <td>
                  <button
                    className="icon-button table-more"
                    aria-label={`View ${record.name}`}
                    onClick={() => setDetailRecord(record)}
                  >
                    <Eye size={16} />
                  </button>
                </td>
              </tr>
            ))}
            {pageRecords.length === 0 && (
              <tr>
                <td className="empty-row" colSpan={tableColumnCount}>
                  <TableEmptyState
                    icon={Package}
                    title={
                      moduleRecords.length
                        ? "No records match these filters"
                        : "No records yet"
                    }
                    description={
                      moduleRecords.length
                        ? "Try changing the search or filters."
                        : emptyStateMessage
                    }
                    action={
                      canWrite && moduleRecords.length === 0 ? (
                        <button
                          className="text-button"
                          onClick={() => {
                            setEditingRecord(null);
                            setFormError("");
                            setFormOpen(true);
                          }}
                        >
                          {moduleFormCopy.createAction} <ArrowRight size={13} />
                        </button>
                      ) : undefined
                    }
                  />
                </td>
              </tr>
            )}
          </tbody>
        </DataTable>
        <div className="table-pagination">
          <span>
            Showing{" "}
            <strong>
              {filtered.length ? (visiblePage - 1) * pageSize + 1 : 0}–
              {Math.min(visiblePage * pageSize, filtered.length)}
            </strong>{" "}
            of <strong>{filtered.length}</strong> records
          </span>
          <div>
            <button
              className="pagination-button"
              disabled={visiblePage === 1}
              onClick={() => setCurrentPage(visiblePage - 1)}
            >
              <ChevronLeft size={14} /> Previous
            </button>
            <span className="page-count">
              {visiblePage} / {pageCount}
            </span>
            <button
              className="pagination-button"
              disabled={visiblePage === pageCount}
              onClick={() => setCurrentPage(visiblePage + 1)}
            >
              Next <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </section>

      {detailRecord && (
        <RecordDetail
          record={detailRecord}
          module={module}
          employees={employeeRecords}
          relatedRecords={records}
          canWrite={canWrite}
          onCreateInvoiceFromQuotation={onCreateInvoiceFromQuotation}
          onInviteDriver={onInviteDriver}
          onClose={() => setDetailRecord(null)}
          onEdit={() => {
            setEditingRecord(detailRecord);
            setFormError("");
            setFormOpen(true);
            setDetailRecord(null);
          }}
          onDelete={() => {
            void requestDelete(detailRecord);
          }}
          onUpdate={async (status) => {
            const updatedAt = formatKenyanDateTime();
            const updated = { ...detailRecord, status, updatedAt };
            await onUpdate(updated);
            setDetailRecord(updated);
          }}
        />
      )}
      {formOpen && (
        <RecordForm
          module={module}
          fields={fields}
          record={editingRecord}
          employees={employeeRecords}
          driverEmployees={driverEmployees}
          departments={departmentRecords}
          positions={positionRecords}
          relatedRecords={records}
          shipments={shipments}
          stations={stations}
          defaultStationName={
            isFinanceModule && financeStationFilter !== "all"
              ? financeStationFilter
              : undefined
          }
          canManagePermissions={canManagePermissions}
          isSubmitting={isRecordSubmitting}
          error={formError}
          onClose={() => {
            setFormOpen(false);
            setEditingRecord(null);
          }}
          onSubmit={saveRecord}
        />
      )}
    </>
  );
}

function ReadOnlyModuleWorkspace({
  module,
  records,
  inventoryStockLevels,
  cashflowEntries,
  employees,
  departments,
  shipments,
  stations,
  financeStationFilter,
  onFinanceStationChange,
  canWrite,
  onRecordCashflow,
  onNotify,
}: {
  module: ModuleEntry;
  records: ModuleRecord[];
  inventoryStockLevels: InventoryStockLevel[];
  cashflowEntries: CashflowEntry[];
  employees: ModuleRecord[];
  departments: ModuleRecord[];
  shipments: Shipment[];
  stations: KenyaStation[];
  financeStationFilter: string;
  onFinanceStationChange: (station: string) => void;
  canWrite: boolean;
  onRecordCashflow: (type: CashflowEntry["type"]) => void;
  onNotify: (message: string) => void;
}) {
  if (
    [
      "Inventory Overview",
      "Station Inventory",
      "Station Stock",
      "Reorder Management",
    ].includes(module.title)
  ) {
    return (
      <InventorySummary module={module} stockLevels={inventoryStockLevels} />
    );
  }
  if (
    module.title === "Station Performance" ||
    module.title === "Station Reports"
  ) {
    return (
      <StationPerformanceSummary
        module={module}
        stations={stations}
        shipments={shipments}
        employees={employees}
        onNotify={onNotify}
      />
    );
  }
  if (
    ["Operational Reports", "Shipment Reports", "Delivery Reports"].includes(
      module.title,
    )
  ) {
    return (
      <ShipmentReportSummary
        module={module}
        shipments={shipments}
        stations={stations}
        onNotify={onNotify}
      />
    );
  }

  const isHrDashboard = module.title === "HR Dashboard";
  const isDriverDirectory = module.title === "Drivers";
  const isStationStaffDirectory = module.title === "Station Staff";
  const reportSourceGroups: Record<string, string> = {
    "Station Inventory": "inventory-assets",
    "Station Stock": "inventory-assets",
    "Reorder Management": "inventory-assets",
    "Operational Reports": "courier-operations",
    "Shipment Reports": "courier-operations",
    "Delivery Reports": "courier-operations",
    "Station Reports": "station-management",
    "Customer Reports": "customers-crm",
    "Fleet Reports": "fleet-transport",
    "Financial Reports": "finance-accounting",
    "Sales Reports": "sales-billing",
    "Inventory Reports": "inventory-assets",
    "HR Reports": "human-resources",
  };
  const sourceGroupKey = reportSourceGroups[module.title] ?? module.groupKey;
  const groupRecords = records.filter((record) => {
    const recordModule = moduleByKey.get(record.moduleKey);
    return (
      recordModule?.groupKey === sourceGroupKey &&
      !readOnlyModuleTitles.has(recordModule.title) &&
      (module.groupKey !== "finance-accounting" ||
        financeStationFilter === "all" ||
        recordMatchesStationScope(record, financeStationFilter))
    );
  });
  const activeRecords = groupRecords.filter((record) =>
    [
      "active",
      "approved",
      "completed",
      "paid",
      "posted",
      "in progress",
    ].includes(record.status.toLowerCase()),
  );
  const attentionRecords = groupRecords.filter((record) =>
    [
      "pending",
      "draft",
      "overdue",
      "failed",
      "on hold",
      "follow-up required",
      "awaiting customer",
    ].some((status) => record.status.toLowerCase().includes(status)),
  );
  const driverEmployees = employees.filter(
    (employee) => employee.fields.department?.trim().toLowerCase() === "driver",
  );
  const hrLeaves = records.filter(
    (record) => record.moduleKey === moduleByTitle.get("Leave Management")?.key,
  );
  const hrOpenLeave = hrLeaves.filter((record) =>
    ["pending approval", "in progress"].includes(record.status.toLowerCase()),
  );
  const recentRecords = groupRecords.slice(0, 8);
  const isSummaryPage =
    module.title.includes("Overview") ||
    module.title.includes("Dashboard") ||
    module.title.endsWith("Performance") ||
    ["Station Inventory", "Station Stock", "Reorder Management"].includes(
      module.title,
    ) ||
    module.groupKey === "reports-analytics" ||
    module.title.includes("Reports") ||
    module.title.endsWith("History") ||
    module.title.includes("Statements") ||
    module.title === "General Ledger";

  if (module.title === "Income" || module.title === "Expenses") {
    return (
      <CashflowSummary
        module={module}
        entries={cashflowEntries}
        stations={stations}
        stationFilter={financeStationFilter}
        onStationChange={onFinanceStationChange}
        canWrite={canWrite}
        onRecordCashflow={onRecordCashflow}
      />
    );
  }

  if (module.title === "Accounts Receivable") {
    return (
      <AccountsReceivableSummary
        records={records}
        shipments={shipments}
        stations={stations}
        stationFilter={financeStationFilter}
        onStationChange={onFinanceStationChange}
      />
    );
  }

  if (module.title === "Accounts Payable") {
    return (
      <AccountsPayableSummary
        records={records}
        stations={stations}
        stationFilter={financeStationFilter}
        onStationChange={onFinanceStationChange}
      />
    );
  }

  if (module.title === "General Ledger") {
    return (
      <GeneralLedgerSummary
        records={records}
        entries={cashflowEntries}
        stations={stations}
        stationFilter={financeStationFilter}
        onStationChange={onFinanceStationChange}
      />
    );
  }

  if (module.title === "Financial Statements") {
    return (
      <FinancialStatementsSummary
        entries={cashflowEntries}
        stations={stations}
        stationFilter={financeStationFilter}
        onStationChange={onFinanceStationChange}
      />
    );
  }

  if (
    module.title === "Bank Reconciliation" ||
    module.title === "M-Pesa Reconciliation"
  ) {
    return (
      <ReconciliationReadiness
        module={module}
        records={records}
        stations={stations}
        stationFilter={financeStationFilter}
        onStationChange={onFinanceStationChange}
      />
    );
  }

  if (module.title === "Customer Statements") {
    return <CustomerStatementsWorkspace module={module} records={records} />;
  }

  return (
    <>
      <div
        className={`welcome-row page-title-row module-title-row${module.groupKey === "finance-accounting" ? " finance-report-title-row" : ""}`}
      >
        <div>
          <p className="eyebrow">
            {module.groupTitle} / {module.title}
          </p>
          <h1>{module.title}</h1>
          <p className="page-intro">{descriptionFor(module)}</p>
        </div>
        <div className="welcome-actions">
          {module.groupKey === "finance-accounting" && (
            <FinanceStationFilter
              stations={stations}
              value={financeStationFilter}
              onChange={onFinanceStationChange}
            />
          )}
          {isSummaryPage && (
            <ExportMenu filename={module.key} />
          )}
        </div>
      </div>

      {module.groupKey === "integrations" && (
        <IntegrationReadiness canManage={canWrite} />
      )}

      {isDriverDirectory || isStationStaffDirectory ? (
        <section className="panel full-table-panel">
          <div className="panel-heading">
            <div>
              <h2>
                {isDriverDirectory ? "Driver roster" : "Station staff roster"}
              </h2>
              <p>
                {isDriverDirectory
                  ? "Driver accounts are employee profiles. Add or update them in People → Employees, then assign them to a vehicle."
                  : "Station assignments come from employee profiles. Update an employee's work station in People → Employees."}
              </p>
            </div>
          </div>
          <DataTable
            ariaLabel={
              isDriverDirectory ? "Driver roster" : "Station staff roster"
            }
            tableClassName="shipment-table module-record-table"
          >
            <thead>
              <tr>
                <th>#</th>
                <th>Employee</th>
                <th>Employee number</th>
                <th>Job title</th>
                <th>Department</th>
                <th>Work station</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(isDriverDirectory
                ? driverEmployees
                : employees.filter((employee) =>
                    Boolean(employee.fields.location || employee.location),
                  )
              ).map((employee, index) => (
                <tr key={employee.id}>
                  <td>{index + 1}</td>
                  <td>
                    <strong>{employee.name}</strong>
                  </td>
                  <td>{employee.reference || "—"}</td>
                  <td>{employee.fields.jobTitle || "—"}</td>
                  <td>{employee.fields.department || "—"}</td>
                  <td>
                    {["hq", "headquarters", "headquarters / hq"].includes(
                      (employee.fields.location || employee.location || "").trim().toLowerCase(),
                    )
                      ? "Headquarters / HQ"
                      : employee.fields.location || employee.location || "—"}
                  </td>
                  <td>
                    <StatusTag status={employee.status} />
                  </td>
                </tr>
              ))}
              {(isDriverDirectory
                ? driverEmployees
                : employees.filter((employee) =>
                    Boolean(employee.fields.location || employee.location),
                  )
              ).length === 0 && (
                <tr>
                  <td className="empty-row" colSpan={7}>
                    <TableEmptyState
                      icon={Users}
                      title={
                        isDriverDirectory
                          ? "No drivers listed yet"
                          : "No station staff listed yet"
                      }
                      description={
                        isDriverDirectory
                          ? "Add an employee with a driver job title to make them available here."
                          : "Assign employees to a work station to see them in this directory."
                      }
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </DataTable>
        </section>
      ) : isSummaryPage ? (
        <>
          <section className="metrics-grid">
            {isHrDashboard ? (
              <>
                <StatCard
                  icon={Users}
                  tone="blue"
                  tag="People"
                  label="Employees"
                  value={employees.length}
                  unit="profiles"
                  caption="All employee profiles"
                  href="#workspace-snapshot"
                />
                <StatCard
                  icon={Building2}
                  tone="purple"
                  tag="Organization"
                  label="Departments"
                  value={departments.length}
                  unit="teams"
                  caption="Configured departments"
                  href="#workspace-snapshot"
                />
                <StatCard
                  icon={Clock3}
                  tone="orange"
                  tag="Needs review"
                  label="Open leave requests"
                  value={hrOpenLeave.length}
                  unit="requests"
                  caption="Pending or in progress"
                  href="#workspace-snapshot"
                />
                <StatCard
                  icon={ShieldCheck}
                  tone="green"
                  tag="Workforce"
                  label="Active employees"
                  value={
                    employees.filter(
                      (employee) => employee.status.toLowerCase() === "active",
                    ).length
                  }
                  unit="staff"
                  caption="Currently marked active"
                  href="#workspace-snapshot"
                />
              </>
            ) : (
              <>
                <StatCard
                  icon={Package}
                  tone="blue"
                  tag="Workspace data"
                  label="Related records"
                  value={groupRecords.length}
                  unit="records"
                  caption={`Current ${module.groupTitle.toLowerCase()} entries`}
                  href="#workspace-snapshot"
                />
                <StatCard
                  icon={ShieldCheck}
                  tone="green"
                  tag="Current"
                  label="Active / completed"
                  value={activeRecords.length}
                  unit="records"
                  caption="Records in good standing"
                  href="#workspace-snapshot"
                />
                <StatCard
                  icon={Clock3}
                  tone="orange"
                  tag="Review"
                  label="Needs attention"
                  value={attentionRecords.length}
                  unit="records"
                  caption="Pending, overdue or on hold"
                  href="#workspace-snapshot"
                />
                <StatCard
                  icon={MapPin}
                  tone="purple"
                  tag="Network"
                  label="Shipments"
                  value={shipments.length}
                  unit="parcels"
                  caption={`${stations.length} configured stations`}
                  href="#workspace-snapshot"
                />
              </>
            )}
          </section>
          <section className="panel full-table-panel" id="workspace-snapshot">
            <div className="panel-heading">
              <div>
                <h2>
                  {isHrDashboard
                    ? "Recent people activity"
                    : `${module.groupTitle} records`}
                </h2>
                <p>
                  {isHrDashboard
                    ? "Employee and HR workflow records from the organization."
                    : "A current snapshot of saved records in this workspace area."}
                </p>
              </div>
            </div>
            <DataTable
              ariaLabel={`${module.title} workspace snapshot`}
              tableClassName="shipment-table module-record-table"
            >
              <thead>
                <tr>
                  <th>#</th>
                  <th>Record</th>
                  <th>Module</th>
                  <th>Status</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {recentRecords.map((record, index) => (
                  <tr key={record.id}>
                    <td>{index + 1}</td>
                    <td>
                      <strong>{record.name}</strong>
                      <span className="cell-caption">{record.reference}</span>
                    </td>
                    <td>
                      {moduleByKey.get(record.moduleKey)?.title ?? "Workspace"}
                    </td>
                    <td>
                      <StatusTag status={record.status} />
                    </td>
                    <td className="muted-cell">{record.updatedAt}</td>
                  </tr>
                ))}
                {recentRecords.length === 0 && (
                  <tr>
                    <td className="empty-row" colSpan={5}>
                      <TableEmptyState
                        icon={Clock3}
                        title="No recent activity"
                        description={
                          isHrDashboard
                            ? "Employee and HR activity will appear here when profiles or HR records are added."
                            : `No ${module.groupTitle.toLowerCase()} records are available to summarize yet.`
                        }
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </DataTable>
          </section>
        </>
      ) : (
        <section className="panel module-readonly-guidance">
          <span className="settings-info-icon">
            <ShieldCheck size={18} />
          </span>
          <div>
            <h2>Managed through workspace activity</h2>
            <p>{readOnlyModuleHelp(module)}</p>
          </div>
        </section>
      )}
    </>
  );
}

function InventorySummary({
  module,
  stockLevels,
}: {
  module: ModuleEntry;
  stockLevels: InventoryStockLevel[];
}) {
  const [query, setQuery] = useState("");
  const [warehouseFilter, setWarehouseFilter] = useState("All warehouses");
  const isReorderView = module.title === "Reorder Management";
  const warehouses = Array.from(
    new Set(stockLevels.map((level) => level.warehouseName)),
  ).sort((left, right) => left.localeCompare(right));
  const lowStockLevels = stockLevels.filter(
    (level) => level.reorderLevel > 0 && level.quantity <= level.reorderLevel,
  );
  const stockedProducts = new Set(
    stockLevels
      .filter((level) => level.quantity > 0)
      .map((level) => level.productId),
  );
  const filteredLevels = stockLevels.filter((level) => {
    const matchesWarehouse =
      warehouseFilter === "All warehouses" ||
      level.warehouseName === warehouseFilter;
    const matchesQuery = [
      level.productName,
      level.productReference,
      level.warehouseName,
      level.stationName,
    ]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase());
    return (
      matchesWarehouse &&
      matchesQuery &&
      (!isReorderView ||
        (level.reorderLevel > 0 && level.quantity <= level.reorderLevel))
    );
  });

  function exportRows() {
    const rows = [
      [
        "Product",
        "SKU",
        "Warehouse",
        "Station",
        "On hand",
        "Unit",
        "Reorder level",
        "Stock status",
      ],
      ...filteredLevels.map((level) => [
        level.productName,
        level.productReference,
        level.warehouseName,
        level.stationName,
        String(level.quantity),
        level.unit,
        String(level.reorderLevel),
        level.reorderLevel > 0 && level.quantity <= level.reorderLevel
          ? "Reorder required"
          : level.reorderLevel > 0
            ? "In stock"
            : "No threshold",
      ]),
    ];
    const csv = rows
      .map((row) =>
        row.map((value) => `"${value.replaceAll('"', '""')}"`).join(","),
      )
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${module.key}-stock.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <>
      <div className="welcome-row page-title-row module-title-row">
        <div>
          <p className="eyebrow">
            {module.groupTitle} / {module.title}
          </p>
          <h1>{module.title}</h1>
          <p className="page-intro">{descriptionFor(module)}</p>
        </div>
        <div className="welcome-actions">
          <ExportMenu filename={module.key} onExportCSV={exportRows} />
        </div>
      </div>

      <section className="metrics-grid">
        <StatCard
          icon={Package}
          tone="blue"
          tag="Inventory"
          label="Product locations"
          value={stockLevels.length}
          unit="balances"
          caption="Active product and warehouse pairs"
          href="#inventory-stock-levels"
        />
        <StatCard
          icon={ShieldCheck}
          tone="green"
          tag="On hand"
          label="Products with stock"
          value={stockedProducts.size}
          unit="products"
          caption="Products with a positive balance"
          href="#inventory-stock-levels"
        />
        <StatCard
          icon={Clock3}
          tone="orange"
          tag="Reorder"
          label="At or below threshold"
          value={lowStockLevels.length}
          unit="balances"
          caption="Configured reorder levels reached"
          href="#inventory-stock-levels"
        />
        <StatCard
          icon={MapPin}
          tone="purple"
          tag="Network"
          label="Warehouses"
          value={warehouses.length}
          unit="locations"
          caption="Active warehouse locations"
          href="#inventory-stock-levels"
        />
      </section>

      <section className="panel full-table-panel" id="inventory-stock-levels">
        <div className="panel-heading">
          <div>
            <h2>
              {isReorderView
                ? "Items requiring reorder"
                : "Stock by product and warehouse"}
            </h2>
            <p>
              {isReorderView
                ? "Products at or below their configured reorder quantity."
                : "Balances are updated from received stock movements and reconciled counts."}
            </p>
          </div>
        </div>
        <DataTable
          ariaLabel={`${module.title} balances`}
          toolbar={
            <div className="table-toolbar">
              <div className="search-field module-search">
                <Search size={16} />
                <input
                  aria-label={`Search ${module.title}`}
                  placeholder="Search products or warehouses..."
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <div className="toolbar-actions">
                <select
                  aria-label="Filter by warehouse"
                  className="page-size-select"
                  value={warehouseFilter}
                  onChange={(event) => setWarehouseFilter(event.target.value)}
                >
                  <option>All warehouses</option>
                  {warehouses.map((warehouse) => (
                    <option key={warehouse}>{warehouse}</option>
                  ))}
                </select>
              </div>
            </div>
          }
          tableClassName="shipment-table module-record-table"
        >
          <thead>
            <tr>
              <th>#</th>
              <th>Product / SKU</th>
              <th>Warehouse</th>
              <th>Station</th>
              <th>On hand</th>
              <th>Reorder level</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {filteredLevels.map((level, index) => {
              const isLow =
                level.reorderLevel > 0 && level.quantity <= level.reorderLevel;
              const status =
                level.reorderLevel <= 0
                  ? "No threshold"
                  : isLow
                    ? "Reorder required"
                    : "In stock";
              return (
                <tr key={`${level.productId}:${level.warehouseId}`}>
                  <td>{index + 1}</td>
                  <td>
                    <strong>{level.productName}</strong>
                    <span className="cell-caption">
                      {level.productReference}
                    </span>
                  </td>
                  <td>{level.warehouseName}</td>
                  <td>{level.stationName || "—"}</td>
                  <td>
                    {level.quantity.toLocaleString("en-KE", {
                      maximumFractionDigits: 3,
                    })}{" "}
                    {level.unit}
                  </td>
                  <td>
                    {level.reorderLevel.toLocaleString("en-KE", {
                      maximumFractionDigits: 3,
                    })}
                  </td>
                  <td>
                    <StatusTag status={status} />
                  </td>
                </tr>
              );
            })}
            {filteredLevels.length === 0 && (
              <tr>
                <td className="empty-row" colSpan={7}>
                  <TableEmptyState
                    icon={Package}
                    title={
                      isReorderView && lowStockLevels.length === 0
                        ? "No items need reordering"
                        : stockLevels.length
                          ? "No balances match these filters"
                          : "No inventory balances yet"
                    }
                    description={
                      isReorderView && lowStockLevels.length === 0
                        ? "All products are above their configured reorder levels."
                        : "Add an active product and warehouse, then receive stock to populate this view."
                    }
                  />
                </td>
              </tr>
            )}
          </tbody>
        </DataTable>
      </section>
    </>
  );
}

function FinanceStationFilter({
  stations,
  value,
  onChange,
}: {
  stations: KenyaStation[];
  value: string;
  onChange: (station: string) => void;
}) {
  return (
    <label className="finance-station-scope">
      <SearchableSelect
        className="filter-select"
        hideLabel
        label="Filter finance by station"
        name="finance-station-scope"
        onChange={onChange}
        options={[
          { value: "all", label: "All stations" },
          ...stations.map((station) => ({
            value: station.name,
            label: station.name,
          })),
        ]}
        value={value}
      />
    </label>
  );
}

function RevenueReportSummary({
  module,
  stations,
  shipments,
  records,
  stationFilter,
  onStationChange,
}: {
  module: ModuleEntry;
  stations: KenyaStation[];
  shipments: Shipment[];
  records: ModuleRecord[];
  stationFilter: string;
  onStationChange: (station: string) => void;
}) {
  const [query, setQuery] = useState("");
  const revenueRows = paidShipmentRevenue(shipments, records);
  const deliveredAndPaid = revenueRows.filter(
    (row) => row.shipment.status === "Delivered",
  );
  const paidWaybills = new Set(revenueRows.map((row) => row.shipment.id));
  const deliveredAwaitingPayment = shipments.filter(
    (shipment) =>
      shipment.status === "Delivered" && !paidWaybills.has(shipment.id),
  ).length;
  const matchingRows = revenueRows.filter(({ shipment, station }) =>
    [
      shipment.id,
      shipment.sender,
      shipment.recipient,
      station,
      shipment.service,
      shipment.status,
      shipment.paymentMethod ?? "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const totalRevenue = revenueRows.reduce(
    (total, row) => total + row.amount,
    0,
  );

  function exportRows() {
    const rows = [
      [
        "Waybill",
        "Sender",
        "Recipient",
        "Station",
        "Shipment status",
        "Payment source",
        "Payment method",
        "Revenue (KES)",
      ],
      ...matchingRows.map(({ shipment, station, paymentSource, amount }) => [
        shipment.id,
        shipment.sender,
        shipment.recipient,
        station,
        shipment.status,
        paymentSource,
        shipment.paymentMethod ?? "",
        String(amount),
      ]),
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const href = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = href;
    link.download = `${module.key}-revenue.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  return (
    <>
      <div className="welcome-row page-title-row module-title-row finance-report-title-row">
        <div>
          <p className="eyebrow">
            {module.groupTitle} / {module.title}
          </p>
          <h1>{module.title}</h1>
          <p className="page-intro">
            Recognized shipment revenue from paid waybills, with station-level
            reporting.
          </p>
        </div>
        <div className="welcome-actions">
          <FinanceStationFilter
            stations={stations}
            value={stationFilter}
            onChange={onStationChange}
          />
          <ExportMenu filename={module.key} onExportCSV={exportRows} />
        </div>
      </div>
      <section className="metrics-grid">
        <StatCard
          icon={ArrowUpDown}
          tone="green"
          tag="Settled shipments"
          label="Paid shipment revenue"
          value={formatKenyanCurrency(totalRevenue)}
          caption="Paid waybill charges in this station scope"
          href="#shipment-revenue-table"
        />
        <StatCard
          icon={Package}
          tone="blue"
          tag="Settled shipments"
          label="Paid waybills"
          value={revenueRows.length}
          unit="shipments"
          caption="Manual payment marks or paid invoices"
          href="#shipment-revenue-table"
        />
        <StatCard
          icon={ShieldCheck}
          tone="purple"
          tag="Delivery complete"
          label="Delivered and paid"
          value={deliveredAndPaid.length}
          unit="shipments"
          caption="Delivered waybills with settled payment"
          href="#shipment-revenue-table"
        />
        <StatCard
          icon={Clock3}
          tone="orange"
          tag="Follow-up"
          label="Delivered, unpaid"
          value={deliveredAwaitingPayment}
          unit="shipments"
          caption="Delivered waybills not yet marked paid"
          href="#shipment-revenue-table"
        />
      </section>
      <section className="panel full-table-panel" id="shipment-revenue-table">
        <div className="panel-heading">
          <div>
            <h2>Paid shipment revenue</h2>
            <p>
              Station attribution uses the shipment destination, matching the
              finance ledger entry.
            </p>
          </div>
        </div>
        <DataTable
          ariaLabel="Paid shipment revenue report"
          tableClassName="shipment-table module-record-table revenue-report-table"
          toolbar={
            <div className="table-toolbar">
              <label className="search-field module-search">
                <Search size={15} />
                <input
                  aria-label="Search revenue report"
                  placeholder="Search waybill, customer or station..."
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
            </div>
          }
        >
          <thead>
            <tr>
              <th>Waybill</th>
              <th>Sender</th>
              <th>Recipient</th>
              <th>Station</th>
              <th>Shipment status</th>
              <th>Payment source</th>
              <th>Method</th>
              <th>Revenue</th>
            </tr>
          </thead>
          <tbody>
            {matchingRows.map(
              ({ shipment, station, paymentSource, amount }) => (
                <tr key={shipment.id}>
                  <td>
                    <strong>{shipment.id}</strong>
                  </td>
                  <td>{shipment.sender}</td>
                  <td>{shipment.recipient}</td>
                  <td>{station}</td>
                  <td>{shipment.status}</td>
                  <td>{paymentSource}</td>
                  <td>{shipment.paymentMethod || "—"}</td>
                  <td className="strong-cell">
                    {formatKenyanCurrency(amount)}
                  </td>
                </tr>
              ),
            )}
            {!matchingRows.length && (
              <tr>
                <td className="empty-row" colSpan={8}>
                  <TableEmptyState
                    icon={Package}
                    title={
                      revenueRows.length
                        ? "No revenue rows match this search"
                        : "No paid shipment revenue yet"
                    }
                    description={
                      revenueRows.length
                        ? "Try another waybill, customer or station."
                        : "Waybills marked paid, or invoices settled by verified payments, will appear here."
                    }
                  />
                </td>
              </tr>
            )}
          </tbody>
        </DataTable>
      </section>
      <p className="cashflow-disclaimer">
        “Manually recorded” payments are not provider-verified. Verified invoice
        payments are included only when the linked invoice is fully settled.
      </p>
    </>
  );
}

function FinancialOverviewSummary({
  module,
  stations,
  shipments,
  records,
  entries,
  stationFilter,
  onStationChange,
}: {
  module: ModuleEntry;
  stations: KenyaStation[];
  shipments: Shipment[];
  records: ModuleRecord[];
  entries: CashflowEntry[];
  stationFilter: string;
  onStationChange: (station: string) => void;
}) {
  const revenueRows = paidShipmentRevenue(shipments, records);
  const revenueByStation = Array.from(
    revenueRows.reduce((totals, row) => {
      const current = totals.get(row.station) ?? { count: 0, amount: 0 };
      current.count += 1;
      current.amount += row.amount;
      totals.set(row.station, current);
      return totals;
    }, new Map<string, { count: number; amount: number }>()),
    ([station, totals]) => ({ station, ...totals }),
  ).sort((left, right) => right.amount - left.amount);
  const deliveredAndPaid = revenueRows.filter(
    (row) => row.shipment.status === "Delivered",
  ).length;
  const recordedExpenses = entries
    .filter((entry) => entry.type === "Expense")
    .reduce((total, entry) => total + entry.amount, 0);
  const totalRevenue = revenueRows.reduce(
    (total, row) => total + row.amount,
    0,
  );

  return (
    <>
      <div className="welcome-row page-title-row module-title-row finance-report-title-row">
        <div>
          <p className="eyebrow">
            {module.groupTitle} / {module.title}
          </p>
          <h1>{module.title}</h1>
          <p className="page-intro">
            Track settled shipment revenue and recorded operating expenses
            across the business.
          </p>
        </div>
        <div className="welcome-actions">
          <FinanceStationFilter
            stations={stations}
            value={stationFilter}
            onChange={onStationChange}
          />
          <ExportMenu filename={module.key} />
        </div>
      </div>
      <section className="metrics-grid">
        <StatCard
          icon={ArrowUpDown}
          tone="green"
          tag="Revenue"
          label="Paid shipment revenue"
          value={formatKenyanCurrency(totalRevenue)}
          caption="Recognized from settled waybills"
          href="#finance-revenue-by-station"
        />
        <StatCard
          icon={Package}
          tone="blue"
          tag="Revenue"
          label="Paid waybills"
          value={revenueRows.length}
          unit="shipments"
          caption="All paid shipments in scope"
          href="#finance-revenue-by-station"
        />
        <StatCard
          icon={ShieldCheck}
          tone="purple"
          tag="Delivered"
          label="Delivered and paid"
          value={deliveredAndPaid}
          unit="shipments"
          caption="Completed, settled shipments"
          href="#finance-revenue-by-station"
        />
        <StatCard
          icon={FileText}
          tone="orange"
          tag="Expenses"
          label="Recorded expenses"
          value={formatKenyanCurrency(recordedExpenses)}
          caption="Finance ledger entries in scope"
          href="#finance-revenue-by-station"
        />
      </section>
      <section
        className="panel full-table-panel"
        id="finance-revenue-by-station"
      >
        <div className="panel-heading">
          <div>
            <h2>Revenue by station</h2>
            <p>
              Revenue follows the destination station recorded on the shipment.
            </p>
          </div>
        </div>
        <DataTable
          ariaLabel="Shipment revenue by station"
          tableClassName="shipment-table module-record-table"
        >
          <thead>
            <tr>
              <th>#</th>
              <th>Station</th>
              <th>Paid waybills</th>
              <th>Revenue</th>
            </tr>
          </thead>
          <tbody>
            {revenueByStation.map((row, index) => (
              <tr key={row.station}>
                <td>{index + 1}</td>
                <td>
                  <strong>{row.station}</strong>
                </td>
                <td>{row.count}</td>
                <td className="strong-cell">
                  {formatKenyanCurrency(row.amount)}
                </td>
              </tr>
            ))}
            {!revenueByStation.length && (
              <tr>
                <td className="empty-row" colSpan={4}>
                  <TableEmptyState
                    icon={Package}
                    title="No paid shipment revenue yet"
                    description="Revenue will be summarized here when waybills are marked paid or invoices are fully settled."
                  />
                </td>
              </tr>
            )}
          </tbody>
        </DataTable>
      </section>
      <p className="cashflow-disclaimer">
        Shipment revenue and ledger entries are reported separately. Manually
        recorded shipment payments are not provider-verified.
      </p>
    </>
  );
}

function FinancialReportSummary({
  module,
  entries,
  stations,
  stationFilter,
  onStationChange,
  onNotify,
}: {
  module: ModuleEntry;
  entries: CashflowEntry[];
  stations: KenyaStation[];
  stationFilter: string;
  onStationChange: (station: string) => void;
  onNotify: (message: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | CashflowEntry["type"]>(
    "all",
  );
  const filteredEntries = entries
    .filter((entry) => {
      const searchText = [
        entry.date,
        entry.type,
        entry.category,
        entry.station,
        entry.reference,
        entry.description,
      ]
        .join(" ")
        .toLowerCase();
      return (
        searchText.includes(query.trim().toLowerCase()) &&
        (typeFilter === "all" || entry.type === typeFilter)
      );
    })
    .sort((left, right) => right.date.localeCompare(left.date));
  const incomeTotal = entries
    .filter((entry) => entry.type === "Income")
    .reduce((total, entry) => total + entry.amount, 0);
  const expenseTotal = entries
    .filter((entry) => entry.type === "Expense")
    .reduce((total, entry) => total + entry.amount, 0);

  function exportRows() {
    const rows = [
      [
        "Date",
        "Type",
        "Category",
        "Station",
        "Reference",
        "Description",
        "Amount (KES)",
      ],
      ...filteredEntries.map((entry) => [
        entry.date,
        entry.type,
        entry.category,
        entry.station,
        entry.reference,
        entry.description,
        String(entry.amount),
      ]),
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const href = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = href;
    link.download = `${module.key}-cashflow.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    onNotify("Financial report CSV downloaded.");
  }

  return (
    <>
      <div className="welcome-row page-title-row module-title-row finance-report-title-row">
        <div>
          <p className="eyebrow">
            {module.groupTitle} / {module.title}
          </p>
          <h1>{module.title}</h1>
          <p className="page-intro">{descriptionFor(module)}</p>
        </div>
        <div className="toolbar-actions">
          <FinanceStationFilter
            stations={stations}
            value={stationFilter}
            onChange={onStationChange}
          />
          <ExportMenu filename={module.key} onExportCSV={exportRows} />
        </div>
      </div>
      <section className="metrics-grid finance-three-metric-grid">
        <StatCard
          icon={FileText}
          tone="blue"
          tag="Recorded"
          label="Income"
          value={formatKenyanCurrency(incomeTotal)}
          caption="Manually recorded income entries"
          href="#financial-report-table"
        />
        <StatCard
          icon={ShieldCheck}
          tone="green"
          tag="Recorded"
          label="Expenses"
          value={formatKenyanCurrency(expenseTotal)}
          caption="Manually recorded expense entries"
          href="#financial-report-table"
        />
        <StatCard
          icon={ArrowUpDown}
          tone="purple"
          tag="Net"
          label="Net recorded cashflow"
          value={formatKenyanCurrency(incomeTotal - expenseTotal)}
          caption="Income less recorded expenses"
          href="#financial-report-table"
        />
      </section>
      <section className="panel full-table-panel" id="financial-report-table">
        <div className="panel-heading">
          <div>
            <h2>Income and expense activity</h2>
            <p>
              These are manually recorded entries, not independently verified
              settlements or an accounting balance.
            </p>
          </div>
        </div>
        <DataTable
          ariaLabel="Financial Reports cashflow activity"
          tableClassName="shipment-table module-record-table"
          toolbar={
            <div className="table-toolbar">
              <div className="search-field module-search">
                <Search size={16} />
                <input
                  aria-label="Search financial report"
                  placeholder="Search date, category, station or reference..."
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <select
                aria-label="Filter financial report by type"
                className="page-size-select"
                value={typeFilter}
                onChange={(event) =>
                  setTypeFilter(event.target.value as typeof typeFilter)
                }
              >
                <option value="all">All entry types</option>
                <option value="Income">Income</option>
                <option value="Expense">Expense</option>
              </select>
            </div>
          }
        >
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Category</th>
              <th>Station</th>
              <th>Reference</th>
              <th>Description</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {filteredEntries.map((entry) => (
              <tr key={entry.id}>
                <td>{entry.date}</td>
                <td>{entry.type}</td>
                <td>{entry.category}</td>
                <td>{entry.station}</td>
                <td>{entry.reference || "—"}</td>
                <td>{entry.description}</td>
                <td className="strong-cell">
                  {formatKenyanCurrency(entry.amount)}
                </td>
              </tr>
            ))}
            {filteredEntries.length === 0 && (
              <tr>
                <td className="empty-row" colSpan={7}>
                  <TableEmptyState
                    icon={FileText}
                    title={
                      entries.length
                        ? "No entries match these filters"
                        : "No financial entries yet"
                    }
                    description={
                      entries.length
                        ? "Try another search term or entry type."
                        : "Manually recorded income and expense entries will appear here."
                    }
                  />
                </td>
              </tr>
            )}
          </tbody>
        </DataTable>
      </section>
    </>
  );
}

function CashflowSummary({
  module,
  entries,
  stations,
  stationFilter,
  onStationChange,
  canWrite,
  onRecordCashflow,
}: {
  module: ModuleEntry;
  entries: CashflowEntry[];
  stations: KenyaStation[];
  stationFilter: string;
  onStationChange: (station: string) => void;
  canWrite: boolean;
  onRecordCashflow: (type: CashflowEntry["type"]) => void;
}) {
  const [query, setQuery] = useState("");
  const entryType: CashflowEntry["type"] =
    module.title === "Income" ? "Income" : "Expense";
  const moduleEntries = entries
    .filter((entry) => entry.type === entryType)
    .sort((left, right) => right.date.localeCompare(left.date));
  const filteredEntries = moduleEntries.filter((entry) =>
    [entry.category, entry.station, entry.reference, entry.description]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const total = moduleEntries.reduce((sum, entry) => sum + entry.amount, 0);
  const stationCount = new Set(moduleEntries.map((entry) => entry.station))
    .size;

  function exportRows() {
    const csvRows = [
      [
        "Date",
        "Category",
        "Station",
        "Reference",
        "Description",
        "Amount (KES)",
      ],
      ...filteredEntries.map((entry) => [
        entry.date,
        entry.category,
        entry.station,
        entry.reference,
        entry.description,
        entry.amount,
      ]),
    ];
    const csv = csvRows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const href = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = href;
    link.download = `${module.key}-entries.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  return (
    <>
      <div className="welcome-row page-title-row module-title-row finance-report-title-row">
        <div>
          <p className="eyebrow">
            {module.groupTitle} / {module.title}
          </p>
          <h1>{module.title}</h1>
          <p className="page-intro">{descriptionFor(module)}</p>
        </div>
        <div className="welcome-actions">
          <FinanceStationFilter
            stations={stations}
            value={stationFilter}
            onChange={onStationChange}
          />
          <ExportMenu filename={module.key} onExportCSV={exportRows} />
          {canWrite && (
            <button
              className="button button-primary"
              onClick={() => onRecordCashflow(entryType)}
            >
              <Plus size={15} />{" "}
              {entryType === "Income" ? "Add income" : "Record expense"}
            </button>
          )}
        </div>
      </div>

      <section className="metrics-grid finance-three-metric-grid">
        <StatCard
          icon={FileText}
          tone="blue"
          tag="Recorded"
          label={`${entryType} entries`}
          value={moduleEntries.length}
          unit="entries"
          caption="Organization finance records"
          href="#cashflow-entry-records"
        />
        <StatCard
          icon={ShieldCheck}
          tone="green"
          tag="Total"
          label={`Total ${entryType.toLowerCase()}`}
          value={formatKenyanCurrency(total)}
          unit=""
          caption="Recorded amount"
          href="#cashflow-entry-records"
        />
        <StatCard
          icon={MapPin}
          tone="purple"
          tag="Stations"
          label="Locations"
          value={stationCount}
          unit="stations"
          caption="Stations with recorded activity"
          href="#cashflow-entry-records"
        />
      </section>

      <section className="panel full-table-panel" id="cashflow-entry-records">
        <div className="panel-heading">
          <div>
            <h2>{module.title} entries</h2>
            <p>
              Recorded {entryType.toLowerCase()} activity from organization finance
              records.
            </p>
          </div>
        </div>
        <DataTable
          ariaLabel={`${module.title} entries`}
          toolbar={
            <div className="table-toolbar">
              <div className="search-field module-search">
                <Search size={16} />
                <input
                  aria-label={`Search ${module.title} entries`}
                  placeholder={`Search ${module.title.toLowerCase()}...`}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
            </div>
          }
          tableClassName="shipment-table module-record-table"
        >
          <thead>
            <tr>
              <th>#</th>
              <th>Date</th>
              <th>Category</th>
              <th>Station</th>
              <th>Reference</th>
              <th>Description</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {filteredEntries.map((entry, index) => (
              <tr key={entry.id}>
                <td>{index + 1}</td>
                <td>{entry.date}</td>
                <td>{entry.category}</td>
                <td>{entry.station}</td>
                <td>{entry.reference || "—"}</td>
                <td>{entry.description}</td>
                <td className="strong-cell">
                  {formatKenyanCurrency(entry.amount)}
                </td>
              </tr>
            ))}
            {filteredEntries.length === 0 && (
              <tr>
                <td className="empty-row" colSpan={7}>
                  <TableEmptyState
                    icon={FileText}
                    title={
                      moduleEntries.length
                        ? "No entries match this search"
                        : `No ${entryType.toLowerCase()} entries yet`
                    }
                    description={
                      moduleEntries.length
                        ? "Try another search term."
                        : `Recorded ${entryType.toLowerCase()} activity will appear here.`
                    }
                  />
                </td>
              </tr>
            )}
          </tbody>
        </DataTable>
      </section>
    </>
  );
}

function financeRecordAmount(record: ModuleRecord) {
  const amount = Number(record.amount || record.fields.amount || 0);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function financeRecordDate(record: ModuleRecord, field: string) {
  const value = record.fields[field] || "";
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
}

function financeStationMatches(station: string, stationFilter: string) {
  return (
    stationFilter === "all" ||
    !station ||
    station.toLowerCase() === "network-wide" ||
    station.toLowerCase() === stationFilter.toLowerCase()
  );
}

function invoiceStation(invoice: ModuleRecord, shipments: Shipment[]) {
  const waybill = invoice.fields.waybill?.trim().toUpperCase();
  const shipment = waybill
    ? shipments.find((item) => item.id.trim().toUpperCase() === waybill)
    : undefined;
  return shipment ? shipmentStationName(shipment) : recordStationName(invoice);
}

function AccountsReceivableSummary({
  records,
  shipments,
  stations,
  stationFilter,
  onStationChange,
}: {
  records: ModuleRecord[];
  shipments: Shipment[];
  stations: KenyaStation[];
  stationFilter: string;
  onStationChange: (station: string) => void;
}) {
  const invoiceModuleKey = moduleByTitle.get("Invoices")?.key;
  const paymentModuleKey = moduleByTitle.get("Payments")?.key;
  const invoices = records.filter(
    (record) =>
      record.moduleKey === invoiceModuleKey &&
      !["draft", "cancelled", "void"].includes(record.status.toLowerCase()) &&
      financeStationMatches(invoiceStation(record, shipments), stationFilter),
  );
  const verifiedPayments = records.filter(
    (record) =>
      record.moduleKey === paymentModuleKey &&
      record.status.toLowerCase() === "verified" &&
      record.fields.invoiceId,
  );
  const customers = new Map(records.map((record) => [record.id, record.name]));
  const today = new Date().toISOString().slice(0, 10);
  const rows = invoices.map((invoice) => {
    const amount = financeRecordAmount(invoice);
    const verifiedPaid = verifiedPayments
      .filter((payment) => payment.fields.invoiceId === invoice.id)
      .reduce((sum, payment) => sum + financeRecordAmount(payment), 0);
    const paid = Math.min(
      amount,
      Math.max(
        verifiedPaid,
        invoice.status.toLowerCase() === "paid" ? amount : 0,
      ),
    );
    const balance = Math.max(0, amount - paid);
    const dueDate = financeRecordDate(invoice, "dueDate");
    const overdue = balance > 0 && dueDate !== "" && dueDate < today;
    return {
      invoice,
      amount,
      paid,
      balance,
      dueDate,
      overdue,
      station: invoiceStation(invoice, shipments),
    };
  });
  const outstanding = rows.reduce((sum, row) => sum + row.balance, 0);
  const overdueBalance = rows
    .filter((row) => row.overdue)
    .reduce((sum, row) => sum + row.balance, 0);
  const openCount = rows.filter((row) => row.balance > 0).length;

  return (
    <>
      <div className="welcome-row page-title-row module-title-row finance-report-title-row">
        <div>
          <p className="eyebrow">Finance & Accounting / Accounts Receivable</p>
          <h1>Accounts Receivable</h1>
          <p className="page-intro">
            Outstanding issued customer invoices, net of verified or explicitly
            paid invoice amounts.
          </p>
        </div>
        <div className="toolbar-actions">
          <FinanceStationFilter
            stations={stations}
            value={stationFilter}
            onChange={onStationChange}
          />
          <ExportMenu filename="accounts-receivable" />
        </div>
      </div>
      <section className="metrics-grid finance-three-metric-grid">
        <StatCard
          icon={FileText}
          tone="blue"
          tag="Customer invoices"
          label="Issued invoices"
          value={rows.length}
          unit="invoices"
          caption="Draft and cancelled invoices excluded"
          href="#accounts-receivable-table"
        />
        <StatCard
          icon={Clock3}
          tone="orange"
          tag="Open balance"
          label="Outstanding"
          value={formatKenyanCurrency(outstanding)}
          caption={`${openCount} invoices with a balance`}
          href="#accounts-receivable-table"
        />
        <StatCard
          icon={ShieldCheck}
          tone="purple"
          tag="Past due"
          label="Overdue balance"
          value={formatKenyanCurrency(overdueBalance)}
          caption="Open invoices past their due date"
          href="#accounts-receivable-table"
        />
      </section>
      <section
        className="panel full-table-panel"
        id="accounts-receivable-table"
      >
        <div className="panel-heading">
          <div>
            <h2>Customer invoice balances</h2>
            <p>
              Only payments marked Verified reduce an invoice balance; manually
              marked Paid invoices are identified by their invoice status.
            </p>
          </div>
        </div>
        <DataTable
          ariaLabel="Accounts receivable invoice balances"
          tableClassName="shipment-table module-record-table"
        >
          <thead>
            <tr>
              <th>Invoice</th>
              <th>Customer</th>
              <th>Station</th>
              <th>Due date</th>
              <th>Invoice amount</th>
              <th>Paid</th>
              <th>Outstanding</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(
              ({
                invoice,
                amount,
                paid,
                balance,
                dueDate,
                overdue,
                station,
              }) => (
                <tr key={invoice.id}>
                  <td>
                    <strong>{invoice.name}</strong>
                    <span className="cell-caption">
                      {invoice.reference || invoice.id}
                    </span>
                  </td>
                  <td>
                    {customers.get(invoice.fields.customerId) ||
                      invoice.fields.customer ||
                      "—"}
                  </td>
                  <td>{station || "Network-wide"}</td>
                  <td>{dueDate || "—"}</td>
                  <td>{formatKenyanCurrency(amount)}</td>
                  <td>{formatKenyanCurrency(paid)}</td>
                  <td className="strong-cell">
                    {formatKenyanCurrency(balance)}
                  </td>
                  <td>
                    <StatusTag status={overdue ? "Overdue" : invoice.status} />
                  </td>
                </tr>
              ),
            )}
            {!rows.length && (
              <tr>
                <td className="empty-row" colSpan={8}>
                  <TableEmptyState
                    icon={FileText}
                    title="No issued customer invoices"
                    description="Issued invoices linked to customer accounts will appear here. Draft and cancelled invoices are excluded."
                  />
                </td>
              </tr>
            )}
          </tbody>
        </DataTable>
      </section>
    </>
  );
}

function AccountsPayableSummary({
  records,
  stations,
  stationFilter,
  onStationChange,
}: {
  records: ModuleRecord[];
  stations: KenyaStation[];
  stationFilter: string;
  onStationChange: (station: string) => void;
}) {
  const invoiceModuleKey = moduleByTitle.get("Supplier Invoices")?.key;
  const paymentModuleKey = moduleByTitle.get("Supplier Payments")?.key;
  const invoices = records.filter(
    (record) =>
      record.moduleKey === invoiceModuleKey &&
      !["draft", "cancelled", "void"].includes(record.status.toLowerCase()) &&
      financeStationMatches(recordStationName(record), stationFilter),
  );
  const paidPayments = records.filter(
    (record) =>
      record.moduleKey === paymentModuleKey &&
      record.status.toLowerCase() === "paid" &&
      record.fields.invoiceId,
  );
  const suppliers = new Map(records.map((record) => [record.id, record.name]));
  const today = new Date().toISOString().slice(0, 10);
  const rows = invoices.map((invoice) => {
    const amount = financeRecordAmount(invoice);
    const paid = Math.min(
      amount,
      paidPayments
        .filter((payment) => payment.fields.invoiceId === invoice.id)
        .reduce((sum, payment) => sum + financeRecordAmount(payment), 0),
    );
    const balance = Math.max(0, amount - paid);
    const dueDate = financeRecordDate(invoice, "dueDate");
    const overdue = balance > 0 && dueDate !== "" && dueDate < today;
    return { invoice, amount, paid, balance, dueDate, overdue };
  });
  const outstanding = rows.reduce((sum, row) => sum + row.balance, 0);
  const overdueBalance = rows
    .filter((row) => row.overdue)
    .reduce((sum, row) => sum + row.balance, 0);
  const openCount = rows.filter((row) => row.balance > 0).length;

  return (
    <>
      <div className="welcome-row page-title-row module-title-row finance-report-title-row">
        <div>
          <p className="eyebrow">Finance & Accounting / Accounts Payable</p>
          <h1>Accounts Payable</h1>
          <p className="page-intro">
            Supplier invoice balances after payments recorded as Paid.
          </p>
        </div>
        <div className="toolbar-actions">
          <FinanceStationFilter
            stations={stations}
            value={stationFilter}
            onChange={onStationChange}
          />
          <ExportMenu filename="accounts-payable" />
        </div>
      </div>
      <section className="metrics-grid finance-three-metric-grid">
        <StatCard
          icon={FileText}
          tone="blue"
          tag="Supplier invoices"
          label="Invoices"
          value={rows.length}
          unit="invoices"
          caption="Draft and cancelled invoices excluded"
          href="#accounts-payable-table"
        />
        <StatCard
          icon={Clock3}
          tone="orange"
          tag="Payable balance"
          label="Outstanding"
          value={formatKenyanCurrency(outstanding)}
          caption={`${openCount} invoices with a balance`}
          href="#accounts-payable-table"
        />
        <StatCard
          icon={ShieldCheck}
          tone="purple"
          tag="Past due"
          label="Overdue balance"
          value={formatKenyanCurrency(overdueBalance)}
          caption="Open supplier invoices past due"
          href="#accounts-payable-table"
        />
      </section>
      <section className="panel full-table-panel" id="accounts-payable-table">
        <div className="panel-heading">
          <div>
            <h2>Supplier invoice balances</h2>
            <p>
              Only supplier payments marked Paid are deducted. This is an
              operational payable view, not a reconciled ledger.
            </p>
          </div>
        </div>
        <DataTable
          ariaLabel="Accounts payable supplier invoice balances"
          tableClassName="shipment-table module-record-table"
        >
          <thead>
            <tr>
              <th>Supplier invoice</th>
              <th>Supplier</th>
              <th>Station</th>
              <th>Due date</th>
              <th>Invoice amount</th>
              <th>Paid</th>
              <th>Outstanding</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(
              ({ invoice, amount, paid, balance, dueDate, overdue }) => (
                <tr key={invoice.id}>
                  <td>
                    <strong>{invoice.name}</strong>
                    <span className="cell-caption">
                      {invoice.reference || invoice.id}
                    </span>
                  </td>
                  <td>{suppliers.get(invoice.fields.supplierId) || "—"}</td>
                  <td>{recordStationName(invoice) || "Network-wide"}</td>
                  <td>{dueDate || "—"}</td>
                  <td>{formatKenyanCurrency(amount)}</td>
                  <td>{formatKenyanCurrency(paid)}</td>
                  <td className="strong-cell">
                    {formatKenyanCurrency(balance)}
                  </td>
                  <td>
                    <StatusTag status={overdue ? "Overdue" : invoice.status} />
                  </td>
                </tr>
              ),
            )}
            {!rows.length && (
              <tr>
                <td className="empty-row" colSpan={8}>
                  <TableEmptyState
                    icon={FileText}
                    title="No supplier invoices"
                    description="Approved supplier invoices will appear here with payment totals and remaining balances."
                  />
                </td>
              </tr>
            )}
          </tbody>
        </DataTable>
      </section>
    </>
  );
}

function GeneralLedgerSummary({
  records,
  entries,
  stations,
  stationFilter,
  onStationChange,
}: {
  records: ModuleRecord[];
  entries: CashflowEntry[];
  stations: KenyaStation[];
  stationFilter: string;
  onStationChange: (station: string) => void;
}) {
  const journalModuleKey = moduleByTitle.get("Journal Entries")?.key;
  const journalDrafts = records.filter(
    (record) =>
      record.moduleKey === journalModuleKey &&
      record.status.toLowerCase() === "draft" &&
      (stationFilter === "all" ||
        recordMatchesStationScope(record, stationFilter)),
  );
  const income = entries
    .filter((entry) => entry.type === "Income")
    .reduce((sum, entry) => sum + entry.amount, 0);
  const expenses = entries
    .filter((entry) => entry.type === "Expense")
    .reduce((sum, entry) => sum + entry.amount, 0);

  return (
    <>
      <div className="welcome-row page-title-row module-title-row finance-report-title-row">
        <div>
          <p className="eyebrow">Finance & Accounting / General Ledger</p>
          <h1>General Ledger</h1>
          <p className="page-intro">
            Review recorded cashflow entries and unposted journal drafts.
            Account balances are not available in this view.
          </p>
        </div>
        <div className="toolbar-actions">
          <FinanceStationFilter
            stations={stations}
            value={stationFilter}
            onChange={onStationChange}
          />
          <ExportMenu filename="general-ledger" />
        </div>
      </div>
      <section className="metrics-grid finance-three-metric-grid">
        <StatCard
          icon={FileText}
          tone="blue"
          tag="Recorded"
          label="Cashflow entries"
          value={entries.length}
          unit="entries"
          caption="Income and expenses recorded in the organization ledger"
          href="#general-ledger-entries"
        />
        <StatCard
          icon={ShieldCheck}
          tone="green"
          tag="Income"
          label="Recorded income"
          value={formatKenyanCurrency(income)}
          caption="Cashflow entries only; not accrual accounting"
          href="#general-ledger-entries"
        />
        <StatCard
          icon={Clock3}
          tone="orange"
          tag="Drafts"
          label="Unposted journals"
          value={journalDrafts.length}
          unit="drafts"
          caption="Journal drafts are excluded from ledger totals"
          href="#journal-drafts"
        />
      </section>
      <section className="panel full-table-panel" id="general-ledger-entries">
        <div className="panel-heading">
          <div>
            <h2>Recorded finance entries</h2>
            <p>
              These operational entries are not balanced journal lines or
              account-level balances.
            </p>
          </div>
        </div>
        <DataTable
          ariaLabel="General ledger cashflow entries"
          tableClassName="shipment-table module-record-table"
        >
          <thead>
            <tr>
              <th>Date</th>
              <th>Entry type</th>
              <th>Category</th>
              <th>Station</th>
              <th>Reference</th>
              <th>Description</th>
              <th>Debit</th>
              <th>Credit</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id}>
                <td>{entry.date}</td>
                <td>{entry.type}</td>
                <td>{entry.category}</td>
                <td>{entry.station}</td>
                <td>{entry.reference || "—"}</td>
                <td>{entry.description}</td>
                <td>
                  {entry.type === "Expense"
                    ? formatKenyanCurrency(entry.amount)
                    : "—"}
                </td>
                <td>
                  {entry.type === "Income"
                    ? formatKenyanCurrency(entry.amount)
                    : "—"}
                </td>
              </tr>
            ))}
            {!entries.length && (
              <tr>
                <td className="empty-row" colSpan={8}>
                  <TableEmptyState
                    icon={FileText}
                    title="No recorded finance entries"
                    description="Income and expense activity will appear here after it is recorded."
                  />
                </td>
              </tr>
            )}
          </tbody>
        </DataTable>
      </section>
      <section className="panel full-table-panel mt-3" id="journal-drafts">
        <div className="panel-heading">
          <div>
            <h2>Journal drafts</h2>
            <p>Drafts are review notes and do not post to the ledger.</p>
          </div>
        </div>
        <DataTable
          ariaLabel="Unposted journal drafts"
          tableClassName="shipment-table module-record-table"
        >
          <thead>
            <tr>
              <th>Journal</th>
              <th>Reference</th>
              <th>Prepared by</th>
              <th>Debit total</th>
              <th>Credit total</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {journalDrafts.map((record) => (
              <tr key={record.id}>
                <td>
                  <strong>{record.name}</strong>
                </td>
                <td>{record.reference || "—"}</td>
                <td>{record.owner || "—"}</td>
                <td>
                  {formatKenyanCurrency(Number(record.fields.debit) || 0)}
                </td>
                <td>
                  {formatKenyanCurrency(Number(record.fields.credit) || 0)}
                </td>
                <td>
                  <StatusTag status={record.status} />
                </td>
              </tr>
            ))}
            {!journalDrafts.length && (
              <tr>
                <td className="empty-row" colSpan={6}>
                  <TableEmptyState
                    icon={Clock3}
                    title="No journal drafts"
                    description="Draft journals will appear here. Posting and approval are not yet available."
                  />
                </td>
              </tr>
            )}
          </tbody>
        </DataTable>
      </section>
      <p className="cashflow-disclaimer">
        This workspace stores cashflow entries and journal drafts, but has
        no posted double-entry journal lines. Do not use this view as a trial
        balance or statutory ledger.
      </p>
      <strong className="sr-only">
        Recorded expenses: {formatKenyanCurrency(expenses)}
      </strong>
    </>
  );
}

const financialStatementQuickRanges = [
  "Today",
  "Yesterday",
  "This week",
  "Last week",
  "This month",
  "Last month",
  "Last 3 months",
  "Last 6 months",
  "This year",
] as const;

type FinancialStatementQuickRange =
  (typeof financialStatementQuickRanges)[number];

function financialStatementRange(
  range: FinancialStatementQuickRange,
  today = new Date(),
) {
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let start: Date;

  switch (range) {
    case "Today":
      start = end;
      break;
    case "Yesterday":
      start = new Date(end);
      start.setDate(start.getDate() - 1);
      end.setTime(start.getTime());
      break;
    case "This week":
      start = new Date(end);
      start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
      break;
    case "Last week":
      start = new Date(end);
      start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - 7);
      end.setTime(start.getTime());
      end.setDate(end.getDate() + 6);
      break;
    case "This month":
      start = new Date(end.getFullYear(), end.getMonth(), 1);
      break;
    case "Last month":
      start = new Date(end.getFullYear(), end.getMonth() - 1, 1);
      end.setDate(0);
      break;
    case "Last 3 months":
      start = new Date(end.getFullYear(), end.getMonth() - 2, 1);
      break;
    case "Last 6 months":
      start = new Date(end.getFullYear(), end.getMonth() - 5, 1);
      break;
    case "This year":
      start = new Date(end.getFullYear(), 0, 1);
      break;
  }

  return { startDate: localDateValue(start), endDate: localDateValue(end) };
}

function parseLocalDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function formatStatementDate(value: string) {
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parseLocalDate(value));
}

const financialStatementStaticRanges: StaticRange[] =
  financialStatementQuickRanges.map((label) => ({
    label,
    range: () => {
      const { startDate, endDate } = financialStatementRange(label);
      return {
        startDate: parseLocalDate(startDate),
        endDate: parseLocalDate(endDate),
      };
    },
    isSelected: (selectedRange: Range) => {
      if (!selectedRange.startDate || !selectedRange.endDate) return false;
      const dates = financialStatementRange(label);
      return (
        localDateValue(selectedRange.startDate) === dates.startDate &&
        localDateValue(selectedRange.endDate) === dates.endDate
      );
    },
  }));

function FinancialStatementsSummary({
  entries,
  stations,
  stationFilter,
  onStationChange,
}: {
  entries: CashflowEntry[];
  stations: KenyaStation[];
  stationFilter: string;
  onStationChange: (station: string) => void;
}) {
  const today = localDateValue(new Date());
  const [startDate, setStartDate] = useState(`${today.slice(0, 4)}-01-01`);
  const [endDate, setEndDate] = useState(today);
  const [dateFilterOpen, setDateFilterOpen] = useState(false);
  const [draftStartDate, setDraftStartDate] = useState(startDate);
  const [draftEndDate, setDraftEndDate] = useState(endDate);
  const [calendarMonths, setCalendarMonths] = useState(2);
  const periodEntries = entries.filter(
    (entry) => entry.date >= startDate && entry.date <= endDate,
  );
  const validDraftRange =
    Boolean(draftStartDate && draftEndDate) &&
    draftStartDate <= draftEndDate;

  useEffect(() => {
    const updateCalendarMonths = () => {
      setCalendarMonths(window.matchMedia("(max-width: 1000px)").matches ? 1 : 2);
    };
    updateCalendarMonths();
    window.addEventListener("resize", updateCalendarMonths);
    return () => window.removeEventListener("resize", updateCalendarMonths);
  }, []);

  function openDateFilter() {
    setDraftStartDate(startDate);
    setDraftEndDate(endDate);
    setDateFilterOpen(true);
  }

  function handleDateRangeChange(changes: RangeKeyDict) {
    const selection = changes.selection;
    if (selection?.startDate) {
      setDraftStartDate(localDateValue(selection.startDate));
    }
    if (selection?.endDate) {
      setDraftEndDate(localDateValue(selection.endDate));
    }
  }

  const totalsByCategory = Array.from(
    periodEntries.reduce((totals, entry) => {
      const current = totals.get(entry.category) ?? { income: 0, expenses: 0 };
      if (entry.type === "Income") current.income += entry.amount;
      else current.expenses += entry.amount;
      totals.set(entry.category, current);
      return totals;
    }, new Map<string, { income: number; expenses: number }>()),
  ).sort(([left], [right]) => left.localeCompare(right));
  const totalIncome = periodEntries
    .filter((entry) => entry.type === "Income")
    .reduce((sum, entry) => sum + entry.amount, 0);
  const totalExpenses = periodEntries
    .filter((entry) => entry.type === "Expense")
    .reduce((sum, entry) => sum + entry.amount, 0);

  return (
    <>
      <div className="welcome-row page-title-row module-title-row finance-report-title-row finance-statement-header">
        <div>
          <p className="eyebrow">Finance & Accounting / Financial Statements</p>
          <h1>Financial Statements</h1>
          <p className="page-intro">
            A period-filtered summary of recorded income and expenses, not a
            balance sheet or statutory accounts.
          </p>
        </div>
        <div className="toolbar-actions">
          <FinanceStationFilter
            stations={stations}
            value={stationFilter}
            onChange={onStationChange}
          />
          <button
            className="button button-outline"
            type="button"
            aria-haspopup="dialog"
            aria-expanded={dateFilterOpen}
            onClick={openDateFilter}
          >
            <Filter size={15} /> Filter
          </button>
          <ExportMenu filename="financial-statements" />
        </div>
      </div>
      <p className="finance-statement-period">
        Showing {formatStatementDate(startDate)} – {formatStatementDate(endDate)}
      </p>
      <section className="metrics-grid finance-three-metric-grid finance-statement-metrics">
        <StatCard
          icon={ArrowRight}
          tone="green"
          tag="Recorded"
          label="Income"
          value={formatKenyanCurrency(totalIncome)}
          caption={`${periodEntries.filter((entry) => entry.type === "Income").length} entries in selected period`}
          href="#financial-statement-categories"
        />
        <StatCard
          icon={Clock3}
          tone="orange"
          tag="Recorded"
          label="Expenses"
          value={formatKenyanCurrency(totalExpenses)}
          caption={`${periodEntries.filter((entry) => entry.type === "Expense").length} entries in selected period`}
          href="#financial-statement-categories"
        />
        <StatCard
          icon={ShieldCheck}
          tone="purple"
          tag="Net"
          label="Net cashflow"
          value={formatKenyanCurrency(totalIncome - totalExpenses)}
          caption="Recorded income less recorded expenses"
          href="#financial-statement-categories"
        />
      </section>
      <section
        className="panel full-table-panel"
        id="financial-statement-categories"
      >
        <div className="panel-heading">
          <div>
            <h2>Cashflow by category</h2>
            <p>
              {startDate} to {endDate} · KES
            </p>
          </div>
        </div>
        <DataTable
          ariaLabel="Recorded cashflow statement by category"
          tableClassName="shipment-table module-record-table"
        >
          <thead>
            <tr>
              <th>Category</th>
              <th>Income</th>
              <th>Expenses</th>
              <th>Net</th>
            </tr>
          </thead>
          <tbody>
            {totalsByCategory.map(([category, totals]) => (
              <tr key={category}>
                <td>
                  <strong>{category}</strong>
                </td>
                <td>{formatKenyanCurrency(totals.income)}</td>
                <td>{formatKenyanCurrency(totals.expenses)}</td>
                <td className="strong-cell">
                  {formatKenyanCurrency(totals.income - totals.expenses)}
                </td>
              </tr>
            ))}
            {!totalsByCategory.length && (
              <tr>
                <td className="empty-row" colSpan={4}>
                  <TableEmptyState
                    icon={FileText}
                    title="No activity in this period"
                    description="Recorded income and expense entries in the selected station and date range will appear here."
                  />
                </td>
              </tr>
            )}
          </tbody>
        </DataTable>
      </section>
      <p className="cashflow-disclaimer">
        This operational cashflow summary excludes invoices not yet paid,
        supplier accruals, depreciation, tax adjustments and unposted journals.
        It is not a complete or audited financial statement.
      </p>
      {dateFilterOpen && (
        <ModalShell
          title="Filter statements"
          titleId="financial-statement-filter-title"
          className="finance-date-filter-modal"
          onClose={() => setDateFilterOpen(false)}
          footer={
            <div className="finance-date-filter-footer">
              <button
                className="button button-outline"
                type="button"
                onClick={() => setDateFilterOpen(false)}
              >
                Cancel
              </button>
              <button
                className="button button-primary"
                type="button"
                disabled={!validDraftRange}
                onClick={() => {
                  setStartDate(draftStartDate);
                  setEndDate(draftEndDate);
                  setDateFilterOpen(false);
                }}
              >
                Apply range
              </button>
            </div>
          }
        >
          <div className="finance-date-filter-content">
            <div
              className="finance-date-range-picker-container"
              role="group"
              aria-label="Select statement date range"
            >
              <Suspense fallback={<p role="status">Loading date selector...</p>}>
                <FinancialDateRangePicker
                  className="finance-date-range-picker"
                  ranges={[
                    {
                      startDate: parseLocalDate(draftStartDate),
                      endDate: parseLocalDate(draftEndDate || draftStartDate),
                      key: "selection",
                    },
                  ]}
                  onChange={handleDateRangeChange}
                  staticRanges={financialStatementStaticRanges}
                  inputRanges={[]}
                  months={calendarMonths}
                  direction="horizontal"
                  weekStartsOn={1}
                  rangeColors={["#2f61c7"]}
                  dateDisplayFormat="MMM d, yyyy"
                  showDateDisplay
                  fixedHeight
                />
              </Suspense>
            </div>
          </div>
        </ModalShell>
      )}
    </>
  );
}

function ReconciliationReadiness({
  module,
  records,
  stations,
  stationFilter,
  onStationChange,
}: {
  module: ModuleEntry;
  records: ModuleRecord[];
  stations: KenyaStation[];
  stationFilter: string;
  onStationChange: (station: string) => void;
}) {
  const isMpesa = module.title === "M-Pesa Reconciliation";
  const accountTitle = isMpesa ? "M-Pesa Accounts" : "Bank Accounts";
  const accountKey = moduleByTitle.get(accountTitle)?.key;
  const paymentKey = moduleByTitle.get("Payments")?.key;
  const accounts = records.filter(
    (record) =>
      record.moduleKey === accountKey &&
      record.status.toLowerCase() === "active" &&
      financeStationMatches(recordStationName(record), stationFilter),
  );
  const pendingPayments = records.filter(
    (record) =>
      record.moduleKey === paymentKey &&
      record.status.toLowerCase() === "recorded — unverified" &&
      (isMpesa
        ? record.fields.paymentMethod?.toLowerCase() === "m-pesa"
        : record.fields.paymentMethod?.toLowerCase() === "bank transfer"),
  );

  return (
    <>
      <div className="welcome-row page-title-row module-title-row finance-report-title-row">
        <div>
          <p className="eyebrow">Finance & Accounting / {module.title}</p>
          <h1>{module.title}</h1>
          <p className="page-intro">
            Review account setup and unverified payments before statement
            reconciliation.
          </p>
        </div>
        <div className="toolbar-actions">
          <FinanceStationFilter
            stations={stations}
            value={stationFilter}
            onChange={onStationChange}
          />
          <ExportMenu filename={module.key} />
        </div>
      </div>
      <section className="metrics-grid finance-three-metric-grid">
        <StatCard
          icon={Building2}
          tone="blue"
          tag="Setup"
          label={`Active ${isMpesa ? "M-Pesa" : "bank"} accounts`}
          value={accounts.length}
          unit="accounts"
          caption="Configured account references"
          href="#reconciliation-readiness"
        />
        <StatCard
          icon={Clock3}
          tone="orange"
          tag="Review"
          label="Unverified payments"
          value={pendingPayments.length}
          unit="payments"
          caption="Awaiting provider or statement verification"
          href="#reconciliation-readiness"
        />
        <StatCard
          icon={ShieldCheck}
          tone="purple"
          tag="Process"
          label="Statement import"
          value="Not available"
          caption="No statement-import or match workflow is configured"
          href="#reconciliation-readiness"
        />
      </section>
      <section className="panel full-table-panel" id="reconciliation-readiness">
        <div className="panel-heading">
          <div>
            <h2>Reconciliation prerequisites</h2>
            <p>
              Active account references are not live bank connections. This
              workspace has no statement import, matching, or reconciliation
              posting action.
            </p>
          </div>
        </div>
        <DataTable
          ariaLabel={`${module.title} account references`}
          tableClassName="shipment-table module-record-table"
        >
          <thead>
            <tr>
              <th>Account</th>
              <th>Reference</th>
              <th>Station</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((account) => (
              <tr key={account.id}>
                <td>
                  <strong>{account.name}</strong>
                  {!isMpesa && (
                    <span className="cell-caption">
                      {account.fields.bankName || ""}
                    </span>
                  )}
                </td>
                <td>
                  {isMpesa
                    ? account.reference
                    : `•••• ${account.reference.slice(-4)}`}
                </td>
                <td>{recordStationName(account) || "Network-wide"}</td>
                <td>
                  <StatusTag status={account.status} />
                </td>
              </tr>
            ))}
            {!accounts.length && (
              <tr>
                <td className="empty-row" colSpan={4}>
                  <TableEmptyState
                    icon={Building2}
                    title={`No active ${isMpesa ? "M-Pesa" : "bank"} account references`}
                    description={`Add an account reference in Finance → ${accountTitle} before configuring reconciliation.`}
                  />
                </td>
              </tr>
            )}
          </tbody>
        </DataTable>
      </section>
      <p className="cashflow-disclaimer">
        Unverified payments are shown for follow-up only; they are not
        reconciled or treated as provider-confirmed settlements.
      </p>
    </>
  );
}

type CustomerStatementLine = {
  id: string;
  date: string;
  reference: string;
  description: string;
  debit: number;
  credit: number;
};

function localDateValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function statementDate(value: string | undefined) {
  if (!value) return "";
  const isoDate = value.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  if (isoDate) return isoDate;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "" : localDateValue(parsed);
}

function statementAmount(record: ModuleRecord) {
  const amount = Number(record.amount || record.fields.amount || 0);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function statementPhone(value: string | undefined) {
  const digits = (value ?? "").replace(/\D/g, "");
  if (digits.length === 9) return `254${digits}`;
  if (digits.length === 10 && digits.startsWith("0"))
    return `254${digits.slice(1)}`;
  return digits;
}

function statementInvoiceMatchesCustomer(
  invoice: ModuleRecord,
  customer: ModuleRecord,
) {
  if (invoice.fields.customerId) {
    return invoice.fields.customerId === customer.id;
  }
  const invoiceEmail = (
    invoice.fields.customerEmail ||
    invoice.fields.senderEmail ||
    ""
  )
    .trim()
    .toLowerCase();
  const customerEmail = (customer.fields.email || "").trim().toLowerCase();
  const invoicePhone = statementPhone(
    invoice.fields.customerPhone || invoice.fields.senderPhone,
  );
  const customerPhone = statementPhone(customer.fields.phone);
  return Boolean(
    (invoiceEmail && customerEmail && invoiceEmail === customerEmail) ||
    (invoicePhone && customerPhone && invoicePhone === customerPhone),
  );
}

function csvCell(value: string | number) {
  const text = String(value);
  const safeText =
    typeof value === "string" && /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replaceAll('"', '""')}"`;
}

function exportRecordDetails(record: ModuleRecord) {
  const rows = [
    ["Field", "Value"],
    ["Name", record.name],
    ["Reference", record.reference],
    ["Status", record.status],
    ["Owner", record.owner],
    ["Location", record.location],
    ["Amount", record.amount],
    ["Notes", record.notes],
    ...Object.entries(record.fields),
  ];
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const href = URL.createObjectURL(
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = href;
  link.download = `${record.reference || record.name || "record"}-details.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function CustomerStatementsWorkspace({
  module,
  records,
}: {
  module: ModuleEntry;
  records: ModuleRecord[];
}) {
  const [customerId, setCustomerId] = useState("");
  const [today] = useState(() => localDateValue(new Date()));
  const [periodStart, setPeriodStart] = useState(() => {
    const now = new Date();
    return localDateValue(new Date(now.getFullYear(), now.getMonth(), 1));
  });
  const [periodEnd, setPeriodEnd] = useState(today);
  const [appliedPeriod, setAppliedPeriod] = useState<{
    customerId: string;
    start: string;
    end: string;
  } | null>(null);
  const [filterError, setFilterError] = useState("");

  const customerModuleKeys = new Set(
    ["All Customers", "Individual Customers", "Corporate Accounts"]
      .map((title) => moduleByTitle.get(title)?.key)
      .filter((key): key is string => Boolean(key)),
  );
  const customers = records
    .filter((record) => customerModuleKeys.has(record.moduleKey))
    .sort((left, right) => left.name.localeCompare(right.name));
  const customerOptions = customers.map((customer) => ({
    value: customer.id,
    label: customer.reference
      ? `${customer.name} · ${customer.reference}`
      : customer.name,
  }));
  const invoiceModuleKey = moduleByTitle.get("Invoices")?.key;
  const paymentModuleKey = moduleByTitle.get("Payments")?.key;
  const invoices = records.filter(
    (record) => record.moduleKey === invoiceModuleKey,
  );

  function generateStatement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAppliedPeriod(null);
    if (!customerId) {
      setFilterError("Select a customer account to generate a statement.");
      return;
    }
    if (!periodStart || !periodEnd) {
      setFilterError("Choose both a start date and an end date.");
      return;
    }
    if (periodStart > periodEnd) {
      setFilterError("The start date must be on or before the end date.");
      return;
    }
    setFilterError("");
    setAppliedPeriod({ customerId, start: periodStart, end: periodEnd });
  }

  const statement = useMemo(() => {
    if (!appliedPeriod) return null;
    const account = customers.find(
      (customer) => customer.id === appliedPeriod.customerId,
    );
    if (!account) return null;

    const accountInvoices = invoices.filter(
      (invoice) =>
        statementInvoiceMatchesCustomer(invoice, account) &&
        !["draft", "cancelled", "void"].includes(invoice.status.toLowerCase()),
    );
    const invoiceLines = accountInvoices.map((invoice) => ({
      id: invoice.id,
      date: statementDate(invoice.fields.issueDate || invoice.updatedAt),
      reference: invoice.reference || invoice.id,
      description: invoice.name,
      debit: statementAmount(invoice),
      credit: 0,
    }));
    const accountInvoiceIds = new Set(
      accountInvoices.map((invoice) => invoice.id),
    );
    const paymentLines = records
      .filter(
        (record) =>
          record.moduleKey === paymentModuleKey &&
          record.status.toLowerCase() === "verified" &&
          (record.fields.invoiceId
            ? accountInvoiceIds.has(record.fields.invoiceId)
            : record.fields.customerId === account.id),
      )
      .map((payment) => ({
        id: payment.id,
        date: statementDate(payment.fields.paymentDate || payment.updatedAt),
        reference: payment.reference || payment.id,
        description: payment.name,
        debit: 0,
        credit: statementAmount(payment),
      }));
    const allLines: CustomerStatementLine[] = [...invoiceLines, ...paymentLines]
      .filter((line) => line.debit > 0 || line.credit > 0)
      .sort(
        (left, right) =>
          left.date.localeCompare(right.date) ||
          right.debit - left.debit ||
          left.reference.localeCompare(right.reference),
      );
    const undatedCount = allLines.filter((line) => !line.date).length;
    const datedLines = allLines.filter((line) => Boolean(line.date));
    const openingBalance = datedLines
      .filter((line) => line.date < appliedPeriod.start)
      .reduce((balance, line) => balance + line.debit - line.credit, 0);
    const periodLines = datedLines.filter(
      (line) =>
        line.date >= appliedPeriod.start && line.date <= appliedPeriod.end,
    );
    const totalInvoiced = periodLines.reduce(
      (total, line) => total + line.debit,
      0,
    );
    const totalPaid = periodLines.reduce(
      (total, line) => total + line.credit,
      0,
    );
    let runningBalance = openingBalance;
    const transactions = periodLines.map((line) => {
      runningBalance += line.debit - line.credit;
      return { ...line, balance: runningBalance };
    });

    return {
      account,
      start: appliedPeriod.start,
      end: appliedPeriod.end,
      openingBalance,
      totalInvoiced,
      totalPaid,
      closingBalance: runningBalance,
      undatedCount,
      transactions,
    };
  }, [appliedPeriod, customers, invoices, paymentModuleKey, records]);

  function exportStatement() {
    if (!statement) return;
    const rows = [
      ["Customer statement", statement.account.name],
      ["Account reference", statement.account.reference || ""],
      ["Period", `${statement.start} to ${statement.end}`],
      ["Opening balance (KES)", statement.openingBalance],
      [
        "Date",
        "Reference",
        "Description",
        "Debit (KES)",
        "Credit (KES)",
        "Balance (KES)",
      ],
      ...statement.transactions.map((transaction) => [
        transaction.date,
        transaction.reference,
        transaction.description,
        transaction.debit,
        transaction.credit,
        transaction.balance,
      ]),
      [
        "",
        "",
        "Period totals",
        statement.totalInvoiced,
        statement.totalPaid,
        statement.closingBalance,
      ],
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const href = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = href;
    link.download = `${statement.account.reference || "customer"}-statement-${statement.end}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  return (
    <>
      <div className="welcome-row page-title-row module-title-row">
        <div>
          <p className="eyebrow">
            {module.groupTitle} / {module.title}
          </p>
          <h1>{module.title}</h1>
          <p className="page-intro">
            Generate an account statement from issued invoices and verified
            customer payments.
          </p>
        </div>
        {statement && (
          <ExportMenu
            filename={`${statement.account.reference || "customer"}-statement-${statement.end}`}
            onExportCSV={exportStatement}
          />
        )}
      </div>

      <section className="panel customer-statement-filter-panel">
        <div className="panel-heading">
          <div>
            <h2>Statement details</h2>
            <p>Select a customer and statement period.</p>
          </div>
        </div>
        <form
          className="customer-statement-filters"
          onSubmit={generateStatement}
        >
          <SearchableSelect
            className="customer-statement-customer"
            name="customer-statement-customer"
            label="Customer account"
            options={customerOptions}
            placeholder={
              customers.length ? "Select a customer" : "No customer accounts"
            }
            value={customerId}
            disabled={!customers.length}
            onChange={(value) => {
              setCustomerId(value);
              setAppliedPeriod(null);
              setFilterError("");
            }}
          />
          <label className="customer-statement-date">
            From date
            <input
              type="date"
              value={periodStart}
              max={periodEnd || undefined}
              onChange={(event) => {
                setPeriodStart(event.target.value);
                setAppliedPeriod(null);
              }}
            />
          </label>
          <label className="customer-statement-date">
            To date
            <input
              type="date"
              value={periodEnd}
              min={periodStart || undefined}
              onChange={(event) => {
                setPeriodEnd(event.target.value);
                setAppliedPeriod(null);
              }}
            />
          </label>
          <div className="customer-statement-actions">
            <button className="button button-primary" type="submit">
              <FileText size={15} /> Generate statement
            </button>
          </div>
        </form>
        {filterError && (
          <p className="form-message form-message-error" role="alert">
            {filterError}
          </p>
        )}
        {!customers.length && (
          <p className="customer-statement-hint">
            Add an individual or corporate customer account before generating a
            statement.
          </p>
        )}
      </section>

      {statement ? (
        <>
          <section className="customer-statement-account">
            <div>
              <span className="eyebrow">CUSTOMER ACCOUNT</span>
              <h2>{statement.account.name}</h2>
              <p>{statement.account.reference || "No account reference"}</p>
            </div>
            <div>
              <span>Statement period</span>
              <strong>
                {statement.start} — {statement.end}
              </strong>
            </div>
          </section>
          <section className="metrics-grid customer-statement-metrics">
            <StatCard
              icon={Clock3}
              tone="blue"
              tag="Opening"
              label="Opening balance"
              value={formatKenyanCurrency(statement.openingBalance)}
              unit=""
              caption="Balance before this period"
              href="#customer-statement-transactions"
            />
            <StatCard
              icon={FileText}
              tone="purple"
              tag="Invoices"
              label="Invoiced this period"
              value={formatKenyanCurrency(statement.totalInvoiced)}
              unit=""
              caption="Issued invoices"
              href="#customer-statement-transactions"
            />
            <StatCard
              icon={ShieldCheck}
              tone="green"
              tag="Payments"
              label="Paid this period"
              value={formatKenyanCurrency(statement.totalPaid)}
              unit=""
              caption="Verified payments"
              href="#customer-statement-transactions"
            />
            <StatCard
              icon={Package}
              tone="orange"
              tag="Closing"
              label="Closing balance"
              value={formatKenyanCurrency(statement.closingBalance)}
              unit=""
              caption="Balance at period end"
              href="#customer-statement-transactions"
            />
          </section>
          <section
            className="panel full-table-panel customer-statement-panel"
            id="customer-statement-transactions"
          >
            <div className="panel-heading">
              <div>
                <h2>Statement transactions</h2>
                <p>
                  Invoices and verified payments for the selected account and
                  period.
                </p>
              </div>
            </div>
            {statement.undatedCount > 0 && (
              <p className="customer-statement-hint" role="status">
                {statement.undatedCount} transaction
                {statement.undatedCount === 1 ? "" : "s"} without a valid date
                were excluded.
              </p>
            )}
            <DataTable
              ariaLabel="Customer statement transactions"
              tableClassName="shipment-table module-record-table"
            >
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Reference</th>
                  <th>Description</th>
                  <th>Debit</th>
                  <th>Credit</th>
                  <th>Balance</th>
                </tr>
              </thead>
              <tbody>
                {statement.transactions.map((transaction) => (
                  <tr key={transaction.id}>
                    <td>
                      {new Intl.DateTimeFormat("en-KE", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      }).format(new Date(`${transaction.date}T00:00:00`))}
                    </td>
                    <td>{transaction.reference}</td>
                    <td>{transaction.description}</td>
                    <td className="strong-cell">
                      {transaction.debit
                        ? formatKenyanCurrency(transaction.debit)
                        : "—"}
                    </td>
                    <td className="strong-cell">
                      {transaction.credit
                        ? formatKenyanCurrency(transaction.credit)
                        : "—"}
                    </td>
                    <td className="strong-cell">
                      {formatKenyanCurrency(transaction.balance)}
                    </td>
                  </tr>
                ))}
                {statement.transactions.length === 0 && (
                  <tr>
                    <td className="empty-row" colSpan={6}>
                      <TableEmptyState
                        icon={FileText}
                        title="No transactions in this period"
                        description="Choose a wider date range to include this customer's invoices and verified payments."
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </DataTable>
            <div className="customer-statement-total">
              <span>Closing balance</span>
              <strong>{formatKenyanCurrency(statement.closingBalance)}</strong>
            </div>
          </section>
        </>
      ) : (
        <section className="panel customer-statement-empty">
          <TableEmptyState
            icon={FileText}
            title={
              customerId
                ? "Generate your statement"
                : "Choose an account to begin"
            }
            description={
              customerId
                ? "Generate the statement to apply the selected account and date range."
                : "Select a customer and period, then generate a statement to review balances and transaction history."
            }
          />
        </section>
      )}
    </>
  );
}

function readOnlyModuleHelp(module: ModuleEntry) {
  if (module.groupKey === "integrations") {
    return "Manage shipment-read API keys here. Provider credentials and payment callbacks still require administrator-managed configuration in the server environment.";
  }
  if (module.groupKey === "administration") {
    return "User access, roles, security and system settings are managed through Workspace Settings and the platform administration tools. These controls are not represented as manual business records.";
  }
  if (module.title === "Document Repository") {
    return "The current workspace tracks document references in employee and workflow records. Secure file storage has not been configured, so this page does not accept file or document uploads.";
  }
  return "This page is generated from operational activity and is not a manual record-entry screen.";
}

export function descriptionFor(module: ModuleEntry) {
  const moduleDescriptions: Record<string, string> = {
    "HR Dashboard":
      "Review headcount, active departments and open workforce requests across the organization.",
    Drivers:
      "View employee profiles designated as drivers. Create driver profiles in People → Employees and assign them to vehicles in Fleet → Vehicles.",
    "Station Staff":
      "Review station assignments for existing employees. Maintain employee profiles and their work stations in People → Employees.",
    "Station Inventory":
      "Review station stock from inventory receipts, issues and transfers.",
    "Station Performance":
      "Review station operating activity and parcel volumes across the network.",
    "Customer Statements":
      "Generate customer statements with invoice activity, verified payments and account balances.",
    "Customer Communication History":
      "Review recorded customer enquiries and support cases.",
    "Fleet Overview":
      "Review vehicle availability, active drivers and fleet operating records.",
    "Fleet Performance":
      "Review fleet utilization, vehicle status and recorded operating costs.",
    "Sales Overview":
      "Review quotations, invoices, payments and customer billing activity.",
    "Financial Overview":
      "Review settled shipment revenue and recorded operating expenses across all stations or one station.",
    "Revenue Reports":
      "Review paid shipment revenue by station, waybill and payment source.",
    "General Ledger":
      "Review accounting activity recorded in journal drafts and finance workflows.",
    Income: "Review income entries recorded in the finance workspace.",
    Expenses:
      "Review operating expense entries recorded in the finance workspace.",
    "Accounts Receivable": "Review customer invoices and outstanding balances.",
    "Accounts Payable": "Review supplier invoices and payment status.",
    "Bank Reconciliation":
      "Reconciliation requires bank statement imports and a configured bank connection.",
    "M-Pesa Reconciliation":
      "Reconciliation requires provider statements or callbacks from a configured M-Pesa integration.",
    "Financial Statements":
      "Financial statements are generated from posted and reconciled accounting data.",
    "Procurement Overview":
      "Review supplier activity, requisitions, purchase orders and received goods.",
    "Purchase Approvals":
      "Review requisitions and purchase orders awaiting authorization.",
    "Procurement Reports":
      "Review supplier and purchasing activity recorded in the procurement workspace.",
    "Inventory Overview":
      "Review product records, warehouse locations and recorded stock movements.",
    "Station Stock": "Review stock records by product and warehouse.",
    "Reorder Management":
      "Review products that have reached their configured reorder level.",
    "Payroll Overview":
      "Review payroll setup and processing records for the organization.",
    "Payroll Approvals": "Review payroll batches awaiting authorization.",
    Payslips: "View payslip records generated from processed payroll periods.",
    "Payroll History":
      "Review completed payroll periods and their processing status.",
    "Payroll Reports":
      "Review payroll processing and statutory deduction summaries.",
    "Document Repository":
      "Review document references attached to employee and workflow records.",
    "Activity History":
      "Review recent activity recorded in workspace workflows.",
    "Operational Reports":
      "Review shipment and station activity from the operational workspace.",
    "Shipment Reports": "Review shipment volumes, routes and status changes.",
    "Delivery Reports": "Review delivery assignments and recipient handovers.",
    "Station Reports":
      "Review parcel and staff activity across pickup stations.",
    "Customer Reports":
      "Review customer accounts, enquiries and service cases.",
    "Fleet Reports":
      "Review registered vehicles, assignments and operating costs.",
    "Financial Reports":
      "Review recorded income, expenses and accounting activity.",
    "Sales Reports":
      "Review quotations, invoices and recorded customer payments.",
    "Inventory Reports":
      "Review products, warehouses and recorded stock movements.",
    "HR Reports": "Review employee profiles and workforce workflow records.",
    "Audit Reports":
      "Audit events are recorded by protected workspace operations and are not entered manually.",
    "Custom Report Builder":
      "Use the report exports on each workspace page to download its current filtered records.",
    "Integration Overview":
      "Review integration readiness. Provider secrets and callbacks are managed outside workspace records.",
    "API Management":
      "Create and revoke tenant-scoped API keys for read-only shipment lookup. Each key secret is shown once.",
    Users:
      "Manage user invitations and station assignments in Workspace Settings → Team & access.",
    "Teams & Departments":
      "Manage employee departments in People → Departments and workspace access in Workspace Settings.",
    "Roles & Permissions":
      "Review the role preset assigned to the signed-in user.",
    "Access Control":
      "Access is enforced by workspace role permissions and authorization controls.",
    "Approval Policies":
      "Approval workflows are enforced by configured business rules and role permissions.",
    "Audit Logs":
      "Protected changes are audited by the server; audit events are not created manually.",
    "Login History":
      "Sign-in events are recorded by the authentication service.",
    "Security Settings":
      "Workspace authentication and access policies are managed by the organization administrator.",
    "Notification Settings":
      "Configure notification channels in Workspace Settings → Notifications.",
    "System Configuration":
      "System-level integrations and environment values are managed by the platform administrator.",
    "Backup & Recovery":
      "Backup and restore operations are controlled by platform infrastructure.",
    "System Monitoring":
      "Service health and infrastructure metrics are maintained by the platform.",
    Employees:
      "Manage employee profiles, work assignments and access to the driver platform.",
    Departments:
      "Organize teams and keep the department directory used by employee records up to date.",
    "Positions & Job Titles":
      "Define the roles and job titles available across the organization.",
    "Employee Contracts":
      "Track employee contract terms, start and end dates, and current status.",
    Onboarding:
      "Coordinate new-hire checklists, start dates and onboarding progress.",
    Attendance: "Review and record employee attendance and working hours.",
    "Shifts & Scheduling":
      "Plan staff coverage and track shifts by station and time period.",
    "Leave Management":
      "Manage employee leave requests, date ranges and approval outcomes.",
    Overtime: "Record additional employee hours and track approval status.",
    "Employee Loans & Advances":
      "Track employee loans and advances alongside repayment progress.",
    "Performance Management":
      "Document performance reviews, outcomes and follow-up actions.",
    "Disciplinary Records":
      "Maintain confidential incident records and documented outcomes.",
    "Employee Documents": "Track staff document references and expiry dates.",
    "Staff Transfers":
      "Manage employee moves between stations, departments or roles.",
    "Employee Exit Management":
      "Coordinate employee offboarding, final dates and clearance progress.",
  };
  const groupDescription: Record<string, string> = {
    workspace:
      "Review operational performance and business activity across the Neno network.",
    "courier-operations":
      "Coordinate parcel custody, transport activity and delivery operations.",
    "station-management":
      "Manage station activity, staff, collections and reconciliation.",
    "customers-crm":
      "Organise customer relationships, service enquiries and account records.",
    "fleet-transport":
      "Manage registered vehicles, driver assignments, maintenance and operating costs.",
    "sales-billing":
      "Manage commercial service records, billing workflows and customer balances.",
    "finance-accounting":
      "Organize finance records and references for accounting workflows.",
    procurement: "Manage purchasing, approvals and supplier records.",
    "inventory-assets":
      "Track stock movements, station inventory and company assets.",
    "human-resources":
      "Maintain employee, attendance, leave and HR workflow records.",
    payroll: "Organise payroll preparation, approvals and statutory settings.",
    "documents-workflows":
      "Manage internal tasks, approvals and document references.",
    "reports-analytics":
      "Build a filterable view of business records and export the current result set.",
    integrations:
      "Manage scoped shipment API keys and review provider setup prerequisites. Provider credentials remain server-managed.",
    administration:
      "Maintain administration records and configuration references.",
  };
  if (moduleDescriptions[module.title]) return moduleDescriptions[module.title];
  if (module.title === "Journal Entries")
    return "Record a balanced journal draft with a traceable source reference.";
  if (module.title === "All Stations")
    return "Manage station locations, supervisors, operating status and performance.";
  if (module.title === "Purchase Orders")
    return "Manage purchase commitments with supplier and source references.";
  if (module.groupKey === "workspace")
    return "Review operational performance and business activity across the organization.";
  return (
    groupDescription[module.groupKey] ??
    "Manage business records for this workspace module."
  );
}

type IntegrationApiKey = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  status: "active" | "revoked";
  createdAt: string;
  lastUsedAt: string | null;
};

function IntegrationReadiness({ canManage }: { canManage: boolean }) {
  const [keys, setKeys] = useState<IntegrationApiKey[]>([]);
  const [keyName, setKeyName] = useState("");
  const [newKey, setNewKey] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const providerRequirements = [
    ["M-Pesa", "Approved Daraja account, server-held credentials, callback URL, and verified payment callbacks."],
    ["Bulk SMS", "SMS provider account, sender identity, credentials, and delivery callback setup where supported."],
    ["Email", "Approved sender domain and configured SMTP or email-service credentials."],
    ["WhatsApp", "Approved business account, message templates, and configured provider access."],
    ["Scanners & devices", "Compatible barcode scanner or supported mobile device, plus a tested station scan workflow."],
  ];

  const loadKeys = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/tenant/integrations/api-keys");
      const payload = await response.json() as { keys?: IntegrationApiKey[]; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not load API keys.");
      setKeys(payload.keys ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load API keys.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  const createKey = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNewKey("");
    try {
      const response = await fetch("/api/tenant/integrations/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: keyName }),
      });
      const payload = await response.json() as { id?: string; name?: string; key?: string; prefix?: string; error?: string };
      if (!response.ok || !payload.key || !payload.id || !payload.name || !payload.prefix) {
        throw new Error(payload.error ?? "Could not create an API key.");
      }
      setNewKey(payload.key);
      setKeyName("");
      await loadKeys();
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Could not create an API key.");
    } finally {
      setSaving(false);
    }
  };

  const revokeKey = async (id: string) => {
    setError("");
    try {
      const response = await fetch(`/api/tenant/integrations/api-keys?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not revoke the API key.");
      await loadKeys();
    } catch (revokeError) {
      setError(revokeError instanceof Error ? revokeError.message : "Could not revoke the API key.");
    }
  };

  return (
    <section className="panel integration-readiness">
      <div className="panel-heading">
        <div>
          <h2>API access and provider setup</h2>
          <p>
            Create restricted API keys for shipment lookups. Payment, SMS, email,
            WhatsApp, and device-provider credentials remain administrator-managed.
          </p>
        </div>
        <KeyRound size={18} />
      </div>
      {canManage && <form className="integration-key-form" onSubmit={(event) => void createKey(event)}>
        <label htmlFor="integration-key-name">New shipment read key</label>
        <div>
          <input id="integration-key-name" value={keyName} onChange={(event) => setKeyName(event.target.value)} maxLength={80} required placeholder="e.g. Warehouse sync" />
          <button className="button button-primary" type="submit" disabled={saving}>{saving ? "Creating…" : "Create API key"}</button>
        </div>
      </form>}
      {newKey && <div className="integration-key-created" role="status">
        <strong>Copy this key now. It will not be shown again.</strong>
        <code>{newKey}</code>
        <button className="text-button" type="button" onClick={() => void navigator.clipboard.writeText(newKey)}>Copy key</button>
      </div>}
      {error && <p className="integration-key-error" role="alert">{error}</p>}
      {loading ? <p className="integration-safety-note">Loading API keys…</p> : (
        <ul className="integration-key-list">
          {keys.map((key) => <li key={key.id}>
            <div><strong>{key.name}</strong><small>{key.prefix}… · {key.scopes.join(", ")} · {key.status}</small></div>
            {key.status === "active" && canManage && <button className="text-button" type="button" onClick={() => void revokeKey(key.id)}>Revoke</button>}
          </li>)}
          {keys.length === 0 && <li className="integration-safety-note">No API keys created yet.</li>}
        </ul>
      )}
      <div className="integration-provider-setup">
        <h3>Provider setup prerequisites</h3>
        <p>These services are not configured by creating an API key. An administrator must supply provider access and complete environment-specific setup.</p>
        <ul className="integration-provider-grid">
          {providerRequirements.map(([name, requirement]) => <li key={name}>
            <strong>{name}</strong>
            <small>{requirement}</small>
            <span>Administrator setup required</span>
          </li>)}
        </ul>
      </div>
      <p className="integration-safety-note">
        Keys can only read shipment status and scan history, are shown once, and
        can be revoked here. Provider credentials are never stored in workspace
        records; verify payment callbacks before treating a payment as confirmed.
      </p>
    </section>
  );
}

function JournalGuidance() {
  return (
    <section className="panel journal-guidance">
      <div className="journal-guidance-icon">
        <ShieldCheck size={17} />
      </div>
      <div>
        <strong>Journal draft validation</strong>
        <p>
          The form checks equal, positive debit and credit totals and requires a
          source reference. This module stores drafts; it does not post to a
          general ledger.
        </p>
      </div>
    </section>
  );
}

function RecordForm({
  module,
  fields,
  record,
  employees,
  driverEmployees,
  departments,
  positions,
  relatedRecords,
  shipments,
  stations,
  defaultStationName,
  canManagePermissions,
  isSubmitting,
  error,
  onClose,
  onSubmit,
}: {
  module: ModuleEntry;
  fields: ReturnType<typeof getRecordFields>;
  record: ModuleRecord | null;
  employees: ModuleRecord[];
  driverEmployees: ModuleRecord[];
  departments: ModuleRecord[];
  positions: ModuleRecord[];
  relatedRecords: ModuleRecord[];
  shipments: Shipment[];
  stations: KenyaStation[];
  defaultStationName?: string;
  canManagePermissions: boolean;
  isSubmitting: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}) {
  const isEmployee = module.title === "Employees";
  const isVehicleAssignment = module.title === "Vehicle Assignments";
  const showSubmissionOverlay = isEmployee || isVehicleAssignment;
  const formCopy = getRecordFormCopy(module);
  const existingPhone = String(record?.fields.phone ?? "");
  const parsedExistingPhone = isEmployee
    ? parsePhoneNumberFromString(existingPhone, "KE")
    : undefined;
  const phoneCountry = parsedExistingPhone?.country ?? "KE";
  const phoneNumber = parsedExistingPhone?.nationalNumber ?? existingPhone;
  const currentDepartment = String(record?.fields.department ?? "").trim();
  const departmentOptions = departments
    .filter(
      (department) =>
        department.status.toLowerCase() === "active" ||
        department.name === currentDepartment,
    )
    .map((department) => ({
      value: department.name,
      label: department.name,
      disabled: false,
    }));
  if (
    currentDepartment &&
    !departmentOptions.some((option) => option.value === currentDepartment)
  ) {
    departmentOptions.push({
      value: currentDepartment,
      label: `${currentDepartment} · current`,
      disabled: false,
    });
  }
  const currentStation = canonicalStationLocation(String(
    record?.location || record?.fields.location || "",
  ).trim());
  const initialWorkLocation = currentStation
    || canonicalStationLocation(defaultStationName || "")
    || "HQ";
  const stationOptions = [
    ...(isEmployee
      ? [{ value: "HQ", label: "Headquarters / HQ · network-wide", disabled: false }]
      : []),
    ...stations
      .filter((station) => !isEmployee || ![
        "hq",
        "headquarters",
        "headquarters / hq",
        "network-wide",
      ].includes(station.name.trim().toLowerCase()))
      .map((station) => ({
        value: station.name,
        label: `${station.name}${station.location ? ` · ${station.location}` : ""}${station.status === "Open" ? "" : ` · ${station.status}`}`,
        disabled: station.status === "Closed" && station.name !== currentStation,
      })),
  ];
  if (
    currentStation &&
    !stationOptions.some((option) => option.value === currentStation)
  ) {
    stationOptions.push({
      value: currentStation,
      label: `${currentStation} · current`,
      disabled: false,
    });
  }
  const [selectedDepartment, setSelectedDepartment] =
    useState(currentDepartment);
  const [selectedRole, setSelectedRole] = useState(
    String(record?.fields.accessRole || "viewer"),
  );
  const [selectedWorkLocation, setSelectedWorkLocation] = useState(initialWorkLocation);
  const [employeePermissions, setEmployeePermissions] = useState(
    permissionsForWorkLocation(
      parseEmployeePermissions(record?.fields.accessPermissions, String(record?.fields.accessRole || "viewer")),
      initialWorkLocation,
    ),
  );
  const [permissionSearch, setPermissionSearch] = useState("");
  useEffect(() => {
    const role = String(record?.fields.accessRole || "viewer");
    setSelectedRole(role);
    const location = currentStation
      || canonicalStationLocation(defaultStationName || "")
      || "HQ";
    setSelectedWorkLocation(location);
    setEmployeePermissions(permissionsForWorkLocation(
      parseEmployeePermissions(record?.fields.accessPermissions, role),
      location,
    ));
  }, [record?.id, record?.fields.accessPermissions, record?.fields.accessRole, currentStation, defaultStationName]);
  useEffect(() => {
    setPermissionSearch("");
  }, [module.key, record?.id]);
  const platformAccessDefault = record
    ? record.fields.platformAccess === "true"
    : true;
  const [platformAccessEnabled, setPlatformAccessEnabled] = useState(
    platformAccessDefault,
  );
  useEffect(() => {
    setPlatformAccessEnabled(platformAccessDefault);
  }, [platformAccessDefault, record?.id]);
  const showPermissionEditor =
    isEmployee && canManagePermissions && platformAccessEnabled && selectedRole !== "admin";
  const permissionSearchTerm = permissionSearch.trim().toLowerCase();
  const scopedPermissionResources = tenantResourceCatalog.flatMap((resource) => {
    const actions = tenantResourceActionsForScope(
      resource.key,
      !isHeadquartersLocation(selectedWorkLocation),
    );
    return actions.length > 0 ? [{ ...resource, actions }] : [];
  });
  const matchingPermissionResources = scopedPermissionResources.filter((resource) => {
    if (!permissionSearchTerm) return true;
    const groupTitle = moduleGroups.find((group) => group.key === resource.groupKey)?.title ?? "";
    return `${resource.title} ${resource.key} ${groupTitle} ${resource.actions.join(" ")}`
      .toLowerCase()
      .includes(permissionSearchTerm);
  });
  const statuses = Array.from(
    new Set([...getModuleStatuses(module), ...(record ? [record.status] : [])]),
  );
  const relatedModulesByField: Partial<
    Record<ModuleFormField["type"], string[]>
  > = {
    "customer-select": [
      "All Customers",
      "Individual Customers",
      "Corporate Accounts",
    ],
    "supplier-select": ["Suppliers"],
    "vehicle-select": ["Vehicles"],
    "product-select": ["Products & Items"],
    "warehouse-select": ["Warehouses"],
    "purchase-order-select": ["Purchase Orders"],
    "requisition-select": ["Purchase Requisitions"],
    "invoice-select": ["Invoices"],
    "account-select": ["Chart of Accounts"],
    "category-select": ["Categories"],
    "asset-select": ["Asset Register"],
  };
  const relationshipTypes = new Set<ModuleFormField["type"]>([
    "employee-select",
    "staff-select",
    "department-select",
    "station-select",
    "position-select",
    "customer-select",
    "supplier-select",
    "vehicle-select",
    "product-select",
    "warehouse-select",
    "shipment-select",
    "purchase-order-select",
    "requisition-select",
    "invoice-select",
    "account-select",
    "category-select",
    "asset-select",
  ]);
  function relationshipOptions(field: ModuleFormField, value: string) {
    let options: Array<{ value: string; label: string; disabled?: boolean }> =
      [];
    if (field.type === "employee-select") {
      options = driverEmployees.map((employee) => ({
        value: employee.id,
        label: `${employee.name} · ${employee.fields.phone}`,
      }));
      const currentDriver = relatedRecords.find(
        (employee) =>
          employee.id === value &&
          moduleByKey.get(employee.moduleKey)?.title === "Employees" &&
          employee.fields.department?.trim().toLowerCase() === "driver",
      );
      if (currentDriver && !options.some((option) => option.value === value)) {
        options.push({ value, label: `${currentDriver.name} · current` });
      }
    } else if (field.type === "staff-select") {
      options = employees
        .filter(
          (employee) =>
            employee.status.toLowerCase() !== "inactive" ||
            employee.id === value,
        )
        .map((employee) => ({
          value: employee.id,
          label: employee.name,
        }));
    } else if (field.type === "department-select") {
      const useIds = field.key.endsWith("Id");
      options = departments
        .filter(
          (department) =>
            department.status.toLowerCase() === "active" ||
            department.name === value ||
            department.id === value,
        )
        .map((department) => ({
          value: useIds ? department.id : department.name,
          label: department.name,
        }));
    } else if (field.type === "station-select") {
      options = stations
        .filter(
          (station) => station.status !== "Closed" || station.name === value,
        )
        .map((station) => ({
          value: station.name,
          label: `${station.name}${station.location ? ` · ${station.location}` : ""}${station.status === "Open" ? "" : ` · ${station.status}`}`,
        }));
    } else if (field.type === "position-select") {
      const useIds = field.key.endsWith("Id");
      options = positions
        .filter(
          (position) =>
            position.status.toLowerCase() === "active" ||
            position.name === value ||
            position.id === value,
        )
        .map((position) => ({
          value: useIds ? position.id : position.name,
          label: position.name,
        }));
    } else if (field.type === "shipment-select") {
      options = shipments.map((shipment) => ({
        value: shipment.id,
        label: `${shipment.id} · ${shipment.from} → ${shipment.to}`,
      }));
    } else {
      const sourceTitles =
        field.type === "invoice-select" && module.title === "Supplier Payments"
          ? ["Supplier Invoices"]
          : (relatedModulesByField[field.type] ?? []);
      const unavailableStatuses = [
        "inactive",
        "closed",
        "retired",
        "discontinued",
        "disposed",
        "lost",
        "archived",
      ];
      options = relatedRecords
        .filter(
          (item) =>
            sourceTitles.includes(
              moduleByKey.get(item.moduleKey)?.title ?? "",
            ) &&
            (!unavailableStatuses.includes(item.status.toLowerCase()) ||
              item.id === value) &&
            (module.title !== "Vehicle Assignments" ||
              field.type !== "vehicle-select" ||
              item.status.toLowerCase() === "active" ||
              item.id === value) &&
            (field.type !== "account-select" || item.id !== record?.id),
        )
        .map((item) => ({
          value: item.id,
          label: item.reference
            ? `${item.name} · ${item.reference}`
            : item.name,
        }));
    }
    return options;
  }

  const missingRequiredOptions = fields.filter(
    (field) =>
      field.required &&
      relationshipTypes.has(field.type) &&
      relationshipOptions(field, String(record?.fields[field.key] ?? ""))
        .length === 0,
  );
  const formErrorRef = useRef<HTMLDivElement | null>(null);
  const missingRequiredOptionsRef = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => {
    const message = error
      ? formErrorRef.current
      : missingRequiredOptions.length > 0
        ? missingRequiredOptionsRef.current
        : null;
    message?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [error, missingRequiredOptions.length]);

  return (
    <ModalShell
      titleId="module-form-title"
      eyebrow={module.groupTitle}
      title={record ? formCopy.editTitle : formCopy.createTitle}
      description={formCopy.description}
      onClose={onClose}
      closeLabel="Close form"
      closeDisabled={isSubmitting}
      className={
        isVehicleAssignment
          ? "vehicle-assignment-modal"
          : isEmployee
            ? "employee-record-modal"
            : ""
      }
      bodyClassName={
        isEmployee
          ? "employee-record-shell-body"
          : isVehicleAssignment
            ? "vehicle-assignment-form-body"
            : "module-record-form-body"
      }
      footerClassName={isEmployee ? "employee-record-footer" : ""}
      footer={
        <div className="modal-actions">
          <button
            type="button"
            className="button button-outline"
            disabled={isSubmitting}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="button button-primary"
            type="submit"
            form="module-record-form"
            disabled={isSubmitting || missingRequiredOptions.length > 0}
          >
            {isSubmitting
              ? isVehicleAssignment
                ? "Assigning vehicle…"
                : `Saving ${isEmployee ? "employee" : "details"}…`
              : record
                ? formCopy.editAction
                : formCopy.createAction}{" "}
            <ArrowRight size={14} />
          </button>
        </div>
      }
      overlay={
        showSubmissionOverlay && isSubmitting ? (
          <div
            className="shipment-submission-overlay"
            role="status"
            aria-live="polite"
          >
            <div className="shipment-submission-message">
              <span
                className="shipment-submission-spinner"
                aria-hidden="true"
              />
              <strong>
                {isVehicleAssignment
                  ? record
                    ? "Updating vehicle assignment"
                    : "Assigning vehicle"
                  : record
                    ? "Saving employee details"
                    : "Adding employee"}
              </strong>
              <span>
                {isVehicleAssignment
                  ? "Saving the driver and vehicle assignment. Please wait."
                  : "Saving employee details to your organization. Please wait."}
              </span>
            </div>
          </div>
        ) : undefined
      }
    >
      <form
        id="module-record-form"
        className={
          isEmployee
            ? `employee-record-form employee-form-layout${showPermissionEditor ? " employee-form-layout-with-permissions" : ""}`
            : undefined
        }
        onSubmit={onSubmit}
      >
        <div className={isEmployee ? "employee-form-scroll" : undefined}>
          <div className="form-grid module-form-grid">
            {fields.map((field) => {
              const value =
                field.key === "status"
                  ? record?.status
                  : (record?.fields[field.key] ??
                    (field.key === "name"
                      ? record?.name
                      : field.key === "reference"
                        ? record?.reference
                        : field.key === "owner"
                          ? record?.owner
                          : field.key === "location"
                            ? record
                              ? record.location
                              : defaultStationName
                            : field.key === "status"
                              ? record?.status
                              : field.key === "notes"
                                ? record?.notes
                                : field.key === "amount"
                                  ? record?.amount
                                  : ""));
              if (isEmployee && field.key === "accessRole" && !platformAccessEnabled) {
                return null;
              }
              if (isEmployee && field.key === "platformAccess") {
                return (
                  <div className="employee-platform-access-toggle" key={field.key}>
                    <input type="hidden" name={field.key} value="false" />
                    <label className="employee-platform-access-control">
                      <span className="employee-platform-access-copy">
                        <strong id="employee-platform-access-label">Platform access</strong>
                        <small id="employee-platform-access-description">
                          Invite this employee to Cargo360. Enabled users count as billable seats.
                        </small>
                      </span>
                      <span className="employee-platform-switch">
                      <input
                        type="checkbox"
                        name={field.key}
                        value="true"
                        role="switch"
                        aria-labelledby="employee-platform-access-label"
                        aria-describedby="employee-platform-access-description"
                        aria-checked={platformAccessEnabled}
                        checked={platformAccessEnabled}
                        onChange={(event) => setPlatformAccessEnabled(event.target.checked)}
                      />
                        <span className="employee-platform-switch-track" aria-hidden="true" />
                      </span>
                    </label>
                  </div>
                );
              }
              if (isEmployee && field.key === "department") {
                return (
                  <div className="employee-department-field" key={field.key}>
                    <div className="employee-form-label-row">
                      <span>{field.label}</span>
                    </div>
                    <SearchableSelect
                      className="employee-form-select"
                      hideLabel
                      label={field.label}
                      name={field.key}
                      onChange={setSelectedDepartment}
                      options={departmentOptions}
                      placeholder={
                        departmentOptions.some((option) => !option.disabled)
                          ? "Select department"
                          : "Manage departments first"
                      }
                      required={field.required}
                      value={selectedDepartment}
                    />
                  </div>
                );
              }
              if (isEmployee && field.key === "location") {
                return (
                  <SearchableSelect
                    key={field.key}
                    className="employee-form-select"
                    label={field.label}
                    name={field.key}
                    defaultValue={canonicalStationLocation(String(value ?? ""))}
                    onChange={(location) => {
                      setSelectedWorkLocation(location);
                      setEmployeePermissions((current) =>
                        permissionsForWorkLocation(current, location),
                      );
                    }}
                    options={stationOptions}
                    placeholder={
                      stationOptions.some((option) => !option.disabled)
                        ? "Select work station"
                        : "Add an open station first"
                    }
                    required={field.required}
                  />
                );
              }
              if (isEmployee && field.key === "phone") {
                return (
                  <div
                    className="phone-number-field employee-phone-field"
                    key={field.key}
                  >
                    <label htmlFor="employee-phone-number">{field.label}</label>
                    <div className="phone-number-controls">
                      <SearchableSelect
                        className="phone-country-select"
                        defaultValue={phoneCountry}
                        hideLabel
                        label="Employee phone country"
                        name="phoneCountry"
                        options={phoneCountryOptions}
                        placeholder="+254"
                        required
                      />
                      <input
                        autoComplete="tel-national"
                        id="employee-phone-number"
                        inputMode="tel"
                        name={field.key}
                        placeholder="e.g. 712 345 678"
                        required={field.required}
                        type="tel"
                        defaultValue={phoneNumber}
                      />
                    </div>
                  </div>
                );
              }
              if (field.type === "select") {
                if (isEmployee && field.key === "accessRole") {
                  const atHeadquarters = isHeadquartersLocation(selectedWorkLocation);
                  return (
                    <div className="employee-access-role-field" key={field.key}>
                      <SearchableSelect
                        label="Workspace role"
                        name={field.key}
                        value={selectedRole}
                        onChange={(role) => {
                          setSelectedRole(role);
                          setEmployeePermissions(permissionsForWorkLocation(
                            employeePermissionPreset(role),
                            selectedWorkLocation,
                          ));
                        }}
                        required={platformAccessEnabled}
                        options={(field.options ?? [])
                          .filter((role) => role !== "super_admin")
                          .map((role) => ({
                            value: role,
                            label: role === "admin"
                              ? (atHeadquarters ? "Organization Admin" : "Station Admin")
                              : role.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
                          }))}
                      />
                      {selectedRole === "admin" && platformAccessEnabled && (
                        <p className="form-field-hint">
                          {atHeadquarters
                            ? "Organization Admin · access across all stations."
                            : "Station Admin · full operations access restricted to the selected station."}
                        </p>
                      )}
                    </div>
                  );
                }
                return (
                  <SearchableSelect
                    key={field.key}
                    label={field.label}
                    name={field.key}
                    defaultValue={String(
                      value || (field.key === "accessRole"
                        ? "viewer"
                        : module.title === "Employees"
                          ? "Active"
                          : (field.options?.[0] ?? statuses[0] ?? "Draft")),
                    )}
                    required={field.key === "accessRole" ? platformAccessEnabled : field.required}
                    options={(field.options ?? statuses).map((status) => ({
                      value: status,
                      label: field.key === "accessRole"
                        ? status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
                        : status,
                    }))}
                  />
                );
              }
              if (relationshipTypes.has(field.type)) {
                const options = relationshipOptions(field, String(value ?? ""));
                const emptyDependencyPlaceholders: Partial<
                  Record<ModuleFormField["type"], string>
                > = {
                  "employee-select":
                    "Add an active employee in the Driver department first",
                  "staff-select": "Add an employee first",
                  "department-select": "Add a department first",
                  "station-select": "Add an open station first",
                  "position-select": "Add a position first",
                  "customer-select": "Add a customer first",
                  "supplier-select": "Add a supplier first",
                  "vehicle-select": "Add a vehicle first",
                  "product-select": "Add an inventory item first",
                  "warehouse-select": "Add a warehouse first",
                  "shipment-select": "No shipments are available",
                  "purchase-order-select": "Add a purchase order first",
                  "requisition-select": "Add a purchase requisition first",
                  "invoice-select": "Add an invoice first",
                  "account-select": "Add a ledger account first",
                  "category-select": "Add a category first",
                  "asset-select": "Register an asset first",
                };
                const placeholders: Partial<
                  Record<ModuleFormField["type"], string>
                > = {
                  "employee-select": "Select a driver",
                  "staff-select": "Select an employee",
                  "department-select": "Select a department",
                  "station-select": "Select a station",
                  "position-select": "Select a job title",
                  "customer-select": "Select a customer account",
                  "supplier-select": "Select a supplier",
                  "vehicle-select": "Select a vehicle",
                  "product-select": "Select a product",
                  "warehouse-select": "Select a warehouse",
                  "shipment-select": "Select a shipment",
                  "purchase-order-select": "Select a purchase order",
                  "requisition-select": "Select a requisition",
                  "invoice-select": "Select an invoice",
                  "account-select": "Select an account",
                  "category-select": "Select a category",
                  "asset-select": "Select an asset",
                };
                return (
                  <SearchableSelect
                    key={field.key}
                    label={field.label}
                    name={field.key}
                    defaultValue={String(value ?? "")}
                    options={options}
                    placeholder={
                      options.length
                        ? (placeholders[field.type] ??
                          `Select ${field.label.toLowerCase()}`)
                        : (emptyDependencyPlaceholders[field.type] ??
                          `Add ${field.label.toLowerCase()} first`)
                    }
                    required={field.required}
                  />
                );
              }
              const employeePlaceholder: Record<string, string> = {
                name: "e.g. Amina Wanjiku",
                reference: "e.g. EMP-001",
                jobTitle: "e.g. Courier driver",
                email: "name@nenocourier.co.ke",
                notes: "Add relevant employee notes",
              };
              const placeholder =
                field.placeholder ??
                employeePlaceholder[field.key] ??
                (field.type === "number"
                  ? "0"
                  : ["text", "email", "tel"].includes(field.type)
                    ? `Enter ${field.label.toLowerCase()}`
                    : undefined);
              return (
                <label
                  className={field.type === "textarea" ? "full-field" : ""}
                  key={field.key}
                >
                  {field.label}
                  {field.type === "textarea" ? (
                    <textarea
                      name={field.key}
                      defaultValue={String(value ?? "")}
                      placeholder={placeholder}
                      required={field.required}
                      rows={3}
                    />
                  ) : (
                    <input
                      name={field.key}
                      type={field.type}
                      defaultValue={String(value ?? "")}
                      placeholder={placeholder}
                      required={field.required}
                      min={field.type === "number" ? "0" : undefined}
                      step={field.type === "number" ? "0.01" : undefined}
                    />
                  )}
                </label>
              );
            })}
          </div>
          {missingRequiredOptions.length > 0 && (
            <p
              className="form-message form-message-error"
              ref={missingRequiredOptionsRef}
              role="status"
            >
              Add the required linked records before saving:{" "}
              {Array.from(
                new Set(missingRequiredOptions.map((field) => field.label)),
              ).join(", ")}
              .
            </p>
          )}
          {error && (
            <div className="form-error" ref={formErrorRef} role="alert" tabIndex={-1}>
              {error}
            </div>
          )}
        </div>
        {showPermissionEditor && (
          <section className="employee-resource-permissions" aria-label="Resource and action permissions">
            <input
              type="hidden"
              name="accessPermissions"
              value={JSON.stringify(employeePermissions)}
            />
            <div>
              <h3>Page and action access</h3>
              <p>HQ employees can be assigned any resource. Station employees see only station-safe resources, and unavailable actions are removed when their location changes.</p>
            </div>
            <label className="employee-resource-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                aria-label="Search modules, features, and actions"
                onChange={(event) => setPermissionSearch(event.target.value)}
                placeholder="Search modules, features, or actions"
                value={permissionSearch}
              />
            </label>
            <p className="employee-resource-search-count" aria-live="polite">
              {matchingPermissionResources.length}{" "}
              {matchingPermissionResources.length === 1 ? "resource" : "resources"}
              {permissionSearchTerm ? " found" : " available"}
            </p>
            {matchingPermissionResources.length === 0 ? (
              <p className="employee-resource-empty">No modules or actions match that search.</p>
            ) : (
              moduleGroups.map((group) => {
                const groupModules = matchingPermissionResources.filter((item) => item.groupKey === group.key);
                if (groupModules.length === 0) return null;
                const totalActions = groupModules.reduce(
                  (count, resource) => count + resource.actions.length,
                  0,
                );
                const selectedActions = groupModules.reduce(
                  (count, resource) => count + resource.actions.filter(
                    (action) => employeePermissions[resource.key]?.includes(action),
                  ).length,
                  0,
                );
                const allActionsSelected = totalActions > 0 && selectedActions === totalActions;
                const someActionsSelected = selectedActions > 0 && !allActionsSelected;
                return (
                  <details key={group.key} open={permissionSearchTerm ? true : undefined}>
                    <summary>
                      <span>{group.title}</span>
                      <span className="employee-resource-group-count">
                        {selectedActions}/{totalActions} actions
                      </span>
                    </summary>
                    <div className="employee-resource-group-controls">
                      <label className="employee-resource-bulk-select">
                        <input
                          aria-label={`Select all permissions in ${group.title}`}
                          checked={allActionsSelected}
                          onChange={(event) => {
                            const selectGroup = event.target.checked;
                            setEmployeePermissions((current) => {
                              const next = { ...current };
                              for (const resource of groupModules) {
                                if (selectGroup) next[resource.key] = [...resource.actions];
                                else delete next[resource.key];
                              }
                              return next;
                            });
                          }}
                          ref={(input) => {
                            if (input) input.indeterminate = someActionsSelected;
                          }}
                          type="checkbox"
                        />
                        <span>
                          Select all {permissionSearchTerm ? "matching " : ""}
                          permissions in {group.title}
                        </span>
                      </label>
                      <span className="employee-resource-group-count" aria-live="polite">
                        {selectedActions} of {totalActions} actions selected
                      </span>
                    </div>
                    <div className="employee-resource-permission-list">
                      {groupModules.map((resource) => (
                        <fieldset key={resource.key}>
                          <legend>{resource.title}</legend>
                          {resource.actions.map((action) => (
                            <label key={action}>
                              <input
                                type="checkbox"
                                checked={employeePermissions[resource.key]?.includes(action) ?? false}
                                onChange={(event) => {
                                  setEmployeePermissions((current) => {
                                    const selected = new Set(current[resource.key] ?? []);
                                    if (event.target.checked) selected.add(action);
                                    else selected.delete(action);
                                    const next = { ...current };
                                    if (selected.size) next[resource.key] = [...selected];
                                    else delete next[resource.key];
                                    return next;
                                  });
                                }}
                              />
                              <span>{action[0].toUpperCase() + action.slice(1)}</span>
                            </label>
                          ))}
                        </fieldset>
                      ))}
                    </div>
                  </details>
                );
              })
            )}
          </section>
        )}
      </form>
    </ModalShell>
  );
}

function RecordDetail({
  record,
  module,
  employees,
  relatedRecords,
  canWrite,
  onCreateInvoiceFromQuotation,
  onInviteDriver,
  onClose,
  onEdit,
  onDelete,
  onUpdate,
}: {
  record: ModuleRecord;
  module: ModuleEntry;
  employees: ModuleRecord[];
  relatedRecords: ModuleRecord[];
  canWrite: boolean;
  onCreateInvoiceFromQuotation: (quotationId: string) => Promise<void>;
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
  const isCustomerInvoice = module.title === "Invoices";
  const paidAmount = isCustomerInvoice
    ? relatedRecords
        .filter(
          (relatedRecord) =>
            moduleByKey.get(relatedRecord.moduleKey)?.title === "Payments" &&
            relatedRecord.fields.invoiceId === record.id &&
            relatedRecord.status === "Verified",
        )
        .reduce((total, payment) => total + payment.amount, 0)
    : 0;
  const outstandingBalance = Math.max(0, record.amount - paidAmount);
  const linkedInvoice =
    module.title === "Quotations"
      ? relatedRecords.find(
          (relatedRecord) =>
            moduleByKey.get(relatedRecord.moduleKey)?.title === "Invoices" &&
            relatedRecord.fields.quotationId === record.id,
        )
      : undefined;
  const fieldDisplayValue = (key: string, value: string) => {
    if (key === "employeeId") {
      return employees.find((employee) => employee.id === value)?.name ?? value;
    }
    if (key.endsWith("Id") || key === "owner" || key === "location") {
      return (
        relatedRecords.find((relatedRecord) => relatedRecord.id === value)
          ?.name ?? value
      );
    }
    return value;
  };
  const displayLocation =
    relatedRecords.find((relatedRecord) => relatedRecord.id === record.location)
      ?.name ?? record.location;
  const [updateError, setUpdateError] = useState("");
  const [conversionError, setConversionError] = useState("");
  const [convertingQuotation, setConvertingQuotation] = useState(false);
  const [inviteMessage, setInviteMessage] = useState("");
  const [invitingDriver, setInvitingDriver] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const isEmployee = module.title === "Employees";
  const isDriverEmployee =
    module.title === "Employees" &&
    record.status.toLowerCase() === "active" &&
    record.fields.department?.trim().toLowerCase() === "driver";

  async function updateStatus(status: string) {
    setUpdateError("");
    try {
      await onUpdate(status);
    } catch (error) {
      setUpdateError(
        error instanceof Error
          ? error.message
          : "Could not update this record.",
      );
    }
  }

  async function createInvoiceFromQuotation() {
    setConversionError("");
    setConvertingQuotation(true);
    try {
      await onCreateInvoiceFromQuotation(record.id);
    } catch (error) {
      setConversionError(
        error instanceof Error
          ? error.message
          : "Could not create an invoice from this quotation.",
      );
    } finally {
      setConvertingQuotation(false);
    }
  }

  async function inviteDriver() {
    setInvitingDriver(true);
    setInviteMessage("Sending driver invitation…");
    try {
      setInviteMessage(await onInviteDriver(record.id));
    } catch (error) {
      setInviteMessage(
        error instanceof Error
          ? error.message
          : "Driver invitation could not be sent.",
      );
    } finally {
      setInvitingDriver(false);
    }
  }

  if (isEmployee) {
    const initials = record.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] ?? "")
      .join("")
      .toUpperCase();
    const jobTitle = record.fields.jobTitle || "Team member";
    const department = record.fields.department || "Unassigned department";
    const workStation =
      record.location || record.fields.location || "Not assigned";
    const employeeStatuses = Array.from(
      new Set([...getModuleStatuses(module), record.status]),
    ).map((status) => ({ value: status, label: status }));

    return (
      <ModalShell
        titleId="record-detail-title"
        title={record.name}
        onClose={onClose}
        closeLabel="Close employee details"
        className="record-detail-drawer employee-detail-drawer"
        backdropClassName="detail-backdrop"
        headerClassName="employee-drawer-shell-head"
        bodyClassName="record-detail-shell-body employee-detail-shell-body"
      >
        <div className="employee-profile-hero">
          <div className="employee-profile-avatar" aria-hidden="true">
            {initials || "E"}
          </div>
          <div className="employee-profile-main">
            <p>
              {jobTitle}
              <span aria-hidden="true">·</span>
              {department}
            </p>
          </div>
          <StatusTag status={record.status} />
        </div>
        {canWrite && (
          <div className="employee-profile-actions">
            <div className="employee-actions">
              <button
                className="employee-actions-trigger"
                type="button"
                aria-expanded={actionsOpen}
                aria-haspopup="menu"
                onClick={() => setActionsOpen((open) => !open)}
              >
                <MoreHorizontal size={17} /> <span>Actions</span>
              </button>
              {actionsOpen && (
                <div
                  className="employee-actions-menu"
                  role="menu"
                  aria-label="Employee actions"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActionsOpen(false);
                      onEdit();
                    }}
                  >
                    Edit employee details
                  </button>
                  <div className="employee-action-status">
                    <span>Employment status</span>
                    <SearchableSelect
                      className="employee-status-select"
                      hideLabel
                      label="Employment status"
                      name={`employee-status-${record.id}`}
                      onChange={(value) => {
                        setActionsOpen(false);
                        void updateStatus(value);
                      }}
                      options={employeeStatuses}
                      value={record.status}
                    />
                  </div>
                  {isDriverEmployee && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={invitingDriver}
                      onClick={() => {
                        setActionsOpen(false);
                        void inviteDriver();
                      }}
                    >
                      {invitingDriver
                        ? "Sending invitation…"
                        : "Invite as platform driver"}
                    </button>
                  )}
                  <button
                    className="danger-action"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActionsOpen(false);
                      onDelete();
                    }}
                  >
                    Delete employee
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
        <p className="employee-reference">
          Employee ID <strong>{record.reference || "Not assigned"}</strong>
        </p>
        <div className="employee-detail-section-grid">
          <section className="employee-detail-section">
            <h3>Contact details</h3>
            <div>
              <span>Work email</span>
              <strong>{record.fields.email || "—"}</strong>
            </div>
            <div>
              <span>Phone number</span>
              <strong>{record.fields.phone || "—"}</strong>
            </div>
          </section>
          <section className="employee-detail-section">
            <h3>Employment</h3>
            <div>
              <span>Job title</span>
              <strong>{jobTitle}</strong>
            </div>
            <div>
              <span>Department</span>
              <strong>{department}</strong>
            </div>
            <div>
              <span>Work station</span>
              <strong>{workStation}</strong>
            </div>
            <div>
              <span>Last updated</span>
              <strong>{record.updatedAt}</strong>
            </div>
          </section>
        </div>
        <section className="employee-notes">
          <h3>Notes</h3>
          <p>
            {record.notes ||
              "No notes have been added to this employee profile."}
          </p>
        </section>
        {updateError && (
          <p className="form-error" role="alert">
            {updateError}
          </p>
        )}
        {inviteMessage && (
          <p className="form-message employee-feedback" role="status">
            {inviteMessage}
          </p>
        )}
      </ModalShell>
    );
  }

  return (
    <ModalShell
      titleId="record-detail-title"
      title={record.name}
      onClose={onClose}
      closeLabel="Close record details"
      className="record-detail-drawer"
      backdropClassName="detail-backdrop"
      headerClassName="record-drawer-shell-head"
      bodyClassName="record-detail-shell-body"
      footerClassName="record-detail-footer"
      footer={
        <div className="record-drawer-actions">
          {canWrite && (
            <>
              <button className="button button-outline" onClick={onEdit}>
                Edit
              </button>
              <SearchableSelect
                className="record-status-select"
                hideLabel
                label="Update record status"
                name={`record-status-${record.id}`}
                value={record.status}
                onChange={(value) => void updateStatus(value)}
                options={Array.from(
                  new Set([...getModuleStatuses(module), record.status]),
                ).map((status) => ({ value: status, label: status }))}
              />
              <button
                className="button button-outline danger-action"
                onClick={onDelete}
              >
                Delete
              </button>
            </>
          )}
          {canWrite && isDriverEmployee && (
            <button
              className="button button-primary"
              disabled={invitingDriver}
              onClick={() => void inviteDriver()}
            >
              {invitingDriver
                ? "Sending invitation..."
                : "Invite as platform driver"}
            </button>
          )}
          {canWrite &&
            module.title === "Quotations" &&
            record.status === "Accepted" && (
              <button
                className="button button-primary"
                disabled={convertingQuotation || Boolean(linkedInvoice)}
                onClick={() => void createInvoiceFromQuotation()}
              >
                {convertingQuotation
                  ? "Creating invoice..."
                  : linkedInvoice
                    ? `Invoice ${linkedInvoice.reference || "created"}`
                    : "Create invoice"}
              </button>
            )}
          <ExportMenu
            filename={`${record.reference || record.name}-details`}
            onExportCSV={() => exportRecordDetails(record)}
          />
        </div>
      }
    >
      <div className="record-drawer-title">
        <StatusTag status={record.status} />
      </div>
      <p className="record-drawer-ref">{record.reference}</p>
      <div className="record-detail-grid">
        {hasOwner && (
          <div>
            <span>Responsible</span>
            <strong>{record.owner || "—"}</strong>
          </div>
        )}
        {hasLocation && (
          <div>
            <span>Station / location</span>
            <strong>{displayLocation || "—"}</strong>
          </div>
        )}
        {hasAmount && (
          <div>
            <span>Amount</span>
            <strong>
              {record.amount
                ? formatKenyanCurrency(record.amount)
                : "Not recorded"}
            </strong>
          </div>
        )}
        {isCustomerInvoice && (
          <>
            <div>
              <span>Amount settled</span>
              <strong>{formatKenyanCurrency(paidAmount)}</strong>
            </div>
            <div>
              <span>Outstanding balance</span>
              <strong>{formatKenyanCurrency(outstandingBalance)}</strong>
            </div>
          </>
        )}
        <div>
          <span>Last updated</span>
          <strong>{record.updatedAt}</strong>
        </div>
      </div>
      {Object.keys(record.fields).length > 0 && (
        <section className="record-fields">
          <h3>Additional fields</h3>
          {Object.entries(record.fields)
            .filter(
              ([key, value]) =>
                value &&
                !internalRecordFieldKeys.has(key) &&
                ![
                  "name",
                  "reference",
                  "owner",
                  "location",
                  "status",
                  "notes",
                  "amount",
                  "assignedDriver",
                  "driverEmployeeId",
                ].includes(key),
            )
            .map(([key, value]) => (
              <div key={key}>
                <span>{key.replaceAll(/([A-Z])/g, " $1")}</span>
                <strong>{fieldDisplayValue(key, value)}</strong>
              </div>
            ))}
        </section>
      )}
      <section className="record-notes">
        <h3>Notes</h3>
        <p>{record.notes || "No notes have been added to this record."}</p>
        <small>
          Change history is not available for generic module records.
        </small>
      </section>
      {updateError && (
        <p className="form-error" role="alert">
          {updateError}
        </p>
      )}
      {conversionError && (
        <p className="form-error" role="alert">
          {conversionError}
        </p>
      )}
      {inviteMessage && (
        <p className="form-message" role="status">
          {inviteMessage}
        </p>
      )}
    </ModalShell>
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
      <div className="welcome-row page-title-row">
        <div>
          <p className="eyebrow">Customer services / Tracking</p>
          <h1>Track a shipment</h1>
          <p className="page-intro">
            Enter the waybill number from your receipt to view its latest public
            tracking status.
          </p>
        </div>
      </div>
      <section className="panel portal-track-card">
        <div className="portal-card-icon">
          <MapPin size={18} />
        </div>
        <div>
          <h2>Waybill lookup</h2>
          <p>
            Public tracking shows shipment progress without exposing customer
            contact details.
          </p>
          <form
            className="tracking-search portal-track-search"
            onSubmit={(event) => {
              event.preventDefault();
              onTrack(trackingLookup);
            }}
          >
            <Package size={17} />
            <input
              aria-label="Waybill number"
              placeholder="Enter waybill number"
              value={trackingLookup}
              onChange={(event) => onTrackingLookup(event.target.value)}
              required
            />
            <button className="button button-primary">
              Track parcel <ArrowRight size={15} />
            </button>
          </form>
        </div>
      </section>
      <section className="panel portal-access-info">
        <ShieldCheck size={18} />
        <div>
          <h2>Customer account access</h2>
          <p>
            Personal shipment history and online payments are not enabled. Use a
            waybill to track a shipment, or contact the organization for account
            support.
          </p>
        </div>
      </section>
    </div>
  );
}

function RiderPortal() {
  return (
    <div className="rider-app">
      <div className="welcome-row page-title-row">
        <div>
          <p className="eyebrow">Courier operations / Rider workspace</p>
          <h1>Rider assignments</h1>
          <p className="page-intro">
            Review delivery work assigned to your rider profile.
          </p>
        </div>
      </div>
      <section className="panel portal-access-info">
        <ShieldCheck size={18} />
        <div>
          <h2>Rider profile not linked</h2>
          <p>
            Delivery assignments are not linked to this account yet. Ask a
            workspace administrator to connect your rider profile before
            recording delivery outcomes.
          </p>
          <p>
            Delivery dispatch and assignment management remain available to
            authorized operations staff.
          </p>
        </div>
      </section>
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
  onManifestAction: (
    manifestId: string,
    action: "dispatch" | "arrive" | "close",
    detail?: string,
  ) => void;
}) {
  const activeManifests = manifests.filter(
    (manifest) => manifest.status === "Dispatched",
  );
  return (
    <div className="rider-app driver-app">
      <div className="welcome-row page-title-row">
        <div>
          <p className="eyebrow">Transport / Driver workspace</p>
          <h1>My assigned trips</h1>
          <p className="page-intro">
            Review your vehicle assignments, shipment waybills and confirm
            arrival at destination stations.
          </p>
        </div>
      </div>
      {activeManifests.length === 0 ? (
        <section className="panel portal-access-info">
          <ShieldCheck size={18} />
          <div>
            <h2>No active trips</h2>
            <p>
              Trips assigned to your vehicle will appear here when dispatch is
              confirmed.
            </p>
          </div>
        </section>
      ) : (
        <div className="driver-trip-list">
          {activeManifests.map((manifest) => {
            const manifestShipments = shipments.filter((shipment) =>
              manifest.shipmentIds.includes(shipment.id),
            );
            return (
              <section className="panel driver-trip-card" key={manifest.id}>
                <div className="driver-trip-heading">
                  <div>
                    <span className="eyebrow">{manifest.id}</span>
                    <h2>{manifest.route}</h2>
                    <p>
                      {manifest.destination} · Vehicle {manifest.vehicle}
                    </p>
                  </div>
                  <span className="status-badge dispatched">
                    <i className="status-dot" /> In transit
                  </span>
                </div>
                <div className="driver-trip-shipments">
                  {manifestShipments.map((shipment) => (
                    <div key={shipment.id}>
                      <Package size={15} />
                      <strong>{shipment.id}</strong>
                      <span>
                        {shipment.sender} → {shipment.recipient}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="driver-trip-actions">
                  <span>
                    {manifest.shipmentIds.length} shipment(s) assigned
                  </span>
                  <button
                    className="button button-primary"
                    onClick={() => onManifestAction(manifest.id, "arrive")}
                  >
                    Confirm destination arrival <ArrowRight size={14} />
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
