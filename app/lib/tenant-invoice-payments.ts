import type { PoolClient } from "pg";
import { moduleByTitle } from "@/app/data/module-catalog";
import { TenantApiError } from "@/app/lib/tenant-api";

type CustomerPaymentInput = {
  invoiceId: string;
  customerId: string;
  amount: number;
  status: string;
  paymentId?: string;
};

function getModuleKey(title: string) {
  const module = moduleByTitle.get(title);
  if (!module) throw new Error(`Missing module configuration: ${title}`);
  return module.key;
}

export async function validateCustomerInvoicePayment(
  client: PoolClient,
  payment: CustomerPaymentInput,
) {
  const invoice = await client.query<{
    amount_kes: string | number;
    fields: Record<string, string>;
    status: string;
  }>(
    `SELECT amount_kes, fields, status
     FROM module_records
     WHERE id = $1 AND module_key = $2
     FOR UPDATE`,
    [payment.invoiceId, getModuleKey("Invoices")],
  );
  const invoiceRecord = invoice.rows[0];
  if (!invoiceRecord) {
    throw new TenantApiError("Select a valid customer invoice.", 400);
  }
  const customerModuleKeys = [
    getModuleKey("All Customers"),
    getModuleKey("Individual Customers"),
    getModuleKey("Corporate Accounts"),
  ];
  const customer = await client.query<{
    fields: Record<string, string>;
    name: string;
  }>(
    `SELECT name, fields
     FROM module_records
     WHERE id = $1 AND module_key = ANY($2::TEXT[])`,
    [payment.customerId, customerModuleKeys],
  );
  const customerRecord = customer.rows[0];
  if (!customerRecord) {
    throw new TenantApiError("Select a valid customer account.", 400);
  }
  const invoiceEmail = (invoiceRecord.fields.customerEmail ?? invoiceRecord.fields.senderEmail ?? "").trim().toLowerCase();
  const customerEmail = (customerRecord.fields.email ?? "").trim().toLowerCase();
  const normalizePhone = (value: string) => {
    const digits = value.replace(/\D/g, "");
    if (digits.length === 9) return `254${digits}`;
    if (digits.length === 10 && digits.startsWith("0")) return `254${digits.slice(1)}`;
    return digits;
  };
  const invoicePhone = invoiceRecord.fields.customerPhone ?? invoiceRecord.fields.senderPhone ?? "";
  const customerPhone = customerRecord.fields.phone ?? "";
  const sameCustomer = invoiceRecord.fields.customerId
    ? invoiceRecord.fields.customerId === payment.customerId
    : Boolean(
        (invoiceEmail && customerEmail && invoiceEmail === customerEmail)
        || (invoicePhone && customerPhone && normalizePhone(invoicePhone) === normalizePhone(customerPhone)),
      );
  if (!sameCustomer) {
    throw new TenantApiError("The selected invoice belongs to a different customer.", 409);
  }
  if (invoiceRecord.status === "Cancelled") {
    throw new TenantApiError("A cancelled invoice cannot receive a payment.", 409);
  }
  if (payment.status === "Verified" && invoiceRecord.status === "Draft") {
    throw new TenantApiError("Issue the invoice before verifying a payment.", 409);
  }

  const settled = await client.query<{ total: string | number }>(
    `SELECT COALESCE(SUM(amount_kes), 0) AS total
     FROM module_records
     WHERE module_key = $1
       AND fields->>'invoiceId' = $2
       AND status = 'Verified'
       AND ($3::TEXT IS NULL OR id <> $3)`,
    [getModuleKey("Payments"), payment.invoiceId, payment.paymentId ?? null],
  );
  const existingTotal = Number(settled.rows[0]?.total ?? 0);
  const projectedTotal = existingTotal + (payment.status === "Verified" ? payment.amount : 0);
  if (projectedTotal > Number(invoiceRecord.amount_kes) + 0.000001) {
    throw new TenantApiError("This payment exceeds the invoice's outstanding balance.", 409);
  }
}

export async function refreshCustomerInvoiceStatus(
  client: PoolClient,
  invoiceId: string,
) {
  const invoice = await client.query<{
    amount_kes: string | number;
    fields: Record<string, string>;
    status: string;
  }>(
    `SELECT amount_kes, fields, status
     FROM module_records
     WHERE id = $1 AND module_key = $2
     FOR UPDATE`,
    [invoiceId, getModuleKey("Invoices")],
  );
  const invoiceRecord = invoice.rows[0];
  if (!invoiceRecord || invoiceRecord.status === "Draft" || invoiceRecord.status === "Cancelled") {
    return;
  }

  const settled = await client.query<{ total: string | number }>(
    `SELECT COALESCE(SUM(amount_kes), 0) AS total
     FROM module_records
     WHERE module_key = $1
       AND fields->>'invoiceId' = $2
       AND status = 'Verified'`,
    [getModuleKey("Payments"), invoiceId],
  );
  const amountPaid = Number(settled.rows[0]?.total ?? 0);
  const invoiceAmount = Number(invoiceRecord.amount_kes);
  const isPaid = invoiceAmount > 0 && amountPaid >= invoiceAmount;
  const dueDate = invoiceRecord.fields.dueDate;
  const today = new Date().toISOString().slice(0, 10);
  const nextStatus = isPaid || invoiceRecord.fields.paymentStatus === "Paid — manually recorded"
    ? "Paid"
    : dueDate && /^\d{4}-\d{2}-\d{2}$/.test(dueDate) && dueDate < today
      ? "Overdue"
      : "Awaiting payment";

  if (nextStatus !== invoiceRecord.status) {
    await client.query(
      `UPDATE module_records
       SET status = $2, updated_at = NOW()
       WHERE id = $1 AND module_key = $3`,
      [invoiceId, nextStatus, getModuleKey("Invoices")],
    );
  }
}
