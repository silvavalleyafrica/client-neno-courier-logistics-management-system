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

export type InventoryStockLevel = {
  productId: string;
  productName: string;
  productReference: string;
  unit: string;
  warehouseId: string;
  warehouseName: string;
  stationName: string;
  quantity: number;
  reorderLevel: number;
};

export type ModuleFormField = {
  key: string;
  label: string;
  required: boolean;
  type:
    | "text"
    | "checkbox"
    | "email"
    | "tel"
    | "date"
    | "time"
    | "number"
    | "select"
    | "textarea"
    | "employee-select"
    | "staff-select"
    | "department-select"
    | "station-select"
    | "position-select"
    | "customer-select"
    | "supplier-select"
    | "vehicle-select"
    | "product-select"
    | "warehouse-select"
    | "shipment-select"
    | "purchase-order-select"
    | "requisition-select"
    | "invoice-select"
    | "account-select"
    | "category-select"
    | "asset-select";
  options?: string[];
  placeholder?: string;
};

export function getRecordFields(module: ModuleEntry): ModuleFormField[] {
  const common: ModuleFormField[] = [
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
      { key: "location", label: "Base station", required: true, type: "station-select" },
      { key: "status", label: "Status", required: true, type: "select" },
      { key: "notes", label: "Notes", required: false, type: "textarea" },
    ];
  }

  if (module.title === "Employees") {
    return [
      { key: "name", label: "Full name", required: true, type: "text" },
      { key: "reference", label: "Employee number", required: false, type: "text" },
      { key: "jobTitle", label: "Job title", required: true, type: "position-select" },
      { key: "department", label: "Department", required: true, type: "department-select" },
      { key: "phone", label: "Phone number", required: false, type: "tel" },
      { key: "email", label: "Work email", required: true, type: "email" },
      { key: "location", label: "Work station / location", required: true, type: "station-select" },
      { key: "platformAccess", label: "Platform access", required: false, type: "checkbox", placeholder: "Invite this employee to sign in and use Cargo360" },
      { key: "accessRole", label: "Workspace role", required: false, type: "select", options: ["viewer", "operations", "finance", "manager", "station_agent", "rider", "driver", "admin"] },
      { key: "status", label: "Employment status", required: true, type: "select" },
      { key: "notes", label: "Notes", required: false, type: "textarea" },
    ];
  }

  const peopleFields: Record<string, ModuleFormField[]> = {
    Departments: [
      { key: "name", label: "Department name", required: true, type: "text", placeholder: "e.g. Courier Operations" },
      { key: "reference", label: "Department code", required: false, type: "text", placeholder: "e.g. OPS-01" },
      { key: "owner", label: "Department lead", required: false, type: "text", placeholder: "Name of the department lead" },
      { key: "status", label: "Department status", required: true, type: "select", options: ["Active", "Inactive"] },
      { key: "notes", label: "Description", required: false, type: "textarea", placeholder: "What this department is responsible for" },
    ],
    "Positions & Job Titles": [
      { key: "name", label: "Position title", required: true, type: "text", placeholder: "e.g. Station supervisor" },
      { key: "department", label: "Department", required: true, type: "department-select" },
      { key: "grade", label: "Position grade", required: false, type: "text", placeholder: "e.g. G4" },
      { key: "employmentType", label: "Employment type", required: true, type: "select", options: ["Permanent", "Contract", "Casual", "Internship"] },
      { key: "status", label: "Position status", required: true, type: "select", options: ["Active", "Inactive"] },
      { key: "notes", label: "Role responsibilities", required: false, type: "textarea", placeholder: "Summarize the position's responsibilities" },
    ],
    "Employee Contracts": [
      { key: "name", label: "Contract name", required: true, type: "text", placeholder: "e.g. Amina Wanjiku · Fixed term" },
      { key: "employeeId", label: "Employee", required: true, type: "staff-select" },
      { key: "contractType", label: "Contract type", required: true, type: "select", options: ["Permanent", "Fixed term", "Casual", "Internship"] },
      { key: "startDate", label: "Start date", required: true, type: "date" },
      { key: "endDate", label: "End date", required: false, type: "date" },
      { key: "salary", label: "Monthly salary (KES)", required: false, type: "number", placeholder: "e.g. 45,000" },
      { key: "status", label: "Contract status", required: true, type: "select", options: ["Draft", "Active", "Expired", "Terminated"] },
      { key: "notes", label: "Terms and notes", required: false, type: "textarea" },
    ],
    Onboarding: [
      { key: "name", label: "Onboarding plan", required: true, type: "text", placeholder: "e.g. Driver onboarding · Amina Wanjiku" },
      { key: "employeeId", label: "Employee", required: true, type: "staff-select" },
      { key: "startDate", label: "Start date", required: true, type: "date" },
      { key: "owner", label: "Onboarding coordinator", required: true, type: "text", placeholder: "Person coordinating onboarding" },
      { key: "status", label: "Onboarding status", required: true, type: "select", options: ["Not started", "In progress", "Completed", "On hold"] },
      { key: "notes", label: "Checklist and notes", required: false, type: "textarea", placeholder: "Orientation, equipment and access checklist" },
    ],
    Attendance: [
      { key: "name", label: "Attendance entry", required: true, type: "text", placeholder: "e.g. Morning shift · Embu Main" },
      { key: "employeeId", label: "Employee", required: true, type: "staff-select" },
      { key: "attendanceDate", label: "Date", required: true, type: "date" },
      { key: "checkIn", label: "Check-in time", required: false, type: "time" },
      { key: "checkOut", label: "Check-out time", required: false, type: "time" },
      { key: "status", label: "Attendance outcome", required: true, type: "select", options: ["Present", "Late", "Absent", "On leave", "Excused"] },
      { key: "notes", label: "Notes", required: false, type: "textarea" },
    ],
    "Shifts & Scheduling": [
      { key: "name", label: "Shift name", required: true, type: "text", placeholder: "e.g. Morning dispatch" },
      { key: "location", label: "Work station", required: true, type: "station-select" },
      { key: "department", label: "Department", required: false, type: "department-select" },
      { key: "shiftDate", label: "Shift date", required: true, type: "date" },
      { key: "startTime", label: "Start time", required: true, type: "time" },
      { key: "endTime", label: "End time", required: true, type: "time" },
      { key: "status", label: "Shift status", required: true, type: "select", options: ["Scheduled", "In progress", "Completed", "Cancelled"] },
      { key: "notes", label: "Coverage notes", required: false, type: "textarea" },
    ],
    "Leave Management": [
      { key: "name", label: "Leave request", required: true, type: "text", placeholder: "e.g. Annual leave · Amina Wanjiku" },
      { key: "employeeId", label: "Employee", required: true, type: "staff-select" },
      { key: "leaveType", label: "Leave type", required: true, type: "select", options: ["Annual", "Sick", "Compassionate", "Maternity", "Paternity", "Unpaid", "Other"] },
      { key: "startDate", label: "First day of leave", required: true, type: "date" },
      { key: "endDate", label: "Last day of leave", required: true, type: "date" },
      { key: "status", label: "Request status", required: true, type: "select", options: ["Pending approval", "Approved", "Rejected", "Cancelled"] },
      { key: "notes", label: "Reason or handover notes", required: false, type: "textarea" },
    ],
    Overtime: [
      { key: "name", label: "Overtime entry", required: true, type: "text", placeholder: "e.g. Month-end dispatch support" },
      { key: "employeeId", label: "Employee", required: true, type: "staff-select" },
      { key: "overtimeDate", label: "Date worked", required: true, type: "date" },
      { key: "hours", label: "Overtime hours", required: true, type: "number", placeholder: "e.g. 2.5" },
      { key: "status", label: "Approval status", required: true, type: "select", options: ["Pending approval", "Approved", "Rejected", "Paid"] },
      { key: "notes", label: "Reason and notes", required: false, type: "textarea" },
    ],
    "Employee Loans & Advances": [
      { key: "name", label: "Loan or advance", required: true, type: "text", placeholder: "e.g. Emergency advance · Amina Wanjiku" },
      { key: "employeeId", label: "Employee", required: true, type: "staff-select" },
      { key: "amount", label: "Amount requested (KES)", required: true, type: "number", placeholder: "e.g. 15,000" },
      { key: "repaymentAmount", label: "Repayment per pay period (KES)", required: false, type: "number", placeholder: "e.g. 3,000" },
      { key: "startDate", label: "Repayment start date", required: false, type: "date" },
      { key: "status", label: "Loan status", required: true, type: "select", options: ["Pending approval", "Approved", "Active", "Repaid", "Rejected"] },
      { key: "notes", label: "Reason and terms", required: false, type: "textarea" },
    ],
    "Performance Management": [
      { key: "name", label: "Review title", required: true, type: "text", placeholder: "e.g. 2026 annual review" },
      { key: "employeeId", label: "Employee", required: true, type: "staff-select" },
      { key: "reviewPeriod", label: "Review period", required: true, type: "text", placeholder: "e.g. Jan–Dec 2026" },
      { key: "reviewDate", label: "Review date", required: false, type: "date" },
      { key: "rating", label: "Rating (out of 5)", required: false, type: "number", placeholder: "e.g. 4" },
      { key: "status", label: "Review status", required: true, type: "select", options: ["Draft", "In progress", "Completed", "Follow-up required"] },
      { key: "notes", label: "Feedback and next steps", required: false, type: "textarea" },
    ],
    "Disciplinary Records": [
      { key: "name", label: "Case title", required: true, type: "text", placeholder: "Brief, confidential case title" },
      { key: "employeeId", label: "Employee", required: true, type: "staff-select" },
      { key: "incidentDate", label: "Incident date", required: true, type: "date" },
      { key: "caseType", label: "Case type", required: true, type: "select", options: ["Attendance", "Conduct", "Safety", "Performance", "Other"] },
      { key: "status", label: "Case status", required: true, type: "select", options: ["Under review", "Hearing scheduled", "Action recorded", "Closed"] },
      { key: "notes", label: "Incident and action notes", required: true, type: "textarea" },
    ],
    "Employee Documents": [
      { key: "name", label: "Document name", required: true, type: "text", placeholder: "e.g. Employment contract" },
      { key: "employeeId", label: "Employee", required: true, type: "staff-select" },
      { key: "documentType", label: "Document type", required: true, type: "select", options: ["Identification", "Contract", "Certificate", "Licence", "Policy acknowledgement", "Other"] },
      { key: "reference", label: "Document reference", required: false, type: "text", placeholder: "Internal reference; do not enter sensitive numbers" },
      { key: "expiryDate", label: "Expiry date", required: false, type: "date" },
      { key: "status", label: "Document status", required: true, type: "select", options: ["Current", "Expiring soon", "Expired", "Archived"] },
      { key: "notes", label: "Notes", required: false, type: "textarea" },
    ],
    "Staff Transfers": [
      { key: "name", label: "Transfer", required: true, type: "text", placeholder: "e.g. Station transfer · Amina Wanjiku" },
      { key: "employeeId", label: "Employee", required: true, type: "staff-select" },
      { key: "fromStation", label: "From station", required: true, type: "station-select" },
      { key: "toStation", label: "To station", required: true, type: "station-select" },
      { key: "effectiveDate", label: "Effective date", required: true, type: "date" },
      { key: "status", label: "Transfer status", required: true, type: "select", options: ["Draft", "Pending approval", "Approved", "Completed", "Cancelled"] },
      { key: "notes", label: "Transfer notes", required: false, type: "textarea" },
    ],
    "Employee Exit Management": [
      { key: "name", label: "Offboarding record", required: true, type: "text", placeholder: "e.g. Offboarding · Amina Wanjiku" },
      { key: "employeeId", label: "Employee", required: true, type: "staff-select" },
      { key: "lastWorkingDay", label: "Last working day", required: true, type: "date" },
      { key: "exitReason", label: "Reason for leaving", required: true, type: "select", options: ["Resignation", "End of contract", "Retirement", "Redundancy", "Other"] },
      { key: "status", label: "Clearance status", required: true, type: "select", options: ["Not started", "In progress", "Completed", "On hold"] },
      { key: "notes", label: "Handover and clearance notes", required: false, type: "textarea" },
    ],
  };
  if (peopleFields[module.title]) return peopleFields[module.title];

  const recordFields: Record<string, ModuleFormField[]> = {
    "All Customers": [
      { key: "name", label: "Customer name", required: true, type: "text", placeholder: "Full name or registered business name" },
      { key: "customerType", label: "Customer type", required: true, type: "select", options: ["Individual", "Corporate"] },
      { key: "phone", label: "Phone number", required: true, type: "tel", placeholder: "+254 7XX XXX XXX" },
      { key: "email", label: "Email address", required: false, type: "email", placeholder: "name@example.com" },
      { key: "location", label: "Address / location", required: false, type: "text", placeholder: "Town, county or business address" },
      { key: "status", label: "Account status", required: true, type: "select", options: ["Active", "Prospect", "On hold", "Inactive"] },
      { key: "notes", label: "Account notes", required: false, type: "textarea" },
    ],
    "Individual Customers": [
      { key: "name", label: "Customer name", required: true, type: "text", placeholder: "Full name" },
      { key: "reference", label: "Customer reference", required: false, type: "text" },
      { key: "phone", label: "Phone number", required: true, type: "tel", placeholder: "+254 7XX XXX XXX" },
      { key: "email", label: "Email address", required: false, type: "email", placeholder: "name@example.com" },
      { key: "location", label: "Address / location", required: false, type: "text" },
      { key: "status", label: "Account status", required: true, type: "select", options: ["Active", "Prospect", "On hold", "Inactive"] },
      { key: "notes", label: "Account notes", required: false, type: "textarea" },
    ],
    "Corporate Accounts": [
      { key: "name", label: "Registered business name", required: true, type: "text" },
      { key: "reference", label: "Account number", required: false, type: "text" },
      { key: "contactName", label: "Primary contact", required: true, type: "text" },
      { key: "phone", label: "Business phone", required: true, type: "tel", placeholder: "+254 7XX XXX XXX" },
      { key: "email", label: "Business email", required: true, type: "email", placeholder: "contact@company.com" },
      { key: "location", label: "Billing address", required: false, type: "text" },
      { key: "status", label: "Account status", required: true, type: "select", options: ["Active", "Prospect", "On hold", "Inactive"] },
      { key: "notes", label: "Account notes", required: false, type: "textarea" },
    ],
    "Customer Enquiries": [
      { key: "name", label: "Enquiry subject", required: true, type: "text" },
      { key: "customerId", label: "Existing customer", required: false, type: "customer-select" },
      { key: "contactName", label: "Contact name", required: true, type: "text" },
      { key: "phone", label: "Contact phone", required: false, type: "tel" },
      { key: "email", label: "Contact email", required: false, type: "email" },
      { key: "channel", label: "Enquiry channel", required: true, type: "select", options: ["Phone", "Email", "Website", "WhatsApp", "In person", "Other"] },
      { key: "status", label: "Enquiry status", required: true, type: "select", options: ["New", "In progress", "Resolved", "Closed"] },
      { key: "notes", label: "Enquiry details", required: true, type: "textarea" },
    ],
    "Complaints & Support": [
      { key: "name", label: "Issue summary", required: true, type: "text" },
      { key: "customerId", label: "Customer", required: false, type: "customer-select" },
      { key: "waybill", label: "Related shipment", required: false, type: "shipment-select" },
      { key: "category", label: "Issue type", required: true, type: "select", options: ["Delay", "Missing parcel", "Damage", "Billing", "Service", "Other"] },
      { key: "owner", label: "Assigned staff member", required: false, type: "staff-select" },
      { key: "status", label: "Case status", required: true, type: "select", options: ["Open", "In progress", "Awaiting customer", "Resolved", "Closed"] },
      { key: "notes", label: "Issue details and resolution", required: true, type: "textarea" },
    ],
    "Customer Contracts": [
      { key: "name", label: "Contract name", required: true, type: "text" },
      { key: "customerId", label: "Customer account", required: true, type: "customer-select" },
      { key: "startDate", label: "Start date", required: true, type: "date" },
      { key: "endDate", label: "End date", required: false, type: "date" },
      { key: "contractType", label: "Contract type", required: true, type: "select", options: ["Courier services", "Corporate account", "Service level agreement", "Other"] },
      { key: "status", label: "Contract status", required: true, type: "select", options: ["Draft", "Active", "Expired", "Terminated"] },
      { key: "notes", label: "Terms and notes", required: false, type: "textarea" },
    ],
    "Customer Rate Cards": [
      { key: "name", label: "Rate card name", required: true, type: "text" },
      { key: "customerId", label: "Customer account", required: true, type: "customer-select" },
      { key: "originStation", label: "Origin station", required: true, type: "station-select" },
      { key: "destinationStation", label: "Destination station", required: true, type: "station-select" },
      { key: "serviceType", label: "Service type", required: true, type: "select", options: ["Standard", "Express", "Same day", "Freight"] },
      { key: "amount", label: "Rate (KES)", required: true, type: "number" },
      { key: "status", label: "Rate status", required: true, type: "select", options: ["Active", "Draft", "Expired"] },
    ],
    "Vehicle Assignments": [
      { key: "employeeId", label: "Driver", required: true, type: "employee-select" },
      { key: "vehicleId", label: "Vehicle", required: true, type: "vehicle-select" },
    ],
    "Fuel Management": [
      { key: "name", label: "Fuel entry", required: true, type: "text", placeholder: "e.g. Diesel refill · KCT 227A" },
      { key: "vehicleId", label: "Vehicle", required: true, type: "vehicle-select" },
      { key: "location", label: "Station / fuel location", required: true, type: "station-select" },
      { key: "fuelType", label: "Fuel type", required: true, type: "select", options: ["Diesel", "Petrol", "Electric charging", "Other"] },
      { key: "quantity", label: "Volume (litres)", required: true, type: "number" },
      { key: "amount", label: "Total cost (KES)", required: true, type: "number" },
      { key: "fuelDate", label: "Refuelling date", required: true, type: "date" },
      { key: "reference", label: "Receipt reference", required: false, type: "text" },
      { key: "status", label: "Fuel record status", required: true, type: "select", options: ["Draft", "Recorded", "Reconciled", "Voided"] },
    ],
    "Vehicle Maintenance": [
      { key: "name", label: "Maintenance job", required: true, type: "text" },
      { key: "vehicleId", label: "Vehicle", required: true, type: "vehicle-select" },
      { key: "maintenanceType", label: "Maintenance type", required: true, type: "select", options: ["Scheduled service", "Repair", "Inspection", "Tyres", "Other"] },
      { key: "serviceDate", label: "Service date", required: true, type: "date" },
      { key: "supplierId", label: "Service provider", required: false, type: "supplier-select" },
      { key: "amount", label: "Cost (KES)", required: false, type: "number" },
      { key: "status", label: "Work status", required: true, type: "select", options: ["Scheduled", "In progress", "Completed", "Deferred"] },
      { key: "notes", label: "Work completed / notes", required: false, type: "textarea" },
    ],
    "Vehicle Documents": [
      { key: "name", label: "Document name", required: true, type: "text" },
      { key: "vehicleId", label: "Vehicle", required: true, type: "vehicle-select" },
      { key: "documentType", label: "Document type", required: true, type: "select", options: ["Insurance", "Inspection", "Logbook", "Licence", "Other"] },
      { key: "reference", label: "Document reference", required: false, type: "text" },
      { key: "expiryDate", label: "Expiry date", required: false, type: "date" },
      { key: "status", label: "Document status", required: true, type: "select", options: ["Current", "Expiring soon", "Expired", "Archived"] },
    ],
    "Fleet Expenses": [
      { key: "name", label: "Expense description", required: true, type: "text" },
      { key: "vehicleId", label: "Vehicle", required: true, type: "vehicle-select" },
      { key: "location", label: "Operating station", required: true, type: "station-select" },
      { key: "category", label: "Expense category", required: true, type: "select", options: ["Fuel", "Maintenance", "Tolls", "Parking", "Insurance", "Other"] },
      { key: "amount", label: "Amount (KES)", required: true, type: "number" },
      { key: "expenseDate", label: "Expense date", required: true, type: "date" },
      { key: "reference", label: "Receipt reference", required: false, type: "text" },
      { key: "status", label: "Expense status", required: true, type: "select", options: ["Draft", "Pending approval", "Approved", "Rejected", "Paid", "Voided"] },
    ],
    Quotations: [
      { key: "name", label: "Quotation title", required: true, type: "text" },
      { key: "customerId", label: "Customer account", required: true, type: "customer-select" },
      { key: "serviceType", label: "Service", required: true, type: "select", options: ["Standard", "Express", "Same day", "Freight"] },
      { key: "amount", label: "Quoted amount (KES)", required: true, type: "number" },
      { key: "validUntil", label: "Valid until", required: true, type: "date" },
      { key: "status", label: "Quotation status", required: true, type: "select", options: ["Draft", "Sent", "Accepted", "Declined", "Expired"] },
      { key: "notes", label: "Scope and terms", required: false, type: "textarea" },
    ],
    "Rate Cards & Pricing": [
      { key: "name", label: "Rate name", required: true, type: "text" },
      { key: "customerId", label: "Customer account", required: false, type: "customer-select" },
      { key: "originStation", label: "Origin station", required: true, type: "station-select" },
      { key: "destinationStation", label: "Destination station", required: true, type: "station-select" },
      { key: "serviceType", label: "Service type", required: true, type: "select", options: ["Standard", "Express", "Same day", "Freight"] },
      { key: "amount", label: "Price (KES)", required: true, type: "number" },
      { key: "status", label: "Rate status", required: true, type: "select", options: ["Active", "Draft", "Expired"] },
    ],
    Invoices: [
      { key: "name", label: "Invoice description", required: true, type: "text" },
      { key: "customerId", label: "Customer account", required: true, type: "customer-select" },
      { key: "waybill", label: "Related shipment", required: false, type: "shipment-select" },
      { key: "amount", label: "Invoice amount (KES)", required: true, type: "number" },
      { key: "issueDate", label: "Issue date", required: true, type: "date" },
      { key: "dueDate", label: "Due date", required: true, type: "date" },
      { key: "status", label: "Invoice status", required: true, type: "select", options: ["Draft", "Issued", "Awaiting payment", "Paid", "Overdue", "Cancelled"] },
    ],
    "Recurring Billing": [
      { key: "name", label: "Billing plan", required: true, type: "text" },
      { key: "customerId", label: "Customer account", required: true, type: "customer-select" },
      { key: "frequency", label: "Billing frequency", required: true, type: "select", options: ["Weekly", "Monthly", "Quarterly", "Annually"] },
      { key: "amount", label: "Recurring amount (KES)", required: true, type: "number" },
      { key: "nextBillingDate", label: "Next billing date", required: true, type: "date" },
      { key: "status", label: "Plan status", required: true, type: "select", options: ["Active", "Paused", "Cancelled"] },
    ],
    "Credit Management": [
      { key: "name", label: "Credit facility", required: true, type: "text" },
      { key: "customerId", label: "Customer account", required: true, type: "customer-select" },
      { key: "amount", label: "Credit limit (KES)", required: true, type: "number" },
      { key: "reviewDate", label: "Review date", required: false, type: "date" },
      { key: "status", label: "Credit status", required: true, type: "select", options: ["Pending review", "Approved", "On hold", "Suspended", "Closed"] },
      { key: "notes", label: "Terms and review notes", required: false, type: "textarea" },
    ],
    Payments: [
      { key: "name", label: "Payment description", required: true, type: "text" },
      { key: "customerId", label: "Customer account", required: true, type: "customer-select" },
      { key: "invoiceId", label: "Invoice", required: false, type: "invoice-select" },
      { key: "amount", label: "Amount received (KES)", required: true, type: "number" },
      { key: "paymentDate", label: "Payment date", required: true, type: "date" },
      { key: "paymentMethod", label: "Payment method", required: true, type: "select", options: ["M-Pesa", "Bank transfer", "Cash", "Card", "Other"] },
      { key: "reference", label: "Provider / receipt reference", required: false, type: "text" },
      { key: "status", label: "Reconciliation status", required: true, type: "select", options: ["Recorded — unverified", "Verified", "Reversed"] },
    ],
    "Credit Notes": [
      { key: "name", label: "Credit note reason", required: true, type: "text" },
      { key: "customerId", label: "Customer account", required: true, type: "customer-select" },
      { key: "invoiceId", label: "Related invoice", required: false, type: "invoice-select" },
      { key: "amount", label: "Credit amount (KES)", required: true, type: "number" },
      { key: "issueDate", label: "Issue date", required: true, type: "date" },
      { key: "status", label: "Credit note status", required: true, type: "select", options: ["Draft", "Issued", "Applied", "Cancelled"] },
    ],
    "Debit Notes": [
      { key: "name", label: "Debit note reason", required: true, type: "text" },
      { key: "customerId", label: "Customer account", required: true, type: "customer-select" },
      { key: "invoiceId", label: "Related invoice", required: false, type: "invoice-select" },
      { key: "amount", label: "Debit amount (KES)", required: true, type: "number" },
      { key: "issueDate", label: "Issue date", required: true, type: "date" },
      { key: "status", label: "Debit note status", required: true, type: "select", options: ["Draft", "Issued", "Applied", "Cancelled"] },
    ],
    "Chart of Accounts": [
      { key: "name", label: "Account name", required: true, type: "text" },
      { key: "reference", label: "Account code", required: true, type: "text" },
      { key: "accountType", label: "Account type", required: true, type: "select", options: ["Asset", "Liability", "Equity", "Revenue", "Expense"] },
      { key: "parentAccountId", label: "Parent account", required: false, type: "account-select" },
      { key: "status", label: "Account status", required: true, type: "select", options: ["Active", "Inactive"] },
      { key: "notes", label: "Account description", required: false, type: "textarea" },
    ],
    "Cashbook": [
      { key: "name", label: "Cashbook entry", required: true, type: "text" },
      { key: "entryType", label: "Entry type", required: true, type: "select", options: ["Receipt", "Payment"] },
      { key: "amount", label: "Amount (KES)", required: true, type: "number" },
      { key: "location", label: "Station", required: true, type: "station-select" },
      { key: "entryDate", label: "Entry date", required: true, type: "date" },
      { key: "reference", label: "Receipt / voucher reference", required: false, type: "text" },
      { key: "status", label: "Entry status", required: true, type: "select", options: ["Draft", "Recorded", "Reconciled", "Voided"] },
    ],
    "Bank Accounts": [
      { key: "name", label: "Account name", required: true, type: "text" },
      { key: "reference", label: "Bank account number (masked)", required: true, type: "text", placeholder: "Last four digits only" },
      { key: "bankName", label: "Bank", required: true, type: "text" },
      { key: "currency", label: "Currency", required: true, type: "select", options: ["KES", "USD", "EUR", "GBP"] },
      { key: "status", label: "Account status", required: true, type: "select", options: ["Active", "Inactive"] },
      { key: "notes", label: "Account notes", required: false, type: "textarea" },
    ],
    "M-Pesa Accounts": [
      { key: "name", label: "Till / paybill name", required: true, type: "text" },
      { key: "reference", label: "Till or paybill number", required: true, type: "text" },
      { key: "accountType", label: "Account type", required: true, type: "select", options: ["Till", "Paybill", "Head office", "Station"] },
      { key: "location", label: "Assigned station", required: false, type: "station-select" },
      { key: "status", label: "Account status", required: true, type: "select", options: ["Active", "Inactive", "Pending verification"] },
      { key: "notes", label: "Account notes", required: false, type: "textarea" },
    ],
    Budgets: [
      { key: "name", label: "Budget name", required: true, type: "text" },
      { key: "departmentId", label: "Department", required: true, type: "department-select" },
      { key: "period", label: "Budget period", required: true, type: "text", placeholder: "e.g. FY 2026" },
      { key: "amount", label: "Budget amount (KES)", required: true, type: "number" },
      { key: "status", label: "Budget status", required: true, type: "select", options: ["Draft", "Pending approval", "Approved", "Closed"] },
      { key: "notes", label: "Budget notes", required: false, type: "textarea" },
    ],
    "Cost Centres": [
      { key: "name", label: "Cost centre name", required: true, type: "text" },
      { key: "reference", label: "Cost centre code", required: true, type: "text" },
      { key: "location", label: "Station", required: false, type: "station-select" },
      { key: "departmentId", label: "Department", required: false, type: "department-select" },
      { key: "status", label: "Cost centre status", required: true, type: "select", options: ["Active", "Inactive"] },
    ],
    Suppliers: [
      { key: "name", label: "Supplier name", required: true, type: "text" },
      { key: "reference", label: "Supplier code", required: false, type: "text" },
      { key: "contactName", label: "Primary contact", required: false, type: "text" },
      { key: "phone", label: "Phone number", required: false, type: "tel" },
      { key: "email", label: "Email address", required: false, type: "email" },
      { key: "location", label: "Business address", required: false, type: "text" },
      { key: "status", label: "Supplier status", required: true, type: "select", options: ["Active", "Pending approval", "On hold", "Inactive"] },
      { key: "notes", label: "Supplier notes", required: false, type: "textarea" },
    ],
    "Purchase Requisitions": [
      { key: "name", label: "Requisition description", required: true, type: "text" },
      { key: "departmentId", label: "Requesting department", required: true, type: "department-select" },
      { key: "supplierId", label: "Preferred supplier", required: false, type: "supplier-select" },
      { key: "amount", label: "Estimated total (KES)", required: true, type: "number" },
      { key: "requiredBy", label: "Required by", required: true, type: "date" },
      { key: "status", label: "Requisition status", required: true, type: "select", options: ["Draft", "Pending approval", "Approved", "Rejected", "Ordered"] },
      { key: "notes", label: "Items and justification", required: true, type: "textarea" },
    ],
    "Purchase Orders": [
      { key: "name", label: "Purchase order description", required: true, type: "text" },
      { key: "supplierId", label: "Supplier", required: true, type: "supplier-select" },
      { key: "requisitionId", label: "Related requisition", required: false, type: "requisition-select" },
      { key: "amount", label: "Order total (KES)", required: true, type: "number" },
      { key: "orderDate", label: "Order date", required: true, type: "date" },
      { key: "expectedDate", label: "Expected delivery", required: false, type: "date" },
      { key: "status", label: "Purchase order status", required: true, type: "select", options: ["Draft", "Approved", "Ordered", "Partially received", "Received", "Cancelled"] },
      { key: "notes", label: "Order items / terms", required: true, type: "textarea" },
    ],
    "Goods Received": [
      { key: "name", label: "Receipt description", required: true, type: "text" },
      { key: "purchaseOrderId", label: "Purchase order", required: true, type: "purchase-order-select" },
      { key: "location", label: "Receiving warehouse", required: true, type: "warehouse-select" },
      { key: "receiptDate", label: "Receipt date", required: true, type: "date" },
      { key: "reference", label: "Delivery note reference", required: false, type: "text" },
      { key: "status", label: "Receipt status", required: true, type: "select", options: ["Received", "Partially received", "Inspection required", "Rejected"] },
      { key: "notes", label: "Received items and discrepancies", required: false, type: "textarea" },
    ],
    "Supplier Invoices": [
      { key: "name", label: "Invoice description", required: true, type: "text" },
      { key: "supplierId", label: "Supplier", required: true, type: "supplier-select" },
      { key: "purchaseOrderId", label: "Purchase order", required: false, type: "purchase-order-select" },
      { key: "reference", label: "Supplier invoice number", required: true, type: "text" },
      { key: "amount", label: "Invoice amount (KES)", required: true, type: "number" },
      { key: "dueDate", label: "Payment due date", required: true, type: "date" },
      { key: "status", label: "Invoice status", required: true, type: "select", options: ["Received", "Pending approval", "Approved", "Partially paid", "Paid", "Disputed"] },
    ],
    "Supplier Payments": [
      { key: "name", label: "Payment description", required: true, type: "text" },
      { key: "supplierId", label: "Supplier", required: true, type: "supplier-select" },
      { key: "invoiceId", label: "Supplier invoice", required: false, type: "invoice-select" },
      { key: "amount", label: "Payment amount (KES)", required: true, type: "number" },
      { key: "paymentDate", label: "Payment date", required: true, type: "date" },
      { key: "paymentMethod", label: "Payment method", required: true, type: "select", options: ["Bank transfer", "M-Pesa", "Cash", "Other"] },
      { key: "reference", label: "Payment reference", required: false, type: "text" },
      { key: "status", label: "Payment status", required: true, type: "select", options: ["Pending approval", "Approved", "Paid", "Failed", "Reversed"] },
    ],
    "Purchase Returns": [
      { key: "name", label: "Return reason", required: true, type: "text" },
      { key: "purchaseOrderId", label: "Purchase order", required: true, type: "purchase-order-select" },
      { key: "supplierId", label: "Supplier", required: true, type: "supplier-select" },
      { key: "returnDate", label: "Return date", required: true, type: "date" },
      { key: "amount", label: "Return value (KES)", required: false, type: "number" },
      { key: "status", label: "Return status", required: true, type: "select", options: ["Draft", "Pending approval", "Approved", "Returned", "Rejected"] },
      { key: "notes", label: "Items and reason", required: true, type: "textarea" },
    ],
    "Products & Items": [
      { key: "name", label: "Product / item name", required: true, type: "text" },
      { key: "reference", label: "SKU", required: true, type: "text" },
      { key: "categoryId", label: "Category", required: false, type: "category-select" },
      { key: "unit", label: "Unit of measure", required: true, type: "select", options: ["Each", "Box", "Pack", "Kilogram", "Litre", "Other"] },
      { key: "reorderLevel", label: "Reorder level", required: false, type: "number" },
      { key: "amount", label: "Unit cost (KES)", required: false, type: "number" },
      { key: "status", label: "Item status", required: true, type: "select", options: ["Active", "Inactive", "Discontinued"] },
    ],
    Categories: [
      { key: "name", label: "Category name", required: true, type: "text" },
      { key: "reference", label: "Category code", required: false, type: "text" },
      { key: "parentCategoryId", label: "Parent category", required: false, type: "category-select" },
      { key: "status", label: "Category status", required: true, type: "select", options: ["Active", "Inactive"] },
      { key: "notes", label: "Category description", required: false, type: "textarea" },
    ],
    Warehouses: [
      { key: "name", label: "Warehouse name", required: true, type: "text" },
      { key: "reference", label: "Warehouse code", required: true, type: "text" },
      { key: "location", label: "Associated station", required: true, type: "station-select" },
      { key: "owner", label: "Warehouse manager", required: false, type: "staff-select" },
      { key: "status", label: "Warehouse status", required: true, type: "select", options: ["Active", "Full", "Under maintenance", "Closed"] },
      { key: "notes", label: "Access and storage notes", required: false, type: "textarea" },
    ],
    "Stock Receipts": [
      { key: "name", label: "Receipt description", required: true, type: "text" },
      { key: "productId", label: "Product / item", required: true, type: "product-select" },
      { key: "location", label: "Receiving warehouse", required: true, type: "warehouse-select" },
      { key: "quantity", label: "Quantity received", required: true, type: "number" },
      { key: "receiptDate", label: "Receipt date", required: true, type: "date" },
      { key: "purchaseOrderId", label: "Purchase order", required: false, type: "purchase-order-select" },
      { key: "status", label: "Receipt status", required: true, type: "select", options: ["Received", "Inspection required", "Rejected"] },
      { key: "notes", label: "Receipt notes", required: false, type: "textarea" },
    ],
    "Stock Issuance": [
      { key: "name", label: "Issuance purpose", required: true, type: "text" },
      { key: "productId", label: "Product / item", required: true, type: "product-select" },
      { key: "location", label: "Issuing warehouse", required: true, type: "warehouse-select" },
      { key: "employeeId", label: "Issued to", required: true, type: "staff-select" },
      { key: "quantity", label: "Quantity issued", required: true, type: "number" },
      { key: "issueDate", label: "Issue date", required: true, type: "date" },
      { key: "status", label: "Issuance status", required: true, type: "select", options: ["Requested", "Approved", "Issued", "Cancelled"] },
    ],
    "Stock Transfers": [
      { key: "name", label: "Transfer description", required: true, type: "text" },
      { key: "productId", label: "Product / item", required: true, type: "product-select" },
      { key: "fromWarehouseId", label: "From warehouse", required: true, type: "warehouse-select" },
      { key: "toWarehouseId", label: "To warehouse", required: true, type: "warehouse-select" },
      { key: "quantity", label: "Quantity transferred", required: true, type: "number" },
      { key: "transferDate", label: "Transfer date", required: true, type: "date" },
      { key: "status", label: "Transfer status", required: true, type: "select", options: ["Draft", "In transit", "Received", "Cancelled"] },
    ],
    "Stock Adjustments": [
      { key: "name", label: "Adjustment reason", required: true, type: "text" },
      { key: "productId", label: "Product / item", required: true, type: "product-select" },
      { key: "location", label: "Warehouse", required: true, type: "warehouse-select" },
      { key: "quantity", label: "Quantity adjustment (+/-)", required: true, type: "number" },
      { key: "adjustmentDate", label: "Adjustment date", required: true, type: "date" },
      { key: "status", label: "Adjustment status", required: true, type: "select", options: ["Pending approval", "Approved", "Rejected", "Posted"] },
      { key: "notes", label: "Count / variance notes", required: true, type: "textarea" },
    ],
    "Stock Counts": [
      { key: "name", label: "Count session", required: true, type: "text" },
      { key: "productId", label: "Product / item", required: true, type: "product-select" },
      { key: "location", label: "Warehouse", required: true, type: "warehouse-select" },
      { key: "countDate", label: "Count date", required: true, type: "date" },
      { key: "countedQuantity", label: "Quantity counted", required: true, type: "number" },
      { key: "owner", label: "Count lead", required: true, type: "staff-select" },
      { key: "status", label: "Count status", required: true, type: "select", options: ["Scheduled", "In progress", "Submitted", "Reconciled"] },
      { key: "notes", label: "Count scope and notes", required: false, type: "textarea" },
    ],
    "Asset Register": [
      { key: "name", label: "Asset name", required: true, type: "text" },
      { key: "reference", label: "Asset tag", required: true, type: "text" },
      { key: "categoryId", label: "Asset category", required: false, type: "category-select" },
      { key: "location", label: "Current station", required: true, type: "station-select" },
      { key: "amount", label: "Purchase cost (KES)", required: false, type: "number" },
      { key: "purchaseDate", label: "Purchase date", required: false, type: "date" },
      { key: "status", label: "Asset status", required: true, type: "select", options: ["In service", "Under maintenance", "Disposed", "Lost"] },
    ],
    "Asset Allocation": [
      { key: "name", label: "Allocation description", required: true, type: "text" },
      { key: "assetId", label: "Asset", required: true, type: "asset-select" },
      { key: "employeeId", label: "Assigned employee", required: true, type: "staff-select" },
      { key: "location", label: "Assigned station", required: true, type: "station-select" },
      { key: "startDate", label: "Allocation date", required: true, type: "date" },
      { key: "status", label: "Allocation status", required: true, type: "select", options: ["Active", "Returned", "Lost"] },
      { key: "notes", label: "Condition / handover notes", required: false, type: "textarea" },
    ],
    "Asset Maintenance": [
      { key: "name", label: "Maintenance job", required: true, type: "text" },
      { key: "assetId", label: "Asset", required: true, type: "asset-select" },
      { key: "maintenanceType", label: "Maintenance type", required: true, type: "select", options: ["Preventive", "Repair", "Inspection", "Other"] },
      { key: "serviceDate", label: "Service date", required: true, type: "date" },
      { key: "supplierId", label: "Service provider", required: false, type: "supplier-select" },
      { key: "amount", label: "Cost (KES)", required: false, type: "number" },
      { key: "status", label: "Work status", required: true, type: "select", options: ["Scheduled", "In progress", "Completed", "Deferred"] },
    ],
    "Asset Disposal": [
      { key: "name", label: "Disposal reason", required: true, type: "text" },
      { key: "assetId", label: "Asset", required: true, type: "asset-select" },
      { key: "disposalDate", label: "Disposal date", required: true, type: "date" },
      { key: "amount", label: "Proceeds (KES)", required: false, type: "number" },
      { key: "status", label: "Disposal status", required: true, type: "select", options: ["Pending approval", "Approved", "Completed", "Rejected"] },
      { key: "notes", label: "Disposal details", required: false, type: "textarea" },
    ],
    "Station Cashbook": [
      { key: "name", label: "Cashbook entry", required: true, type: "text" },
      { key: "entryType", label: "Entry type", required: true, type: "select", options: ["Receipt", "Payment"] },
      { key: "amount", label: "Amount (KES)", required: true, type: "number" },
      { key: "location", label: "Station", required: true, type: "station-select" },
      { key: "entryDate", label: "Entry date", required: true, type: "date" },
      { key: "reference", label: "Receipt / voucher reference", required: false, type: "text" },
      { key: "status", label: "Entry status", required: true, type: "select", options: ["Draft", "Recorded", "Reconciled", "Voided"] },
    ],
    "Station Expenses": [
      { key: "name", label: "Expense description", required: true, type: "text" },
      { key: "location", label: "Station", required: true, type: "station-select" },
      { key: "category", label: "Expense category", required: true, type: "select", options: ["Utilities", "Rent", "Supplies", "Maintenance", "Transport", "Other"] },
      { key: "amount", label: "Amount (KES)", required: true, type: "number" },
      { key: "expenseDate", label: "Expense date", required: true, type: "date" },
      { key: "reference", label: "Receipt reference", required: false, type: "text" },
      { key: "status", label: "Approval status", required: true, type: "select", options: ["Draft", "Pending approval", "Approved", "Rejected", "Paid"] },
    ],
    "Station Staff": [
      { key: "name", label: "Station assignment", required: true, type: "text" },
      { key: "employeeId", label: "Employee", required: true, type: "staff-select" },
      { key: "location", label: "Station", required: true, type: "station-select" },
      { key: "role", label: "Station role", required: true, type: "select", options: ["Station manager", "Supervisor", "Clerk", "Security", "Other"] },
      { key: "status", label: "Assignment status", required: true, type: "select", options: ["Active", "Scheduled", "Ended"] },
      { key: "notes", label: "Assignment notes", required: false, type: "textarea" },
    ],
    "Tasks & Assignments": [
      { key: "name", label: "Task", required: true, type: "text" },
      { key: "owner", label: "Assigned employee", required: true, type: "staff-select" },
      { key: "dueDate", label: "Due date", required: false, type: "date" },
      { key: "priority", label: "Priority", required: true, type: "select", options: ["Low", "Normal", "High", "Urgent"] },
      { key: "status", label: "Task status", required: true, type: "select", options: ["Not started", "In progress", "Blocked", "Completed", "Cancelled"] },
      { key: "notes", label: "Task details", required: false, type: "textarea" },
    ],
    "Internal Memos": [
      { key: "name", label: "Memo subject", required: true, type: "text" },
      { key: "departmentId", label: "Department", required: true, type: "department-select" },
      { key: "owner", label: "Prepared by", required: true, type: "staff-select" },
      { key: "memoDate", label: "Memo date", required: true, type: "date" },
      { key: "status", label: "Memo status", required: true, type: "select", options: ["Draft", "Published", "Archived"] },
      { key: "notes", label: "Memo content", required: true, type: "textarea" },
    ],
    "Approval Requests": [
      { key: "name", label: "Approval request", required: true, type: "text" },
      { key: "requestType", label: "Request type", required: true, type: "select", options: ["Purchase", "Leave", "Expense", "Access", "Other"] },
      { key: "requestorId", label: "Requested by", required: true, type: "staff-select" },
      { key: "approverId", label: "Approver", required: false, type: "staff-select" },
      { key: "submittedDate", label: "Submitted date", required: true, type: "date" },
      { key: "status", label: "Approval status", required: true, type: "select", options: ["Pending approval", "Approved", "Rejected", "Withdrawn"] },
      { key: "notes", label: "Request details", required: true, type: "textarea" },
    ],
    "Workflow Management": [
      { key: "name", label: "Workflow name", required: true, type: "text" },
      { key: "ownerId", label: "Workflow owner", required: true, type: "staff-select" },
      { key: "trigger", label: "Trigger event", required: true, type: "select", options: ["New shipment", "Station receipt", "Customer request", "Approval required", "Scheduled", "Other"] },
      { key: "status", label: "Workflow status", required: true, type: "select", options: ["Draft", "Active", "Paused", "Archived"] },
      { key: "notes", label: "Workflow steps", required: true, type: "textarea" },
    ],
    "Internal Communication": [
      { key: "name", label: "Message subject", required: true, type: "text" },
      { key: "departmentId", label: "Department", required: false, type: "department-select" },
      { key: "authorId", label: "Prepared by", required: true, type: "staff-select" },
      { key: "messageDate", label: "Message date", required: true, type: "date" },
      { key: "status", label: "Message status", required: true, type: "select", options: ["Draft", "Sent", "Archived"] },
      { key: "notes", label: "Message", required: true, type: "textarea" },
    ],
    "Salary Structures": [
      { key: "name", label: "Salary structure", required: true, type: "text" },
      { key: "positionId", label: "Position", required: true, type: "position-select" },
      { key: "amount", label: "Base monthly salary (KES)", required: true, type: "number" },
      { key: "effectiveDate", label: "Effective date", required: true, type: "date" },
      { key: "status", label: "Structure status", required: true, type: "select", options: ["Draft", "Active", "Archived"] },
      { key: "notes", label: "Pay terms", required: false, type: "textarea" },
    ],
    "Allowances & Benefits": [
      { key: "name", label: "Allowance / benefit", required: true, type: "text" },
      { key: "employeeId", label: "Employee", required: false, type: "staff-select" },
      { key: "positionId", label: "Position", required: false, type: "position-select" },
      { key: "amount", label: "Amount per pay period (KES)", required: true, type: "number" },
      { key: "frequency", label: "Frequency", required: true, type: "select", options: ["Monthly", "Weekly", "One time"] },
      { key: "status", label: "Benefit status", required: true, type: "select", options: ["Draft", "Active", "Paused", "Ended"] },
    ],
    Deductions: [
      { key: "name", label: "Deduction", required: true, type: "text" },
      { key: "employeeId", label: "Employee", required: true, type: "staff-select" },
      { key: "deductionType", label: "Deduction type", required: true, type: "select", options: ["Loan repayment", "Statutory", "Other"] },
      { key: "amount", label: "Amount per pay period (KES)", required: true, type: "number" },
      { key: "status", label: "Deduction status", required: true, type: "select", options: ["Pending approval", "Active", "Paused", "Completed"] },
      { key: "notes", label: "Deduction notes", required: false, type: "textarea" },
    ],
    "Payroll Processing": [
      { key: "name", label: "Payroll run", required: true, type: "text", placeholder: "e.g. Monthly payroll · June 2026" },
      { key: "periodStart", label: "Period start", required: true, type: "date" },
      { key: "periodEnd", label: "Period end", required: true, type: "date" },
      { key: "employeeCount", label: "Employees included", required: false, type: "number" },
      { key: "amount", label: "Net payroll total (KES)", required: false, type: "number" },
      { key: "status", label: "Payroll run status", required: true, type: "select", options: ["Draft", "Pending approval", "Approved", "Processed", "Paid", "Cancelled"] },
      { key: "notes", label: "Run notes", required: false, type: "textarea" },
    ],
    "Statutory Deductions": [
      { key: "name", label: "Statutory deduction", required: true, type: "text" },
      { key: "reference", label: "Authority / reference", required: false, type: "text" },
      { key: "calculationType", label: "Calculation type", required: true, type: "select", options: ["Percentage", "Fixed amount", "Tiered"] },
      { key: "amount", label: "Rate / amount", required: true, type: "number" },
      { key: "effectiveDate", label: "Effective date", required: true, type: "date" },
      { key: "status", label: "Rule status", required: true, type: "select", options: ["Draft", "Active", "Archived"] },
      { key: "notes", label: "Rule notes", required: false, type: "textarea" },
    ],
  };
  if (recordFields[module.title]) return recordFields[module.title];

  if (module.groupKey === "finance-accounting" || module.groupKey === "sales-billing" || module.groupKey === "payroll") {
    return [
      { key: "name", label: "Record description", required: true, type: "text" },
      { key: "reference", label: "Source reference", required: false, type: "text" },
      { key: "location", label: "Station", required: false, type: "station-select" },
      { key: "amount", label: "Amount (KES)", required: false, type: "number" },
      { key: "status", label: "Status", required: true, type: "select" },
      { key: "notes", label: "Description / notes", required: false, type: "textarea" },
    ];
  }

  if (module.groupKey === "fleet-transport") {
    return [
      { key: "name", label: "Fleet record", required: true, type: "text" },
      { key: "vehicleId", label: "Vehicle", required: true, type: "vehicle-select" },
      { key: "location", label: "Station", required: false, type: "station-select" },
      { key: "amount", label: "Cost (KES)", required: false, type: "number" },
      { key: "status", label: "Status", required: true, type: "select" },
      { key: "notes", label: "Work details / notes", required: false, type: "textarea" },
    ];
  }

  if (module.groupKey === "procurement") {
    return [
      { key: "name", label: "Procurement record", required: true, type: "text" },
      { key: "supplierId", label: "Supplier", required: false, type: "supplier-select" },
      { key: "amount", label: "Amount (KES)", required: false, type: "number" },
      { key: "status", label: "Status", required: true, type: "select" },
      { key: "notes", label: "Items / notes", required: false, type: "textarea" },
    ];
  }

  if (module.groupKey === "inventory-assets") {
    return [
      { key: "name", label: "Inventory record", required: true, type: "text" },
      { key: "productId", label: "Product / item", required: false, type: "product-select" },
      { key: "location", label: "Warehouse", required: false, type: "warehouse-select" },
      { key: "quantity", label: "Quantity", required: false, type: "number" },
      { key: "status", label: "Status", required: true, type: "select" },
      { key: "notes", label: "Movement / count notes", required: false, type: "textarea" },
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
  const statusField = getRecordFields(module).find((field) => field.key === "status");
  if (statusField?.options?.length) {
    return statusField.options;
  }
  return statusOptionsByGroup[module.groupKey] ?? defaultStatuses;
}
