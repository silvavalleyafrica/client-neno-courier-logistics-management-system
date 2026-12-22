import type { PoolClient } from "pg";
import { moduleByTitle } from "@/app/data/module-catalog";
import { TenantApiError } from "@/app/lib/tenant-api";

type SupplierPaymentInput = {
  invoiceId?: string;
  supplierId: string;
  amount: number;
  status: string;
  paymentId?: string;
};

function moduleKey(title: string) {
  const module = moduleByTitle.get(title);
  if (!module) throw new Error(`Missing module configuration: ${title}`);
  return module.key;
}

export async function validateSupplierInvoicePayment(
  client: PoolClient,
  payment: SupplierPaymentInput,
) {
  if (!["Pending approval", "Approved", "Paid", "Failed", "Reversed"].includes(payment.status)) {
    throw new TenantApiError("Choose a valid supplier payment status.");
  }

  const supplier = await client.query(
    `SELECT id
     FROM module_records
     WHERE id = $1 AND module_key = $2`,
    [payment.supplierId, moduleKey("Suppliers")],
  );
  if (!supplier.rows[0]) {
    throw new TenantApiError("Select a valid supplier.", 400);
  }
  if (!payment.invoiceId) return;

  const invoiceResult = await client.query<{
    amount_kes: string | number;
    fields: Record<string, string>;
    status: string;
  }>(
    `SELECT amount_kes, fields, status
     FROM module_records
     WHERE id = $1 AND module_key = $2
     FOR UPDATE`,
    [payment.invoiceId, moduleKey("Supplier Invoices")],
  );
  const invoice = invoiceResult.rows[0];
  if (!invoice) {
    throw new TenantApiError("Select a valid supplier invoice.", 400);
  }
  if (invoice.fields.supplierId !== payment.supplierId) {
    throw new TenantApiError("The selected invoice belongs to a different supplier.", 409);
  }
  if (invoice.status === "Disputed") {
    throw new TenantApiError("A disputed supplier invoice cannot receive a payment.", 409);
  }
  if (payment.status === "Paid" && !["Approved", "Partially paid", "Paid"].includes(invoice.status)) {
    throw new TenantApiError("Approve the supplier invoice before recording payment.", 409);
  }
  if (payment.status !== "Paid") return;

  const payments = await client.query<{ total: string | number }>(
    `SELECT COALESCE(SUM(amount_kes), 0) AS total
     FROM module_records
     WHERE module_key = $1
       AND fields->>'invoiceId' = $2
       AND status = 'Paid'
       AND ($3::TEXT IS NULL OR id <> $3)`,
    [moduleKey("Supplier Payments"), payment.invoiceId, payment.paymentId ?? null],
  );
  const paidToDate = Number(payments.rows[0]?.total ?? 0);
  if (paidToDate + payment.amount > Number(invoice.amount_kes) + 0.000001) {
    throw new TenantApiError("This payment exceeds the supplier invoice's outstanding balance.", 409);
  }
}

export async function refreshSupplierInvoiceStatus(
  client: PoolClient,
  invoiceId: string,
) {
  const invoiceResult = await client.query<{
    amount_kes: string | number;
    fields: Record<string, string>;
    status: string;
  }>(
    `SELECT amount_kes, fields, status
     FROM module_records
     WHERE id = $1 AND module_key = $2
     FOR UPDATE`,
    [invoiceId, moduleKey("Supplier Invoices")],
  );
  const invoice = invoiceResult.rows[0];
  if (!invoice || invoice.status === "Disputed") return;

  const payments = await client.query<{ total: string | number }>(
    `SELECT COALESCE(SUM(amount_kes), 0) AS total
     FROM module_records
     WHERE module_key = $1
       AND fields->>'invoiceId' = $2
       AND status = 'Paid'`,
    [moduleKey("Supplier Payments"), invoiceId],
  );
  const paidToDate = Number(payments.rows[0]?.total ?? 0);
  const invoiceAmount = Number(invoice.amount_kes);
  const priorBaseStatus = invoice.fields.supplierPaymentBaseStatus;
  const eligibleStatuses = ["Approved", "Partially paid", "Paid"];
  if (!priorBaseStatus && !eligibleStatuses.includes(invoice.status)) return;

  const baseStatus = priorBaseStatus
    || (invoice.status === "Partially paid" || invoice.status === "Paid" ? "Approved" : invoice.status);
  const nextStatus = paidToDate >= invoiceAmount
    ? "Paid"
    : paidToDate > 0
      ? "Partially paid"
      : baseStatus;
  const nextFields = { ...invoice.fields };
  if (paidToDate > 0) nextFields.supplierPaymentBaseStatus = baseStatus;
  else delete nextFields.supplierPaymentBaseStatus;

  if (nextStatus !== invoice.status || priorBaseStatus !== nextFields.supplierPaymentBaseStatus) {
    await client.query(
      `UPDATE module_records
       SET status = $2, fields = $3::JSONB, updated_at = NOW()
       WHERE id = $1 AND module_key = $4`,
      [invoiceId, nextStatus, JSON.stringify(nextFields), moduleKey("Supplier Invoices")],
    );
  }
}
