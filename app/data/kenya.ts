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
