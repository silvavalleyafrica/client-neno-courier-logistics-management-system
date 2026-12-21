import type { PoolClient } from "pg";
import { loadActiveDriverEmployee } from "./tenant-employees";
import { requiredText, TenantApiError } from "./tenant-api";

function registrationFromId(vehicleId: string) {
  if (!vehicleId.startsWith("vehicle-")) {
    throw new TenantApiError("Choose a registered fleet vehicle.");
  }
  return requiredText(vehicleId.slice("vehicle-".length), "Vehicle", 20).toUpperCase();
}

export async function assignDriverToVehicle(
  client: PoolClient,
  assignmentModuleKey: string,
  fields: Record<string, string>,
  currentAssignmentId?: string,
  previousFields?: Record<string, string>,
) {
  const employeeId = requiredText(fields.employeeId, "Driver", 100);
  const vehicleId = requiredText(fields.vehicleId, "Vehicle", 100);
  const registration = registrationFromId(vehicleId);
  const driver = await loadActiveDriverEmployee(client, employeeId);

  if (previousFields) {
    const previousVehicleId = previousFields.vehicleId;
    const previousEmployeeId = previousFields.employeeId;
    if (previousVehicleId && previousVehicleId !== vehicleId) {
      const previousRegistration = registrationFromId(previousVehicleId);
      const previousVehicle = await client.query<{
        driver_employee_id: string | null;
        has_active_manifest: boolean;
      }>(
        `SELECT vehicle.driver_employee_id,
                EXISTS (
                  SELECT 1 FROM manifests manifest
                  WHERE manifest.vehicle_registration = vehicle.registration
                    AND manifest.status IN ('Draft', 'Dispatched')
                ) AS has_active_manifest
         FROM vehicles vehicle
         WHERE vehicle.registration = $1
         FOR UPDATE`,
        [previousRegistration],
      );
      if (previousVehicle.rows[0]?.driver_employee_id === previousEmployeeId) {
        if (previousVehicle.rows[0].has_active_manifest) {
          throw new TenantApiError("This vehicle has an active manifest and cannot be reassigned yet.", 409);
        }
        await client.query(
          `UPDATE vehicles
           SET driver_employee_id = NULL,
               default_driver_name = NULL,
               default_driver_phone = NULL,
               updated_at = NOW()
           WHERE registration = $1`,
          [previousRegistration],
        );
      }
    }
  }

  const selectedVehicle = await client.query<{ status: string }>(
    `SELECT status
     FROM vehicles
     WHERE registration = $1
     FOR UPDATE`,
    [registration],
  );
  if (!selectedVehicle.rows[0]) {
    throw new TenantApiError("The selected vehicle is no longer in the fleet.", 404);
  }
  if (selectedVehicle.rows[0].status !== "active") {
    throw new TenantApiError("Only active vehicles can be assigned.", 409);
  }

  const otherVehicle = await client.query<{
    registration: string;
    has_active_manifest: boolean;
  }>(
    `SELECT vehicle.registration,
            EXISTS (
              SELECT 1 FROM manifests manifest
              WHERE manifest.vehicle_registration = vehicle.registration
                AND manifest.status IN ('Draft', 'Dispatched')
            ) AS has_active_manifest
     FROM vehicles vehicle
     WHERE vehicle.driver_employee_id = $1
       AND vehicle.registration <> $2
     FOR UPDATE`,
    [employeeId, registration],
  );
  if (otherVehicle.rows[0]?.has_active_manifest) {
    throw new TenantApiError("This driver is currently assigned to a vehicle with an active manifest.", 409);
  }
  if (otherVehicle.rows[0]) {
    await client.query(
      `UPDATE vehicles
       SET driver_employee_id = NULL,
           default_driver_name = NULL,
           default_driver_phone = NULL,
           updated_at = NOW()
       WHERE registration = $1`,
      [otherVehicle.rows[0].registration],
    );
  }

  await client.query(
    `UPDATE vehicles
     SET driver_employee_id = $2,
         default_driver_name = $3,
         default_driver_phone = $4,
         updated_at = NOW()
     WHERE registration = $1`,
    [registration, employeeId, driver.name, driver.phone],
  );

  await client.query(
    `UPDATE module_records
     SET status = 'Ended', updated_at = NOW()
     WHERE module_key = $1
       AND LOWER(status) = 'active'
       AND id <> COALESCE($2, '')
       AND (fields->>'employeeId' = $3 OR fields->>'vehicleId' = $4)`,
    [assignmentModuleKey, currentAssignmentId ?? null, employeeId, vehicleId],
  );

  return { employeeId, vehicleId, registration, driver };
}
