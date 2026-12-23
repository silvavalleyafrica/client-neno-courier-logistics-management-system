export type ModuleGroup = {
  key: string;
  title: string;
  items: string[];
  standalone?: boolean;
};

export type ModuleEntry = {
  key: string;
  groupKey: string;
  groupTitle: string;
  title: string;
  standalone: boolean;
};

export const moduleGroups: ModuleGroup[] = [
  {
    key: "workspace",
    title: "Workspace",
    items: ["Command Centre", "Business Intelligence", "Connected Devices"],
  },
  {
    key: "courier-operations",
    title: "Courier Operations",
    items: [
      "Shipments & Consignments",
      "Dispatch & Manifests",
      "Receivable",
      "Collection",
      "Inter-Station Transfers",
      "Deliveries",
      "Exceptions & Claims",
      "Returns Management",
      "Public Shipment Tracking",
    ],
  },
  {
    key: "rider-portal",
    title: "Rider Workspace",
    items: ["Rider Mobile Portal"],
    standalone: true,
  },
  {
    key: "driver-workspace",
    title: "Driver Workspace",
    items: ["Driver Portal"],
  },
  {
    key: "station-management",
    title: "Station Management",
    items: [
      "All Stations",
      "Station Overview",
      "Station Staff",
      "Station Cashbook",
      "Station Expenses",
      "Station Inventory",
      "Station Reconciliation",
      "Station Performance",
    ],
  },
  {
    key: "customers-crm",
    title: "Customers & CRM",
    items: [
      "All Customers",
      "Individual Customers",
      "Corporate Accounts",
      "Customer Enquiries",
      "Complaints & Support",
      "Customer Contracts",
      "Customer Rate Cards",
      "Customer Statements",
      "Customer Communication History",
    ],
  },
  {
    key: "fleet-transport",
    title: "Fleet & Transport",
    items: [
      "Fleet Overview",
      "Vehicles",
      "Drivers",
      "Vehicle Assignments",
      "Fuel Management",
      "Vehicle Maintenance",
      "Vehicle Documents",
      "Fleet Expenses",
      "Fleet Performance",
    ],
  },
  {
    key: "sales-billing",
    title: "Sales & Billing",
    items: [
      "Sales Overview",
      "Quotations",
      "Rate Cards & Pricing",
      "Invoices",
      "Recurring Billing",
      "Credit Management",
      "Payments",
      "Credit Notes",
      "Debit Notes",
      "Customer Statements",
    ],
  },
  {
    key: "finance-accounting",
    title: "Finance & Accounts",
    items: [
      "Financial Overview",
      "Revenue Reports",
      "Income",
      "Expenses",
      "Accounts Receivable",
      "Accounts Payable",
      "Cashbook",
      "Petty Cash",
      "General Ledger",
      "Journal Entries",
      "Financial Statements",
      "Bank Accounts",
      "M-Pesa Accounts",
      "Bank Reconciliation",
      "M-Pesa Reconciliation",
      "Budgets",
      "Cost Centres",
      "Financial Periods",
      "Chart of Accounts",
    ],
  },
  {
    key: "procurement",
    title: "Procurement",
    items: [
      "Procurement Overview",
      "Suppliers",
      "Purchase Requisitions",
      "Purchase Approvals",
      "Purchase Orders",
      "Goods Received",
      "Supplier Invoices",
      "Supplier Payments",
      "Purchase Returns",
      "Procurement Reports",
    ],
  },
  {
    key: "inventory-assets",
    title: "Inventory & Assets",
    items: [
      "Inventory Overview",
      "Products & Items",
      "Categories",
      "Warehouses",
      "Station Stock",
      "Stock Receipts",
      "Stock Issuance",
      "Stock Transfers",
      "Stock Adjustments",
      "Stock Counts",
      "Reorder Management",
      "Asset Register",
      "Asset Allocation",
      "Asset Maintenance",
      "Asset Disposal",
    ],
  },
  {
    key: "human-resources",
    title: "Human Resources",
    items: [
      "HR Dashboard",
      "Employees",
      "Departments",
      "Positions & Job Titles",
      "Employee Contracts",
      "Onboarding",
      "Attendance",
      "Shifts & Scheduling",
      "Leave Management",
      "Overtime",
      "Employee Loans & Advances",
      "Performance Management",
      "Disciplinary Records",
      "Employee Documents",
      "Staff Transfers",
      "Employee Exit Management",
    ],
  },
  {
    key: "payroll",
    title: "Payroll",
    items: [
      "Payroll Overview",
      "Salary Structures",
      "Allowances & Benefits",
      "Deductions",
      "Payroll Processing",
      "Payroll Approvals",
      "Payslips",
      "Statutory Deductions",
      "Payroll History",
      "Payroll Reports",
    ],
  },
  {
    key: "documents-workflows",
    title: "Docs & Workflows",
    items: [
      "Document Repository",
      "Internal Memos",
      "Tasks & Assignments",
      "Approval Requests",
      "Workflow Management",
      "Internal Communication",
      "Activity History",
    ],
  },
  {
    key: "reports-analytics",
    title: "Reports & Analytics",
    items: [
      "Operational Reports",
      "Shipment Reports",
      "Delivery Reports",
      "Station Reports",
      "Customer Reports",
      "Fleet Reports",
      "Financial Reports",
      "Sales Reports",
      "Procurement Reports",
      "Inventory Reports",
      "HR Reports",
      "Payroll Reports",
      "Audit Reports",
      "Custom Report Builder",
    ],
  },
  {
    key: "integrations",
    title: "Integrations",
    items: [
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
    ],
  },
  {
    key: "administration",
    title: "Administration",
    items: [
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
    ],
  },
  {
    key: "customer-portal",
    title: "Customer Self-Service Portal",
    items: ["Customer Portal"],
    standalone: true,
  },
];

