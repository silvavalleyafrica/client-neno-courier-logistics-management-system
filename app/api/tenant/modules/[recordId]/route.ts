import { moduleByKey, moduleByTitle } from "@/app/data/module-catalog";
import { assertUniqueEmployeeEmail, employeeContactFields, loadActiveDriverEmployee } from "@/app/lib/tenant-employees";
import { syncEmployeePlatformAccess } from "@/app/lib/employee-platform-access";
import {
  refreshCustomerInvoiceStatus,
  validateCustomerInvoicePayment,
} from "@/app/lib/tenant-invoice-payments";
import {
  refreshSupplierInvoiceStatus,
  validateSupplierInvoicePayment,
} from "@/app/lib/tenant-supplier-invoice-payments";
import { publishTenantPayment } from "@/app/lib/realtime";
import { assignDriverToVehicle } from "@/app/lib/tenant-vehicle-assignments";
import {
  isInventoryMovementModule,
  synchronizeInventoryStock,
} from "@/app/lib/tenant-inventory";
import { synchronizeAssetDisposal } from "@/app/lib/tenant-assets";
import { isOrganizationAdministrator } from "@/app/lib/tenant-permissions";
import {
  apiJson,
  handleApiError,
  isRecord,
  optionalText,
  positiveAmount,
  readJsonBody,
  requiredText,
  requireTenantApiContext,
  TenantApiError,
  withTenantTransaction,
} from "@/app/lib/tenant-api";

function parseFields(value: unknown) {
  if (!isRecord(value) || Object.keys(value).length > 100) {
    throw new TenantApiError("Record fields must be a JSON object with at most 100 fields.");
  }
  const fields: Record<string, string> = {};
  for (const [key, fieldValue] of Object.entries(value)) {
    if (typeof fieldValue !== "string" || key.length > 120 || fieldValue.length > 5000) {
      throw new TenantApiError("Record field values must be text no longer than 5,000 characters.");
    }
    fields[key] = fieldValue;
  }
  return fields;
}

