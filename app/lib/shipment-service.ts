import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { getCountries, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
import { moduleByTitle } from "../data/module-catalog";
import type { AuthenticatedUser } from "./auth";
import {
  optionalText,
  positiveAmount,
  requiredText,
  TenantApiError,
} from "./tenant-api";

const paymentStatuses = [
  "Paid — manually recorded",
  "Awaiting payment",
  "Pay on collection",
] as const;

const deliveryMethods = ["Station pickup", "Home delivery"] as const;
const supportedPhoneCountries = new Set<string>(getCountries());

export type NewShipmentInput = {
  sender: string;
  recipient: string;
  from: string;
  to: string;
  originStation: string;
  destinationStation: string;
  service: string;
  category: string;
  description: string | null;
  quantity: number;
  weightKg: number | null;
  dimensions: string | null;
  declaredValue: number;
  deliveryMethod: (typeof deliveryMethods)[number];
  expectedDeliveryDate: string | null;
  shippingCharges: number;
  additionalCharges: number;
  discount: number;
  taxRate: number;
  paymentMethod: string | null;
  paymentStatus: (typeof paymentStatuses)[number];
  internalNotes: string | null;
  senderPhone: string | null;
  senderEmail: string | null;
  senderAddress: string | null;
  recipientPhone: string | null;
  recipientEmail: string | null;
  deliveryAddress: string | null;
};

function nullableAmount(value: unknown, label: string) {
  if (value === undefined || value === null || value === "") return 0;
  return positiveAmount(value, label, true);
}

function validDate(value: unknown, label: string) {
  const date = optionalText(value, 10);
  if (!date) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
    throw new TenantApiError(`${label} must be a valid calendar date.`);
  }
  return date;
}

function isPhoneCountry(value: string): value is CountryCode {
  return supportedPhoneCountries.has(value);
}

function normalizedPhone(value: unknown, countryValue: unknown, label: string) {
  const phone = optionalText(value, 40);
  if (!phone) return null;

  const country = countryValue === undefined || countryValue === null || countryValue === ""
    ? "KE"
    : typeof countryValue === "string" && isPhoneCountry(countryValue)
      ? countryValue
      : null;
  if (!country) {
    throw new TenantApiError(`${label} country is not supported.`);
  }

  const parsed = parsePhoneNumberFromString(phone, country);
  if (!parsed || !parsed.isValid()) {
    throw new TenantApiError(`${label} must be a valid phone number.`);
  }
  return parsed.number;
}

export function parseShipmentInput(value: Record<string, unknown>): NewShipmentInput {
  const sender = requiredText(value.sender, "Sender name", 160);
  const recipient = requiredText(value.recipient, "Recipient name", 160);
  const originStation = requiredText(value.originStation, "Origin station", 120);
  const destinationStation = requiredText(value.destinationStation, "Destination station", 120);
  const from = requiredText(value.from ?? originStation, "Origin", 120);
  const to = requiredText(value.to ?? destinationStation, "Destination", 120);
  const service = requiredText(value.service ?? "Standard", "Service type", 80);
  const category = requiredText(value.category ?? "Parcel", "Parcel category", 80);
  const quantity = Number(value.quantity ?? 1);
  const weightKg = value.weightKg === undefined || value.weightKg === null || value.weightKg === ""
    ? null
    : Number(value.weightKg);
  const shippingCharges = positiveAmount(value.shippingCharges, "Shipping charges", true);
  const additionalCharges = nullableAmount(value.additionalCharges, "Additional charges");
  const discount = nullableAmount(value.discount, "Discount");
  const declaredValue = nullableAmount(value.declaredValue, "Declared value");
  const taxRate = nullableAmount(value.taxRate, "Tax rate");
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10000) {
    throw new TenantApiError("Quantity must be a whole number from 1 to 10,000.");
  }
  if (weightKg !== null && (!Number.isFinite(weightKg) || weightKg < 0 || weightKg > 100000)) {
    throw new TenantApiError("Weight must be a non-negative number.");
  }
  if (taxRate > 100) throw new TenantApiError("Tax rate cannot exceed 100%.");
  if (shippingCharges + additionalCharges < discount) {
    throw new TenantApiError("Discount cannot exceed the shipment charges.");
  }

  const paymentStatus = value.paymentStatus ?? "Awaiting payment";
  if (!paymentStatuses.includes(paymentStatus as (typeof paymentStatuses)[number])) {
    throw new TenantApiError("Choose a supported payment status.");
  }
  const deliveryMethod = value.deliveryMethod ?? "Station pickup";
  if (!deliveryMethods.includes(deliveryMethod as (typeof deliveryMethods)[number])) {
    throw new TenantApiError("Choose a supported delivery method.");
  }
  if (deliveryMethod === "Home delivery" && !optionalText(value.deliveryAddress, 500)) {
    throw new TenantApiError("A delivery address is required for home delivery.");
  }

  return {
    sender,
    recipient,
    from,
    to,
    originStation,
    destinationStation,
    service,
    category,
    description: optionalText(value.description, 1000),
    quantity,
    weightKg,
    dimensions: optionalText(value.dimensions, 120),
    declaredValue,
    deliveryMethod: deliveryMethod as (typeof deliveryMethods)[number],
    expectedDeliveryDate: validDate(value.expectedDeliveryDate, "Expected delivery date"),
    shippingCharges,
    additionalCharges,
    discount,
    taxRate,
    paymentMethod: optionalText(value.paymentMethod, 80),
    paymentStatus: paymentStatus as (typeof paymentStatuses)[number],
    internalNotes: optionalText(value.internalNotes, 2000),
    senderPhone: normalizedPhone(value.senderPhone, value.senderPhoneCountry, "Sender phone"),
    senderEmail: optionalText(value.senderEmail, 254),
    senderAddress: optionalText(value.senderAddress, 500),
    recipientPhone: normalizedPhone(value.recipientPhone, value.recipientPhoneCountry, "Recipient phone"),
    recipientEmail: optionalText(value.recipientEmail, 254),
    deliveryAddress: optionalText(value.deliveryAddress, 500),
  };
}