export function slugForModule(title: string) {
  return title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

const moduleTitleCounts = new Map<string, number>();
for (const group of moduleGroups) {
  for (const title of group.items) {
    moduleTitleCounts.set(title, (moduleTitleCounts.get(title) ?? 0) + 1);
  }
}

export const modules: ModuleEntry[] = moduleGroups.flatMap((group) =>
  group.items.map((title) => ({
    key: moduleTitleCounts.get(title) === 1
      ? slugForModule(title)
      : `${group.key}-${slugForModule(title)}`,
    groupKey: group.key,
    groupTitle: group.title,
    title,
    standalone: group.standalone ?? false,
  })),
);

export const moduleByKey = new Map(modules.map((module) => [module.key, module]));
export const moduleByTitle = new Map(modules.map((module) => [module.title, module]));

export const defaultRolePermissions: Record<string, string[]> = {
  "Super Administrator": moduleGroups.map((group) => group.key),
  "Managing Director": moduleGroups.map((group) => group.key),
  "Operations Manager": [
    "workspace",
    "courier-operations",
    "station-management",
    "customers-crm",
    "fleet-transport",
    "reports-analytics",
    "documents-workflows",
  ],
  "Operations Officer": ["workspace", "courier-operations", "station-management"],
  "Finance Manager": [
    "workspace",
    "sales-billing",
    "finance-accounting",
    "procurement",
    "reports-analytics",
    "documents-workflows",
  ],
  "Finance Officer": ["workspace", "sales-billing", "finance-accounting", "procurement", "reports-analytics"],
  Accountant: [
    "sales-billing",
    "finance-accounting",
    "procurement",
    "reports-analytics",
  ],
  "Station Manager": [
    "workspace",
    "courier-operations",
    "station-management",
    "customers-crm",
    "inventory-assets",
    "documents-workflows",
  ],
  "Station Supervisor": ["courier-operations", "station-management", "inventory-assets"],
  "Station Clerk": ["courier-operations", "station-management"],
  "Fleet Manager": ["courier-operations", "fleet-transport", "reports-analytics"],
  Driver: ["driver-workspace"],
  Rider: ["rider-portal"],
  "HR Manager": ["human-resources", "payroll", "documents-workflows"],
  "HR Officer": ["human-resources", "payroll"],
  "Procurement Officer": ["procurement", "inventory-assets", "documents-workflows"],
  "Warehouse Officer": ["inventory-assets", "courier-operations"],
  "Customer Support": ["courier-operations", "customers-crm", "customer-portal"],
  "Corporate Customer": ["customer-portal"],
  "Individual Customer": ["customer-portal"],
  Auditor: ["workspace", "finance-accounting", "reports-analytics"],
};

export const availableRoles = Object.keys(defaultRolePermissions);

export const defaultRoleWritePermissions: Record<string, string[]> = {
  "Super Administrator": moduleGroups.map((group) => group.key),
  "Managing Director": moduleGroups.map((group) => group.key),
  "Operations Manager": ["courier-operations", "station-management", "customers-crm", "fleet-transport", "documents-workflows"],
  "Operations Officer": ["courier-operations", "station-management"],
  "Finance Manager": ["sales-billing", "finance-accounting", "procurement", "documents-workflows"],
  "Finance Officer": ["sales-billing", "finance-accounting"],
  Accountant: ["sales-billing", "finance-accounting"],
  "Station Manager": ["courier-operations", "station-management", "customers-crm", "inventory-assets"],
  "Station Supervisor": ["courier-operations", "station-management", "inventory-assets"],
  "Station Clerk": ["courier-operations", "station-management"],
  "Fleet Manager": ["courier-operations", "fleet-transport"],
  Driver: [],
  Rider: ["rider-portal"],
  "HR Manager": ["human-resources", "payroll", "documents-workflows"],
  "HR Officer": ["human-resources", "payroll"],
  "Procurement Officer": ["procurement", "inventory-assets"],
  "Warehouse Officer": ["inventory-assets", "courier-operations"],
  "Customer Support": ["courier-operations", "customers-crm"],
  "Corporate Customer": [],
  "Individual Customer": [],
  Auditor: [],
};
