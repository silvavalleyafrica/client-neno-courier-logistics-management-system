export const currencyCode = "KES";
export const currencyLocale = "en-KE";
export const timeZone = "Africa/Nairobi";

export function formatKenyanCurrency(value: number) {
  return new Intl.NumberFormat(currencyLocale, {
    style: "currency",
    currency: currencyCode,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatKenyanDateTime(value = new Date()) {
  return new Intl.DateTimeFormat(currencyLocale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(value);
}

export function formatKenyanDate(value = new Date()) {
  return new Intl.DateTimeFormat(currencyLocale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone,
  }).format(value);
}

export function formatKenyanTime(value = new Date()) {
  return new Intl.DateTimeFormat(currencyLocale, {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(value);
}

export type KenyaStation = {
  id?: string;
  code?: string;
  name: string;
  location: string;
  parcels: number;
  capacity: number;
  manager: string;
  status: "Open" | "Busy" | "Closed";
  county?: string;
  phone?: string;
  email?: string;
  operatingHours?: string;
  mpesaTill?: string;
};

export const initialStations: KenyaStation[] = [
  "Nairobi",
  "Ruiru",
  "Thika",
  "Mwea 1",
  "Mwea 2",
  "Mwea 3",
  "Mwea 4",
  "Embu Main",
  "Embu Stage",
  "Siakago",
  "Voi",
  "Kitui",
  "Kaewa",
  "Kabati",
  "Kanyonyo",
  "Mtwapa",
  "Mombasa",
  "Kilifi",
  "Malindi",
  "Karurumo",
  "Ishiara",
  "Runyenjes",
  "Kathwana",
  "Tunyai",
  "Mitunguu",
  "Chuka",
  "Nkubu",
  "Meru",
].map((name) => ({
  name,
  location: `${name}, Kenya`,
  parcels: 0,
  capacity: 50,
  manager: "Station team",
  status: "Open",
  operatingHours: "Hours not configured",
}));

export const generalFleetRegistrations = [
  "KCT 227A",
  "KDP 674P",
  "KDP 018Q",
  "KDR 819D",
  "KDB 116D",
];

export const mombasaBoundRegistrations = [
  "KCQ 121Y",
  "KCQ 130Y",
  "KDW 865A",
  "KDW 866A",
  "KCE 990Q",
  "KCE 988Q",
  "KBH 004C",
  "KBT 498W",
  "KBU 681H",
];

export const allVehicleRegistrations = [
  ...generalFleetRegistrations,
  ...mombasaBoundRegistrations,
];

export const expenseCategories = [
  "Airtime",
  "Subsistence",
  "Fare",
  "Stationery",
  "Loading & Offloading",
  "Wages",
  "Miscellaneous",
  "Commission",
] as const;

export const incomeCategories = [
  "Shipment charges",
  "Delivery fees",
  "Other income",
] as const;

export type CashflowEntry = {
  id: string;
  type: "Income" | "Expense";
  category: string;
  amount: number;
  date: string;
  station: string;
  reference: string;
  description: string;
};

export const initialCashflowEntries: CashflowEntry[] = [
  {
    id: "cashflow-demo-income-1",
    type: "Income",
    category: "Shipment charges",
    amount: 88500,
    date: "2026-12-18",
    station: "Nairobi",
    reference: "DEMO-INC-001",
    description: "Illustrative shipment income",
  },
  {
    id: "cashflow-demo-income-2",
    type: "Income",
    category: "Delivery fees",
    amount: 16750,
    date: "2026-12-18",
    station: "Mombasa",
    reference: "DEMO-INC-002",
    description: "Illustrative delivery fees",
  },
  {
    id: "cashflow-demo-income-3",
    type: "Income",
    category: "Other income",
    amount: 2500,
    date: "2026-12-18",
    station: "Embu Main",
    reference: "DEMO-INC-003",
    description: "Illustrative other income",
  },
  ...expenseCategories.map((category, index) => ({
    id: `cashflow-demo-expense-${index + 1}`,
    type: "Expense" as const,
    category,
    amount: [1200, 3500, 2400, 850, 6800, 28000, 900, 2400][index],
    date: "2026-12-18",
    station: ["Nairobi", "Mombasa", "Thika", "Embu Main", "Mombasa", "Nairobi", "Ruiru", "Mwea 1"][index],
    reference: `DEMO-EXP-${String(index + 1).padStart(3, "0")}`,
    description: `Illustrative ${category.toLowerCase()} expense`,
  })),
];