export async function insertShipment(
  client: PoolClient,
  user: AuthenticatedUser,
  input: NewShipmentInput,
) {
  const stations = await client.query<{ id: string; name: string; status: string }>(
    `SELECT id, name, status
     FROM stations
     WHERE name = ANY($1::TEXT[])`,
    [[input.originStation, input.destinationStation]],
  );
  const origin = stations.rows.find((station) => station.name === input.originStation);
  const destination = stations.rows.find((station) => station.name === input.destinationStation);
  if (!origin || !destination) {
    throw new TenantApiError("Choose origin and destination from the configured station list.");
  }
  if (origin.status === "closed" || destination.status === "closed") {
    throw new TenantApiError("Shipments cannot use a closed station.");
  }

  const year = new Date().getFullYear();
  const counter = await client.query<{ allocated: string }>(
    `INSERT INTO waybill_counters (calendar_year, next_value)
     VALUES ($1, 2)
     ON CONFLICT (calendar_year) DO UPDATE
       SET next_value = waybill_counters.next_value + 1
     RETURNING next_value - 1 AS allocated`,
    [year],
  );
  const waybill = `NNC-${year}-${String(counter.rows[0].allocated).padStart(5, "0")}`;
  const shipmentId = randomUUID();
  const subtotal = input.shippingCharges + input.additionalCharges - input.discount;
  const tax = Math.round(subtotal * input.taxRate) / 100;
  const total = Math.round((subtotal + tax) * 100) / 100;

  await client.query(
    `INSERT INTO shipments (
       id, waybill_no, sender_name, sender_phone, sender_email, sender_address,
       recipient_name, recipient_phone, recipient_email, delivery_address,
       origin_station_id, destination_station_id, service_type, status, category,
       description, quantity, weight_kg, dimensions, declared_value, delivery_method,
       expected_delivery_at, shipping_charges, additional_charges, discount, tax,
       payment_method, payment_status, internal_notes, created_by_user_id
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'Booked', $14,
       $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29
     )`,
    [
      shipmentId,
      waybill,
      input.sender,
      input.senderPhone,
      input.senderEmail,
      input.senderAddress,
      input.recipient,
      input.recipientPhone,
      input.recipientEmail,
      input.deliveryAddress,
      origin.id,
      destination.id,
      input.service,
      input.category,
      input.description,
      input.quantity,
      input.weightKg,
      input.dimensions,
      input.declaredValue,
      input.deliveryMethod,
      input.expectedDeliveryDate,
      input.shippingCharges,
      input.additionalCharges,
      input.discount,
      tax,
      input.paymentMethod,
      input.paymentStatus === "Paid — manually recorded" ? "Paid" : "Awaiting payment",
      input.internalNotes,
      user.id,
    ],
  );
  await client.query(
    `INSERT INTO shipment_events
       (id, shipment_id, status, detail, location, actor_user_id, actor_name)
     VALUES ($1, $2, 'Booked', $3, $4, $5, $6)`,
    [
      randomUUID(),
      shipmentId,
      "Shipment booking received; waybill assigned.",
      `${origin.name}, Kenya`,
      user.id,
      user.fullName,
    ],
  );

  const invoiceModule = moduleByTitle.get("Invoices");
  if (invoiceModule) {
    await client.query(
      `INSERT INTO module_records
         (id, module_key, name, reference, status, owner, location, amount_kes, notes, fields, created_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::JSONB, $11)`,
      [
        `invoice-${waybill}`,
        invoiceModule.key,
        `Shipment invoice · ${waybill}`,
        waybill,
        input.paymentStatus,
        input.sender,
        destination.name,
        total,
        input.paymentStatus === "Paid — manually recorded"
          ? "Marked paid manually; payment has not been verified by a provider."
          : "Generated with the shipment booking.",
        JSON.stringify({
          customer: input.sender,
          senderPhone: input.senderPhone ?? "",
          senderEmail: input.senderEmail ?? "",
          waybill,
          service: input.service,
          subtotal: String(subtotal),
          tax: String(tax),
          total: String(total),
          paymentStatus: input.paymentStatus,
        }),
        user.id,
      ],
    );
  }

  if (input.paymentStatus === "Paid — manually recorded") {
    const category = await client.query<{ id: string }>(
      `SELECT id FROM finance_categories
       WHERE category_name = 'Shipment charges' AND entry_type = 'income'`,
    );
    if (category.rows[0]) {
      await client.query(
        `INSERT INTO financial_entries
           (id, entry_type, category_id, amount_kes, station_id, shipment_id, reference, description, recorded_by_user_id)
         VALUES ($1, 'income', $2, $3, $4, $5, $6, $7, $8)`,
        [
          randomUUID(),
          category.rows[0].id,
          total,
          destination.id,
          shipmentId,
          waybill,
          `Manually recorded shipment charges for ${waybill}; not provider verified.`,
          user.id,
        ],
      );
    }
  }

  return { id: shipmentId, waybill, amount: total };
}
