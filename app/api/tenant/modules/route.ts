import { randomUUID } from "node:crypto";
import { moduleByKey } from "@/app/data/module-catalog";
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
import { assignDriverToVehicle } from "@/app/lib/tenant-vehicle-assignments";
import { isOrganizationAdministrator } from "@/app/lib/tenant-permissions";
import { publishTenantPayment } from "@/app/lib/realtime";
import {
  isInventoryMovementModule,
  synchronizeInventoryStock,
} from "@/app/lib/tenant-inventory";
import { synchronizeAssetDisposal } from "@/app/lib/tenant-assets";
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

function vehicleStatus(value: string) {
  const normalized = value.toLowerCase();
  if (["active", "busy", "maintenance", "retired"].includes(normalized)) return normalized;
  throw new TenantApiError("Vehicle status must be Active, Busy, Maintenance, or Retired.");
}

function vehicleRecord(input: Record<string, unknown>, fields: Record<string, string>) {
  const registration = requiredText(
    fields["Vehicle registration"] ?? fields.vehicleType ?? input.name,
    "Vehicle registration",
    20,
  ).toUpperCase();
  if (!/^[A-Z]{3}\s\d{3}[A-Z]$/.test(registration)) {
    throw new TenantApiError("Enter a valid Kenyan vehicle registration, such as KCT 227A.");
  }
  return {
    registration,
    routeGroup: optionalText(fields["Fleet assignment"] ?? fields.route ?? input.location, 160) ?? "Kenya network",
    driverEmployeeId: requiredText(fields.assignedDriver ?? fields.driverEmployeeId, "Assigned driver", 100),
    status: vehicleStatus(requiredText(input.status, "Vehicle status", 40)),
    notes: optionalText(input.notes, 2000),
  };
}

