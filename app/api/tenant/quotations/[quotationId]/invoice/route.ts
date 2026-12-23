import { randomUUID } from "node:crypto";
import { moduleByTitle } from "@/app/data/module-catalog";
import {
  apiJson,
  handleApiError,
  optionalText,
  requireTenantApiContext,
  TenantApiError,
  withTenantTransaction,
} from "@/app/lib/tenant-api";

export async function POST(
  request: Request,
  context: { params: Promise<{ quotationId: string }> },
) {
  const apiContext = await requireTenantApiContext(request, "modules:write");
  if (apiContext instanceof Response) return apiContext;

  const { quotationId } = await context.params;
  const quotationModule = moduleByTitle.get("Quotations");
  const invoiceModule = moduleByTitle.get("Invoices");
  const customerModuleKeys = ["All Customers", "Individual Customers", "Corporate Accounts"]
    .map((title) => moduleByTitle.get(title)?.key)
    .filter((key): key is string => Boolean(key));
  if (!quotationModule || !invoiceModule || customerModuleKeys.length === 0) {
    return apiJson({ error: "Sales & Billing workspaces are not configured." }, 500);
  }

  try {
    const result = await withTenantTransaction(apiContext.database, async (client) => {
      const quotationResult = await client.query<{
        amount_kes: string | number;
        fields: Record<string, string>;
        name: string;
        notes: string;
        reference: string;
        status: string;
        location: string;
      }>(
        `SELECT amount_kes, fields, name, notes, reference, status, location
         FROM module_records
         WHERE id = $1 AND module_key = $2
         FOR UPDATE`,
        [quotationId, quotationModule.key],
      );
      const quotation = quotationResult.rows[0];
      if (!quotation) throw new TenantApiError("Quotation was not found.", 404);
      if (apiContext.stationAssignment) {
        const quotationStation = String(
          quotation.fields.location || quotation.fields.station || quotation.location || "",
        ).trim().toLowerCase();
        if (quotationStation !== apiContext.stationAssignment.name.toLowerCase()) {
          throw new TenantApiError("Station-assigned accounts can only invoice quotations for their assigned station.", 403);
        }
      }
      if (quotation.status !== "Accepted") {
        throw new TenantApiError("Only accepted quotations can be invoiced.", 409);
      }

      const existingInvoice = await client.query<{ id: string; reference: string }>(
        `SELECT id, reference, location, fields
         FROM module_records
         WHERE module_key = $1 AND fields->>'quotationId' = $2
           AND (
             NOT $3::BOOLEAN
             OR COALESCE(NULLIF(fields->>'location', ''), NULLIF(fields->>'station', ''), NULLIF(location, '')) = $4
           )
         LIMIT 1`,
        [invoiceModule.key, quotationId, Boolean(apiContext.stationAssignment), apiContext.stationAssignment?.name ?? ""],
      );
      if (existingInvoice.rows[0]) {
        return { ...existingInvoice.rows[0], created: false };
      }

      const customerId = optionalText(quotation.fields.customerId, 100);
      if (!customerId) {
        throw new TenantApiError("The quotation needs a customer account before it can be invoiced.", 409);
      }
      const customer = await client.query<{ name: string }>(
        `SELECT name
         FROM module_records
         WHERE id = $1 AND module_key = ANY($2::TEXT[])`,
        [customerId, customerModuleKeys],
      );
      if (!customer.rows[0]) {
        throw new TenantApiError("The quotation's customer account is no longer available.", 409);
      }

      const amount = Number(quotation.amount_kes);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new TenantApiError("The quotation must have a positive amount before it can be invoiced.", 409);
      }

      const id = randomUUID();
      const issueDate = new Date().toISOString().slice(0, 10);
      const invoiceReference = `INV-${issueDate.replace(/-/g, "")}-${id.slice(0, 8).toUpperCase()}`;
      const invoiceName = `Invoice from ${quotation.reference || quotation.name}`;
      const invoiceNotes = quotation.notes || quotation.fields.notes || "";
      await client.query(
        `INSERT INTO module_records
           (id, module_key, name, reference, status, owner, location, amount_kes, notes, fields, created_by_user_id)
         VALUES (
           $1, $2, $3, $4, 'Awaiting payment', $5, $12, $6, $7,
           jsonb_build_object(
             'customerId', $8::TEXT,
             'quotationId', $9::TEXT,
             'location', $12::TEXT,
             'serviceType', $10::TEXT,
             'issueDate', CURRENT_DATE::TEXT,
             'dueDate', (CURRENT_DATE + INTERVAL '30 days')::DATE::TEXT
           ),
           $11
         )`,
        [
          id,
          invoiceModule.key,
          invoiceName,
          invoiceReference,
          customer.rows[0].name,
          amount,
          invoiceNotes,
          customerId,
          quotationId,
          quotation.fields.serviceType || "",
          apiContext.user.id,
          apiContext.stationAssignment?.name ?? "",
        ],
      );
      return { id, reference: invoiceReference, created: true };
    });

    return apiJson(result, result.created ? 201 : 200);
  } catch (error) {
    return handleApiError(error);
  }
}
