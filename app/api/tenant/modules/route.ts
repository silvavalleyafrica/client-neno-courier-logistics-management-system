import { randomUUID } from "node:crypto";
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
    const id = randomUUID();

    if (moduleEntry.title === "Employees") {
      const { email } = employeeContactFields(fields);
      await assertUniqueEmployeeEmail(context.database, email);
    }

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
    return apiJson({ id }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