function parseVehicle(input: Record<string, unknown>, fields: Record<string, string>) {
  const registration = requiredText(
    fields["Vehicle registration"] ?? fields.vehicleType ?? input.name,
    "Vehicle registration",
    20,
  ).toUpperCase();
  if (!/^[A-Z]{3}\s\d{3}[A-Z]$/.test(registration)) {
    throw new TenantApiError("Enter a valid Kenyan vehicle registration, such as KCT 227A.");
  }
  const status = requiredText(input.status, "Vehicle status", 40).toLowerCase();
  if (!["active", "busy", "maintenance", "retired"].includes(status)) {
    throw new TenantApiError("Vehicle status must be Active, Busy, Maintenance, or Retired.");
  }
  return {
    registration,
    routeGroup: optionalText(fields["Fleet assignment"] ?? fields.route ?? input.location, 160) ?? "Kenya network",
    driverEmployeeId: requiredText(fields.assignedDriver ?? fields.driverEmployeeId, "Assigned driver", 100),
    status,
    notes: optionalText(input.notes, 2000),
  };
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ recordId: string }> },
) {
  const apiContext = await requireTenantApiContext(request, "modules:write");
  if (apiContext instanceof Response) return apiContext;

  const body = await readJsonBody(request);
  if (body.error) return body.error;
  const input = body.value;
  const { recordId } = await context.params;

  try {
    const moduleKey = requiredText(input.moduleKey, "Workspace", 100);
    const moduleEntry = moduleByKey.get(moduleKey);
    if (!moduleEntry || moduleEntry.standalone) throw new TenantApiError("Choose a supported staff workspace.");
    if (recordId.startsWith("vehicle-")) {
      if (moduleEntry.title !== "Vehicles") throw new TenantApiError("Record was not found.", 404);
    } else {
      const actualRecord = await apiContext.database.query<{ module_key: string }>(
        "SELECT module_key FROM module_records WHERE id = $1",
        [recordId],
      );
      if (!actualRecord.rows[0] || actualRecord.rows[0].module_key !== moduleKey) {
        throw new TenantApiError("Record was not found.", 404);
      }
    }
    const fields = parseFields(input.fields ?? {});
    if (moduleEntry.title === "Employees") {
      const currentEmployee = await apiContext.database.query<{ fields: Record<string, string> }>(
        "SELECT fields FROM module_records WHERE id = $1 AND module_key = $2",
        [recordId, moduleKey],
      );
      if (!isOrganizationAdministrator(apiContext.user)) {
        if (fields.accessPermissions !== undefined) {
          throw new TenantApiError("Organization administrator access is required to set resource permissions.", 403);
        }
        if (currentEmployee.rows[0]?.fields.accessPermissions) {
          fields.accessPermissions = currentEmployee.rows[0].fields.accessPermissions;
        }
      }
    }
    if (apiContext.stationAssignment) {
      const current = await apiContext.database.query<{
        module_key: string;
        location: string;
        fields: Record<string, string>;
      }>(
        "SELECT module_key, location, fields FROM module_records WHERE id = $1",
        [recordId],
      );
      const existing = current.rows[0];
      if (!existing || existing.module_key !== moduleKey) {
        throw new TenantApiError("Record was not found.", 404);
      }
      const stationName = apiContext.stationAssignment.name.toLowerCase();
      const existingStation = String(existing.fields.location || existing.fields.station || existing.location || "").trim().toLowerCase();
      const targetStation = String(fields.location || fields.station || input.location || "").trim().toLowerCase();
      if (existingStation !== stationName || targetStation !== stationName) {
        throw new TenantApiError("Station-assigned accounts can only update records for their assigned station.", 403);
      }
      if (fields.platformAccess === "true") {
        throw new TenantApiError("Station-scoped accounts cannot enable workspace-wide platform access.", 403);
      }
    }

    if (recordId.startsWith("vehicle-") && moduleEntry.title === "Vehicles") {
      const originalRegistration = decodeURIComponent(recordId.slice("vehicle-".length));
      const vehicle = parseVehicle(input, fields);
      const updated = await withTenantTransaction(apiContext.database, async (client) => {
        const driver = await loadActiveDriverEmployee(client, vehicle.driverEmployeeId);
        const used = await client.query<{ used: boolean }>(
          `SELECT EXISTS (
             SELECT 1 FROM manifests WHERE vehicle_registration = $1
           ) AS used`,
          [originalRegistration],
        );
        if (used.rows[0]?.used && vehicle.registration !== originalRegistration) {
          throw new TenantApiError("A vehicle assigned to a manifest cannot change its registration.", 409);
        }
        const result = await client.query(
          `UPDATE vehicles
           SET registration = $2,
               route_group = $3,
               status = $4,
               notes = $5,
               default_driver_name = $6,
               default_driver_phone = $7,
               driver_employee_id = $8,
               updated_at = NOW()
           WHERE registration = $1
           RETURNING registration`,
          [
            originalRegistration,
            vehicle.registration,
            vehicle.routeGroup,
            vehicle.status,
            vehicle.notes,
            driver.name,
            driver.phone,
            vehicle.driverEmployeeId,
          ],
        );
        if (!result.rows[0]) throw new TenantApiError("Vehicle was not found.", 404);
        return { id: `vehicle-${vehicle.registration}` };
      });
      return apiJson(updated);
    }

    const name = requiredText(input.name, "Record name", 240);
    const reference = optionalText(input.reference, 160) ?? "";
    const status = requiredText(input.status, "Record status", 100);
    const owner = optionalText(input.owner, 160) ?? "";
    const location = optionalText(input.location, 240) ?? "";
    const amount = input.amount === undefined || input.amount === null || input.amount === ""
      ? 0
      : positiveAmount(input.amount, "Record amount", true);
    const notes = optionalText(input.notes, 5000) ?? "";
    if (moduleEntry.title === "Vehicle Assignments") {
      const updated = await withTenantTransaction(apiContext.database, async (client) => {
        const existing = await client.query<{ fields: Record<string, string> }>(
          `SELECT fields
           FROM module_records
           WHERE id = $1 AND module_key = $2
           FOR UPDATE`,
          [recordId, moduleKey],
        );
        if (!existing.rows[0]) throw new TenantApiError("Vehicle assignment was not found.", 404);
        await assignDriverToVehicle(
          client,
          moduleKey,
          fields,
          recordId,
          existing.rows[0].fields,
        );
        await client.query(
          `UPDATE module_records
           SET name = $3,
               reference = $4,
               status = 'Active',
               owner = $5,
               location = $6,
               amount_kes = 0,
               notes = '',
               fields = $7::JSONB,
               updated_at = NOW()
           WHERE id = $1 AND module_key = $2`,
          [
            recordId,
            moduleKey,
            name,
            reference,
            owner,
            location,
            JSON.stringify(fields),
          ],
        );
        return { id: recordId };
      });
      return apiJson(updated);
    }
    if (moduleEntry.title === "Employees") {
      const { email } = employeeContactFields(fields);
      await assertUniqueEmployeeEmail(apiContext.database, email, recordId);
    }

    if (moduleEntry.title === "Payments") {
      const customerId = requiredText(fields.customerId, "Customer account", 100);
      const invoiceId = optionalText(fields.invoiceId, 100);
      if (amount <= 0) {
        throw new TenantApiError("Payment amount must be a positive amount.");
      }
      if (!["Recorded — unverified", "Verified", "Reversed"].includes(status)) {
        throw new TenantApiError("Choose a valid payment reconciliation status.");
      }

      const updated = await withTenantTransaction(apiContext.database, async (client) => {
        const existing = await client.query<{
          fields: Record<string, string>;
          module_key: string;
        }>(
          `SELECT module_key, fields
           FROM module_records
           WHERE id = $1
           FOR UPDATE`,
          [recordId],
        );
        if (!existing.rows[0] || existing.rows[0].module_key !== moduleKey) {
          throw new TenantApiError("Payment record was not found.", 404);
        }

        const previousInvoiceId = optionalText(existing.rows[0].fields.invoiceId, 100);
        const affectedInvoiceIds = Array.from(
          new Set([previousInvoiceId, invoiceId].filter((value): value is string => Boolean(value))),
        ).sort();
        const invoiceModuleKey = moduleByTitle.get("Invoices")?.key;
        if (!invoiceModuleKey && affectedInvoiceIds.length > 0) {
          throw new TenantApiError("Customer invoice workspace is unavailable.", 500);
        }
        for (const affectedInvoiceId of affectedInvoiceIds) {
          await client.query(
            `SELECT id
             FROM module_records
             WHERE id = $1 AND module_key = $2
             FOR UPDATE`,
            [affectedInvoiceId, invoiceModuleKey],
          );
        }
        if (invoiceId) {
          await validateCustomerInvoicePayment(client, {
            invoiceId,
            customerId,
            amount,
            status,
            paymentId: recordId,
          });
        }

        await client.query(
          `UPDATE module_records
           SET module_key = $2,
               name = $3,
               reference = $4,
               status = $5,
               owner = $6,
               location = $7,
               amount_kes = $8,
               notes = $9,
               fields = $10::JSONB,
               updated_at = NOW()
           WHERE id = $1`,
          [
            recordId,
            moduleKey,
            name,
            reference,
            status,
            owner,
            location,
            amount,
            notes,
            JSON.stringify(fields),
          ],
        );
        for (const affectedInvoiceId of affectedInvoiceIds) {
          await refreshCustomerInvoiceStatus(client, affectedInvoiceId);
        }
        return { id: recordId };
      });
      void publishTenantPayment({
        tenantId: apiContext.user.tenantId,
        database: apiContext.database,
        stationName: fields.location || fields.station || location,
        paymentKind: "customer",
        reference: reference || name,
        amountKes: amount,
        status,
      }).catch((error: unknown) => {
        console.error(
          "Customer payment realtime alert could not be published:",
          error instanceof Error ? error.name : "Unknown error",
        );
      });
      return apiJson(updated);
    }

    if (moduleEntry.title === "Supplier Payments") {
      const supplierId = requiredText(fields.supplierId, "Supplier", 100);
      const invoiceId = optionalText(fields.invoiceId, 100);
      if (amount <= 0) {
        throw new TenantApiError("Payment amount must be a positive amount.");
      }

      const updated = await withTenantTransaction(apiContext.database, async (client) => {
        const existing = await client.query<{
          fields: Record<string, string>;
          module_key: string;
        }>(
          `SELECT module_key, fields
           FROM module_records
           WHERE id = $1
           FOR UPDATE`,
          [recordId],
        );
        if (!existing.rows[0] || existing.rows[0].module_key !== moduleKey) {
          throw new TenantApiError("Supplier payment record was not found.", 404);
        }

        const previousInvoiceId = optionalText(existing.rows[0].fields.invoiceId, 100);
        const affectedInvoiceIds = Array.from(
          new Set([previousInvoiceId, invoiceId].filter((value): value is string => Boolean(value))),
        ).sort();
        const supplierInvoiceModuleKey = moduleByTitle.get("Supplier Invoices")?.key;
        if (!supplierInvoiceModuleKey && affectedInvoiceIds.length > 0) {
          throw new TenantApiError("Supplier invoice workspace is unavailable.", 500);
        }
        for (const affectedInvoiceId of affectedInvoiceIds) {
          await client.query(
            `SELECT id
             FROM module_records
             WHERE id = $1 AND module_key = $2
             FOR UPDATE`,
            [affectedInvoiceId, supplierInvoiceModuleKey],
          );
        }
        await validateSupplierInvoicePayment(client, {
          invoiceId: invoiceId ?? undefined,
          supplierId,
          amount,
          status,
          paymentId: recordId,
        });

        await client.query(
          `UPDATE module_records
           SET module_key = $2,
               name = $3,
               reference = $4,
               status = $5,
               owner = $6,
               location = $7,
               amount_kes = $8,
               notes = $9,
               fields = $10::JSONB,
               updated_at = NOW()
           WHERE id = $1`,
          [
            recordId,
            moduleKey,
            name,
            reference,
            status,
            owner,
            location,
            amount,
            notes,
            JSON.stringify(fields),
          ],
        );
        for (const affectedInvoiceId of affectedInvoiceIds) {
          await refreshSupplierInvoiceStatus(client, affectedInvoiceId);
        }
        return { id: recordId };
      });
      void publishTenantPayment({
        tenantId: apiContext.user.tenantId,
        database: apiContext.database,
        stationName: fields.location || fields.station || location,
        paymentKind: "supplier",
        reference: reference || name,
        amountKes: amount,
        status,
      }).catch((error: unknown) => {
        console.error(
          "Supplier payment realtime alert could not be published:",
          error instanceof Error ? error.name : "Unknown error",
        );
      });
      return apiJson(updated);
    }

    if (moduleEntry.title === "Asset Disposal") {
      const updated = await withTenantTransaction(apiContext.database, async (client) => {
        const existing = await client.query<{
          module_key: string;
          status: string;
          fields: Record<string, string>;
        }>(
          `SELECT module_key, status, fields
           FROM module_records
           WHERE id = $1
           FOR UPDATE`,
          [recordId],
        );
        if (!existing.rows[0] || existing.rows[0].module_key !== moduleKey) {
          throw new TenantApiError("Asset disposal record was not found.", 404);
        }

        const disposalFields = await synchronizeAssetDisposal(client, {
          status,
          fields,
          previousStatus: existing.rows[0].status,
          previousFields: existing.rows[0].fields,
        });
        await client.query(
          `UPDATE module_records
           SET name = $3,
               reference = $4,
               status = $5,
               owner = $6,
               location = $7,
               amount_kes = $8,
               notes = $9,
               fields = $10::JSONB,
               updated_at = NOW()
           WHERE id = $1 AND module_key = $2`,
          [
            recordId,
            moduleKey,
            name,
            reference,
            status,
            owner,
            location,
            amount,
            notes,
            JSON.stringify(disposalFields),
          ],
        );
        return { id: recordId };
      });
      return apiJson(updated);
    }

    const existingRecord = await apiContext.database.query<{ module_key: string }>(
      "SELECT module_key FROM module_records WHERE id = $1",
      [recordId],
    );
    if (!existingRecord.rows[0]) {
      throw new TenantApiError("Record was not found.", 404);
    }
    const existingModule = moduleByKey.get(existingRecord.rows[0].module_key);
    if (
      isInventoryMovementModule(existingModule?.title)
      || isInventoryMovementModule(moduleEntry.title)
    ) {
      if (existingRecord.rows[0].module_key !== moduleKey) {
        throw new TenantApiError("Inventory records cannot be moved to another workspace.", 409);
      }
      const updated = await withTenantTransaction(apiContext.database, async (client) => {
        const existing = await client.query<{ module_key: string }>(
          `SELECT module_key
           FROM module_records
           WHERE id = $1
           FOR UPDATE`,
          [recordId],
        );
        if (!existing.rows[0] || existing.rows[0].module_key !== moduleKey) {
          throw new TenantApiError("Inventory record was not found.", 404);
        }
        await client.query(
          `UPDATE module_records
           SET name = $3,
               reference = $4,
               status = $5,
               owner = $6,
               location = $7,
               amount_kes = $8,
               notes = $9,
               fields = $10::JSONB,
               updated_at = NOW()
           WHERE id = $1 AND module_key = $2`,
          [
            recordId,
            moduleKey,
            name,
            reference,
            status,
            owner,
            location,
            amount,
            notes,
            JSON.stringify(fields),
          ],
        );
        await synchronizeInventoryStock(client, {
          id: recordId,
          moduleTitle: moduleEntry.title,
          status,
          fields,
          actorUserId: apiContext.user.id,
        });
        return { id: recordId };
      });
      return apiJson(updated);
    }

    const result = await apiContext.database.query(
      `UPDATE module_records
       SET module_key = $2,
           name = $3,
           reference = $4,
           status = $5,
           owner = $6,
           location = $7,
           amount_kes = $8,
           notes = $9,
           fields = $10::JSONB,
           updated_at = NOW()
       WHERE id = $1`,
      [
        recordId,
        moduleKey,
        name,
        reference,
        status,
        owner,
        location,
        amount,
        notes,
        JSON.stringify(fields),
      ],
    );
    if (result.rowCount === 0) throw new TenantApiError("Record was not found.", 404);
    let platformAccessStatus: string | undefined;
    if (moduleEntry.title === "Employees") {
      const { email } = employeeContactFields(fields);
      const access = await syncEmployeePlatformAccess({
        request,
        user: apiContext.user,
        employeeId: recordId,
        employeeName: name,
        email: email.toLowerCase(),
        fields,
      });
      platformAccessStatus = access.invited
        ? "invited"
        : access.active
          ? "updated"
          : access.pending
            ? "pending"
            : fields.platformAccess === "true"
              ? "enabled"
              : "disabled";
    }
    return apiJson({ id: recordId, ...(platformAccessStatus ? { platformAccessStatus } : {}) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ recordId: string }> },
) {
  const apiContext = await requireTenantApiContext(request, "modules:write");
  if (apiContext instanceof Response) return apiContext;
  const { recordId } = await context.params;

  try {
    if (recordId.startsWith("vehicle-")) {
      const registration = decodeURIComponent(recordId.slice("vehicle-".length));
      const result = await withTenantTransaction(apiContext.database, async (client) => {
        const used = await client.query<{ used: boolean }>(
          `SELECT EXISTS (
             SELECT 1 FROM manifests WHERE vehicle_registration = $1
           ) AS used`,
          [registration],
        );
        if (used.rows[0]?.used) {
          throw new TenantApiError("A vehicle assigned to a manifest cannot be deleted.", 409);
        }
        const deleted = await client.query(
          "DELETE FROM vehicles WHERE registration = $1",
          [registration],
        );
        if (deleted.rowCount === 0) throw new TenantApiError("Vehicle was not found.", 404);
        return { id: recordId };
      });
      return apiJson(result);
    }

    if (apiContext.stationAssignment && recordId.startsWith("vehicle-")) {
      throw new TenantApiError("Station-scoped accounts cannot delete organization-wide fleet records.", 403);
    }
    const record = await apiContext.database.query<{
      fields: Record<string, string>;
      module_key: string;
      name: string;
      location: string;
    }>(
      `SELECT module_key, fields, name, location
       FROM module_records
       WHERE id = $1`,
      [recordId],
    );
    const recordModule = moduleByKey.get(record.rows[0]?.module_key ?? "");
    if (!record.rows[0]) throw new TenantApiError("Record was not found.", 404);
    if (apiContext.stationAssignment) {
      const recordStation = String(
        record.rows[0].fields.location || record.rows[0].fields.station || record.rows[0].location || "",
      ).trim().toLowerCase();
      if (recordStation !== apiContext.stationAssignment.name.toLowerCase()) {
        throw new TenantApiError("Station-assigned accounts can only delete records for their assigned station.", 403);
      }
    }
    if (recordModule?.title === "Employees" && record.rows[0].fields.email) {
      await syncEmployeePlatformAccess({
        request,
        user: apiContext.user,
        employeeId: recordId,
        employeeName: record.rows[0].name,
        email: record.rows[0].fields.email.toLowerCase(),
        fields: { ...record.rows[0].fields, platformAccess: "false" },
      });
    }
    if (recordModule?.title === "Asset Disposal") {
      const deleted = await withTenantTransaction(apiContext.database, async (client) => {
        const existing = await client.query<{
          module_key: string;
          status: string;
          fields: Record<string, string>;
        }>(
          `SELECT module_key, status, fields
           FROM module_records
           WHERE id = $1
           FOR UPDATE`,
          [recordId],
        );
        if (!existing.rows[0] || moduleByKey.get(existing.rows[0].module_key)?.title !== "Asset Disposal") {
          throw new TenantApiError("Asset disposal record was not found.", 404);
        }
        if (existing.rows[0].status === "Completed") {
          await synchronizeAssetDisposal(client, {
            status: "Rejected",
            fields: existing.rows[0].fields,
            previousStatus: existing.rows[0].status,
            previousFields: existing.rows[0].fields,
          });
        }
        await client.query("DELETE FROM module_records WHERE id = $1", [recordId]);
        return { id: recordId };
      });
      return apiJson(deleted);
    }

    if (recordModule?.title === "Payments") {
      const deleted = await withTenantTransaction(apiContext.database, async (client) => {
        const existing = await client.query<{
          fields: Record<string, string>;
          module_key: string;
        }>(
          `SELECT module_key, fields
           FROM module_records
           WHERE id = $1
           FOR UPDATE`,
          [recordId],
        );
        if (!existing.rows[0] || moduleByKey.get(existing.rows[0].module_key)?.title !== "Payments") {
          throw new TenantApiError("Payment record was not found.", 404);
        }

        const invoiceId = optionalText(existing.rows[0].fields.invoiceId, 100);
        if (invoiceId) {
          const invoiceModuleKey = moduleByTitle.get("Invoices")?.key;
          if (!invoiceModuleKey) throw new Error("Missing Invoices module configuration.");
          await client.query(
            `SELECT id
             FROM module_records
             WHERE id = $1 AND module_key = $2
             FOR UPDATE`,
            [invoiceId, invoiceModuleKey],
          );
        }
        await client.query("DELETE FROM module_records WHERE id = $1", [recordId]);
        if (invoiceId) await refreshCustomerInvoiceStatus(client, invoiceId);
        return { id: recordId };
      });
      return apiJson(deleted);
    }

    if (recordModule?.title === "Supplier Payments") {
      const deleted = await withTenantTransaction(apiContext.database, async (client) => {
        const existing = await client.query<{
          fields: Record<string, string>;
          module_key: string;
        }>(
          `SELECT module_key, fields
           FROM module_records
           WHERE id = $1
           FOR UPDATE`,
          [recordId],
        );
        if (!existing.rows[0] || moduleByKey.get(existing.rows[0].module_key)?.title !== "Supplier Payments") {
          throw new TenantApiError("Supplier payment record was not found.", 404);
        }
        const invoiceId = optionalText(existing.rows[0].fields.invoiceId, 100);
        if (invoiceId) {
          const supplierInvoiceModuleKey = moduleByTitle.get("Supplier Invoices")?.key;
          if (!supplierInvoiceModuleKey) throw new Error("Missing Supplier Invoices module configuration.");
          await client.query(
            `SELECT id
             FROM module_records
             WHERE id = $1 AND module_key = $2
             FOR UPDATE`,
            [invoiceId, supplierInvoiceModuleKey],
          );
        }
        await client.query("DELETE FROM module_records WHERE id = $1", [recordId]);
        if (invoiceId) await refreshSupplierInvoiceStatus(client, invoiceId);
        return { id: recordId };
      });
      return apiJson(deleted);
    }

    if (recordModule?.title === "Invoices") {
      const invoiceModuleKey = moduleByTitle.get("Invoices")?.key;
      const paymentModuleKey = moduleByTitle.get("Payments")?.key;
      if (!invoiceModuleKey || !paymentModuleKey) {
        throw new Error("Missing Sales & Billing module configuration.");
      }
      const deleted = await withTenantTransaction(apiContext.database, async (client) => {
        const invoice = await client.query(
          `SELECT id
           FROM module_records
           WHERE id = $1 AND module_key = $2
           FOR UPDATE`,
          [recordId, invoiceModuleKey],
        );
        if (!invoice.rows[0]) throw new TenantApiError("Invoice was not found.", 404);
        const linkedPayment = await client.query<{ linked: boolean }>(
          `SELECT EXISTS (
             SELECT 1
             FROM module_records
             WHERE module_key = $1 AND fields->>'invoiceId' = $2
           ) AS linked`,
          [paymentModuleKey, recordId],
        );
        if (linkedPayment.rows[0]?.linked) {
          throw new TenantApiError("Remove or unlink this invoice's payments before deleting it.", 409);
        }
        await client.query("DELETE FROM module_records WHERE id = $1", [recordId]);
        return { id: recordId };
      });
      return apiJson(deleted);
    }

    if (
      isInventoryMovementModule(recordModule?.title)
      || recordModule?.title === "Products & Items"
      || recordModule?.title === "Warehouses"
    ) {
      const inventoryReference = await apiContext.database.query<{ referenced: boolean }>(
        `SELECT
           EXISTS (
             SELECT 1
             FROM inventory_movements
             WHERE source_record_id = $1
                OR product_id = $1
                OR warehouse_id = $1
           )
           OR EXISTS (
             SELECT 1
             FROM inventory_stock_balances
             WHERE product_id = $1 OR warehouse_id = $1
           ) AS referenced`,
        [recordId],
      );
      if (inventoryReference.rows[0]?.referenced) {
        throw new TenantApiError(
          "This inventory record has stock history or balances and cannot be deleted. Update its status instead.",
          409,
        );
      }
    }

    const assignedVehicle = await apiContext.database.query<{ registration: string }>(
      "SELECT registration FROM vehicles WHERE driver_employee_id = $1 LIMIT 1",
      [recordId],
    );
    if (assignedVehicle.rows[0]) {
      throw new TenantApiError(`This employee is assigned to vehicle ${assignedVehicle.rows[0].registration}. Reassign the vehicle before removing the employee.`, 409);
    }

    const deleted = await apiContext.database.query(
      "DELETE FROM module_records WHERE id = $1",
      [recordId],
    );
    if (deleted.rowCount === 0) throw new TenantApiError("Record was not found.", 404);
    return apiJson({ id: recordId });
  } catch (error) {
    return handleApiError(error);
  }
}
