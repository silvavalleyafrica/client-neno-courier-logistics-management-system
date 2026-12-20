import { ModuleEntry } from "./module-catalog";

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

  if (module.title === "Vehicles") {
    return [
      { key: "name", label: "Vehicle registration", required: true, type: "text" },
      { key: "assignedDriver", label: "Assigned driver", required: true, type: "employee-select" },
      { key: "route", label: "Fleet assignment", required: false, type: "text" },
      { key: "status", label: "Status", required: true, type: "select" },
      { key: "notes", label: "Notes", required: false, type: "textarea" },
    ];
  }

  if (module.title === "Employees") {
    return [
      { key: "name", label: "Full name", required: true, type: "text" },
      { key: "reference", label: "Employee number", required: false, type: "text" },
      { key: "jobTitle", label: "Job title", required: true, type: "text" },
      { key: "department", label: "Department", required: true, type: "text" },
      { key: "phone", label: "Phone number", required: true, type: "tel" },
      { key: "email", label: "Work email", required: true, type: "email" },
      { key: "location", label: "Work station / location", required: false, type: "text" },
      { key: "status", label: "Employment status", required: true, type: "select" },
      { key: "notes", label: "Notes", required: false, type: "textarea" },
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

const statusOptionsByGroup: Record<string, string[]> = {
  integrations: ["Not configured", "Pending verification", "Active", "Failed", "Disabled"],
  payroll: ["Draft", "Pending approval", "Approved", "Processed", "Paid", "Cancelled"],
  "finance-accounting": ["Draft", "Pending approval", "Approved", "Posted", "Rejected", "Reversed"],
  "sales-billing": ["Draft", "Issued", "Awaiting payment", "Paid — manually recorded", "Overdue", "Cancelled"],
  administration: ["Draft", "Active", "Inactive", "Pending review", "Completed", "Archived"],
  "documents-workflows": ["Draft", "Pending approval", "In progress", "Completed", "Rejected", "Archived"],
  procurement: ["Draft", "Pending approval", "Approved", "Ordered", "Partially received", "Received", "Cancelled"],
  "inventory-assets": ["In stock", "Low stock", "Reorder required", "Out of stock", "In repair", "Disposed"],
  "human-resources": ["Draft", "Active", "On leave", "Pending approval", "Completed", "Inactive"],
  "fleet-transport": ["Active", "Busy", "Maintenance", "Retired"],
  "customers-crm": ["Active", "Prospect", "On hold", "Resolved", "Inactive"],
  "reports-analytics": ["Draft", "Ready", "Completed", "Failed", "Archived"],
};

const defaultStatuses = ["Draft", "In progress", "Pending review", "Completed", "Archived"];

export function getModuleStatuses(module: ModuleEntry) {
  if (module.title === "Journal Entries") {
    return ["Draft"];
  }
  return statusOptionsByGroup[module.groupKey] ?? defaultStatuses;
}
