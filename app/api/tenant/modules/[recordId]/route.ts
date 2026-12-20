import { moduleByKey } from "@/app/data/module-catalog";
import { assertUniqueEmployeeEmail, employeeContactFields, loadActiveDriverEmployee } from "@/app/lib/tenant-employees";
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
    const fields = parseFields(input.fields ?? {});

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
    if (moduleEntry.title === "Employees") {
      const { email } = employeeContactFields(fields);
      await assertUniqueEmployeeEmail(apiContext.database, email, recordId);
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
    return apiJson({ id: recordId });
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