export async function POST(request: Request) {
  const context = await requireTenantApiContext(request, "modules:write");
  if (context instanceof Response) return context;

  const body = await readJsonBody(request);
  if (body.error) return body.error;
  const input = body.value;

  try {
    const moduleKey = requiredText(input.moduleKey, "Workspace", 100);
    const moduleEntry = moduleByKey.get(moduleKey);
    if (!moduleEntry || moduleEntry.standalone) {
      throw new TenantApiError("Choose a supported staff workspace.");
    }
    const fields = parseFields(input.fields ?? {});
    if (moduleEntry.title === "Employees"
      && fields.accessPermissions !== undefined
      && !isOrganizationAdministrator(context.user)) {
      throw new TenantApiError("Organization administrator access is required to set resource permissions.", 403);
    }
    if (context.stationAssignment) {
      const target = fields.location || fields.station || (typeof input.location === "string" ? input.location : "");
      if (target.trim().toLowerCase() !== context.stationAssignment.name.toLowerCase()) {
        throw new TenantApiError("Station-assigned accounts can only create records for their assigned station.", 403);
      }
      if (fields.platformAccess === "true") {
        throw new TenantApiError("Station-scoped accounts cannot enable workspace-wide platform access.", 403);
      }
    }

    if (moduleEntry.title === "Vehicles") {
      const vehicle = vehicleRecord(input, fields);
      const saved = await withTenantTransaction(context.database, async (client) => {
        const driver = await loadActiveDriverEmployee(client, vehicle.driverEmployeeId);
        const existing = await client.query(
          "SELECT registration FROM vehicles WHERE registration = $1",
          [vehicle.registration],
        );
        if (existing.rows[0]) {
          throw new TenantApiError("That vehicle registration is already in the fleet.", 409);
        }
        await client.query(
          `INSERT INTO vehicles (
             registration, route_group, status, notes, default_driver_name, default_driver_phone,
             driver_employee_id
           ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            vehicle.registration,
            vehicle.routeGroup,
            vehicle.status,
            vehicle.notes,
            driver.name,
            driver.phone,
            vehicle.driverEmployeeId,
          ],
        );
        return { id: `vehicle-${vehicle.registration}`, name: vehicle.registration };
      });
      return apiJson(saved, 201);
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
    let id: string = randomUUID();

    if (moduleEntry.title === "Vehicle Assignments") {
      await withTenantTransaction(context.database, async (client) => {
        await assignDriverToVehicle(client, moduleKey, fields);
        await client.query(
          `INSERT INTO module_records
             (id, module_key, name, reference, status, owner, location, amount_kes, notes, fields, created_by_user_id)
           VALUES ($1, $2, $3, $4, 'Active', $5, $6, 0, '', $7::JSONB, $8)`,
          [
            id,
            moduleKey,
            name,
            reference,
            owner,
            location,
            JSON.stringify(fields),
            context.user.id,
          ],
        );
      });
      return apiJson({ id }, 201);
    }

    let employeeEmail: string | null = null;
    let existingEmployeeId: string | null = null;
    if (moduleEntry.title === "Employees") {
      const { email } = employeeContactFields(fields);
      const existing = await context.database.query<{ id: string; fields: Record<string, string> }>(
        `SELECT id, fields
         FROM module_records
         WHERE module_key = $1 AND created_by_user_id = $2
           AND LOWER(BTRIM(COALESCE(fields->>'email', ''))) = LOWER(BTRIM($3))
         ORDER BY created_at DESC
         LIMIT 1`,
        [moduleKey, context.user.id, email],
      );
      existingEmployeeId = existing.rows[0]?.id ?? null;
      if (existing.rows[0] && !isOrganizationAdministrator(context.user)
        && existing.rows[0].fields.accessPermissions) {
        fields.accessPermissions = existing.rows[0].fields.accessPermissions;
      }
      await assertUniqueEmployeeEmail(context.database, email, existingEmployeeId ?? undefined);
      employeeEmail = email.toLowerCase();
      if (existingEmployeeId) id = existingEmployeeId;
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

      await withTenantTransaction(context.database, async (client) => {
        if (invoiceId) {
          await validateCustomerInvoicePayment(client, {
            invoiceId,
            customerId,
            amount,
            status,
          });
        }
        await client.query(
          `INSERT INTO module_records
             (id, module_key, name, reference, status, owner, location, amount_kes, notes, fields, created_by_user_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::JSONB, $11)`,
          [
            id,
            moduleKey,
            name,
            reference,
            status,
            owner,
            location,
            amount,
            notes,
            JSON.stringify(fields),
            context.user.id,
          ],
        );
        if (invoiceId) {
          await refreshCustomerInvoiceStatus(client, invoiceId);
        }
      });
      void publishTenantPayment({
        tenantId: context.user.tenantId,
        database: context.database,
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
      return apiJson({ id }, 201);
    }

    if (moduleEntry.title === "Supplier Payments") {
      const supplierId = requiredText(fields.supplierId, "Supplier", 100);
      const invoiceId = optionalText(fields.invoiceId, 100);
      if (amount <= 0) {
        throw new TenantApiError("Payment amount must be a positive amount.");
      }

      const saved = await withTenantTransaction(context.database, async (client) => {
        await validateSupplierInvoicePayment(client, {
          invoiceId: invoiceId ?? undefined,
          supplierId,
          amount,
          status,
        });
        await client.query(
          `INSERT INTO module_records
             (id, module_key, name, reference, status, owner, location, amount_kes, notes, fields, created_by_user_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::JSONB, $11)`,
          [
            id,
            moduleKey,
            name,
            reference,
            status,
            owner,
            location,
            amount,
            notes,
            JSON.stringify(fields),
            context.user.id,
          ],
        );
        if (invoiceId) await refreshSupplierInvoiceStatus(client, invoiceId);
        return { id };
      });
      void publishTenantPayment({
        tenantId: context.user.tenantId,
        database: context.database,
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
      return apiJson(saved, 201);
    }

    if (moduleEntry.title === "Asset Disposal") {
      const saved = await withTenantTransaction(context.database, async (client) => {
        const disposalFields = await synchronizeAssetDisposal(client, { status, fields });
        await client.query(
          `INSERT INTO module_records
             (id, module_key, name, reference, status, owner, location, amount_kes, notes, fields, created_by_user_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::JSONB, $11)`,
          [
            id,
            moduleKey,
            name,
            reference,
            status,
            owner,
            location,
            amount,
            notes,
            JSON.stringify(disposalFields),
            context.user.id,
          ],
        );
        return { id };
      });
      return apiJson(saved, 201);
    }

    if (isInventoryMovementModule(moduleEntry.title)) {
      const saved = await withTenantTransaction(context.database, async (client) => {
        await client.query(
          `INSERT INTO module_records
             (id, module_key, name, reference, status, owner, location, amount_kes, notes, fields, created_by_user_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::JSONB, $11)`,
          [
            id,
            moduleKey,
            name,
            reference,
            status,
            owner,
            location,
            amount,
            notes,
            JSON.stringify(fields),
            context.user.id,
          ],
        );
        await synchronizeInventoryStock(client, {
          id,
          moduleTitle: moduleEntry.title,
          status,
          fields,
          actorUserId: context.user.id,
        });
        return { id };
      });
      return apiJson(saved, 201);
    }

    if (existingEmployeeId) {
      await context.database.query(
        `UPDATE module_records
         SET name = $2, reference = $3, status = $4, owner = $5, location = $6,
             amount_kes = $7, notes = $8, fields = $9::JSONB, updated_at = NOW()
         WHERE id = $1 AND module_key = $10`,
        [id, name, reference, status, owner, location, amount, notes, JSON.stringify(fields), moduleKey],
      );
    } else {
      await context.database.query(
        `INSERT INTO module_records
           (id, module_key, name, reference, status, owner, location, amount_kes, notes, fields, created_by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::JSONB, $11)`,
        [
          id,
          moduleKey,
          name,
          reference,
          status,
          owner,
          location,
          amount,
          notes,
          JSON.stringify(fields),
          context.user.id,
        ],
      );
    }
    let platformAccessStatus: string | undefined;
    if (moduleEntry.title === "Employees" && employeeEmail) {
      const access = await syncEmployeePlatformAccess({
        request,
        user: context.user,
        employeeId: id,
        employeeName: name,
        email: employeeEmail,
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
    return apiJson({ id, ...(platformAccessStatus ? { platformAccessStatus } : {}) }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
