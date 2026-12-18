import { ModuleEntry, modules } from "./module-catalog";
import {
  allVehicleRegistrations,
  mombasaBoundRegistrations,
} from "./kenya";

export type ModuleRecord = {
  id: string;
  moduleKey: string;
  name: string;
  reference: string;
  status: string;
  owner: string;
  location: string;
  amount: number;
  notes: string;
  updatedAt: string;
  fields: Record<string, string>;
};

const demoStatuses: Record<string, string[]> = {
  integrations: ["Not connected", "Needs configuration", "Not connected"],
  payroll: ["Draft", "Pending approval", "Sample"],
  "finance-accounting": ["Sample", "Draft", "Sample"],
  "sales-billing": ["Draft", "Awaiting payment", "Sample"],
  administration: ["Active", "Active", "Review required"],
  "documents-workflows": ["Pending approval", "In progress", "Completed"],
  procurement: ["Pending approval", "In progress", "Sample"],
  "inventory-assets": ["In stock", "Reorder required", "Sample"],
};

const people = ["Operations team", "Station team", "Finance team"];
const locations = ["Nairobi", "Mwea 1", "Mombasa"];

function representativeAmount(module: ModuleEntry, index: number) {
  if (["finance-accounting", "sales-billing", "payroll", "procurement"].includes(module.groupKey)) {
    return [12500, 4800, 8600][index];
  }
  return 0;
}

export function createDemoRecords(): ModuleRecord[] {
  return modules.flatMap((module) => {
    if (module.title === "Vehicles") {
      return allVehicleRegistrations.map((registration, index) => {
        const mombasaBound = mombasaBoundRegistrations.includes(registration);
        const fleetAssignment = mombasaBound ? "Mombasa-bound buses" : "General fleet";
        return {
          id: `${module.key}-demo-${index + 1}`,
          moduleKey: module.key,
          name: registration,
          reference: registration,
          status: "Active",
          owner: "Fleet operations",
          location: mombasaBound ? "Mombasa route" : "Nairobi network",
          amount: 0,
          notes: `Illustrative fleet record · ${fleetAssignment}.`,
          updatedAt: "Demo data",
          fields: {
            vehicleType: registration,
            route: fleetAssignment,
            "Vehicle registration": registration,
            "Fleet assignment": fleetAssignment,
            "Data source": "Illustrative demo",
            "Record type": module.title,
            "Operational status": "Active",
          },
        };
      });
    }

    return [0, 1, 2].map((index) => ({
      id: `${module.key}-demo-${index + 1}`,
      moduleKey: module.key,
      name: `${module.title} — illustrative record ${String(index + 1).padStart(2, "0")}`,
      reference: `DEMO-${module.key.slice(0, 5).toUpperCase()}-${String(index + 1).padStart(3, "0")}`,
      status: demoStatuses[module.groupKey]?.[index] ?? ["Sample", "In progress", "Pending review"][index],
      owner: people[index],
      location: locations[index],
      amount: representativeAmount(module, index),
      notes: "Illustrative demo data only. Replace with records from your connected business system.",
      updatedAt: "Demo data",
      fields: {
        "Data source": "Illustrative demo",
        "Record type": module.title,
        "Operational status": demoStatuses[module.groupKey]?.[index] ?? ["Sample", "In progress", "Pending review"][index],
      },
    }));
  });
}

export function getRecordFields(module: ModuleEntry) {
  const common = [
    { key: "name", label: "Name / record description", required: true, type: "text" },
    { key: "reference", label: "External or source reference", required: false, type: "text" },
    { key: "owner", label: "Responsible person / team", required: true, type: "text" },
    { key: "location", label: "Station / location", required: false, type: "text" },
    { key: "status", label: "Status", required: true, type: "select" },
    { key: "notes", label: "Notes / instructions", required: false, type: "textarea" },
  ];

  if (module.title === "Journal Entries") {
    return [
      { key: "name", label: "Journal description", required: true, type: "text" },
      { key: "reference", label: "Source reference", required: true, type: "text" },
      { key: "debit", label: "Total debits (KES)", required: true, type: "number" },
      { key: "credit", label: "Total credits (KES)", required: true, type: "number" },
      { key: "owner", label: "Prepared by", required: true, type: "text" },
      { key: "status", label: "Status", required: true, type: "select" },
      { key: "notes", label: "Line description / accounts", required: true, type: "textarea" },
    ];
  }

  if (module.groupKey === "finance-accounting" || module.groupKey === "sales-billing" || module.groupKey === "payroll") {
    return [
      ...common.slice(0, 4),
      { key: "amount", label: "Amount (KES)", required: false, type: "number" },
      ...common.slice(4),
      { key: "sourceReference", label: "Linked shipment / source reference", required: false, type: "text" },
    ];
  }

  if (module.groupKey === "fleet-transport") {
    return [
      ...common.slice(0, 4),
      { key: "vehicleType", label: "Vehicle type / registration", required: false, type: "text" },
      { key: "route", label: "Route / fleet assignment", required: false, type: "text" },
      { key: "capacity", label: "Capacity / mileage", required: false, type: "text" },
      ...common.slice(4),
    ];
  }

  if (module.groupKey === "human-resources") {
    return [
      ...common.slice(0, 4),
      { key: "department", label: "Department / job title", required: false, type: "text" },
      { key: "employeeNumber", label: "Employee number", required: false, type: "text" },
      ...common.slice(4),
    ];
  }

  if (module.groupKey === "procurement") {
    return [
      ...common.slice(0, 4),
      { key: "supplier", label: "Supplier", required: false, type: "text" },
      { key: "amount", label: "Amount (KES)", required: false, type: "number" },
      ...common.slice(4),
    ];
  }

  if (module.groupKey === "inventory-assets") {
    return [
      ...common.slice(0, 4),
      { key: "sku", label: "SKU / asset tag", required: false, type: "text" },
      { key: "quantity", label: "Quantity / reorder level", required: false, type: "number" },
      ...common.slice(4),
    ];
  }

  if (module.groupKey === "integrations") {
    return [
      { key: "name", label: "Integration / service", required: true, type: "text" },
      { key: "reference", label: "Provider account reference (not a secret)", required: false, type: "text" },
      { key: "owner", label: "Technical owner", required: true, type: "text" },
      { key: "location", label: "Environment", required: false, type: "text" },
      { key: "status", label: "Configuration status", required: true, type: "select" },
      { key: "notes", label: "Configuration notes (never enter credentials here)", required: false, type: "textarea" },
    ];
  }

  return common;
}

export const moduleStatuses = [
  "Draft",
  "Booked",
  "Received",
  "Processing",
  "Sorted",
  "Ready for dispatch",
  "Dispatched",
  "In transit",
  "Arrived at destination station",
  "Awaiting collection",
  "Out for delivery",
  "Delivered",
  "Delivery attempted",
  "Delayed",
  "On hold",
  "Returned",
  "Cancelled",
  "Lost",
  "Damaged",
  "Pending approval",
  "Approved",
  "Rejected",
  "Awaiting payment",
  "Paid — manually recorded",
  "Overdue",
  "In stock",
  "Reorder required",
  "Active",
  "Inactive",
  "Completed",
  "Not connected",
  "Needs configuration",
  "Connection unverified",
  "Failed",
  "Sample",
];
