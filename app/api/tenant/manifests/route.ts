import { randomUUID } from "node:crypto";
import {
  apiJson,
  handleApiError,
  readJsonBody,
  requireTenantApiContext,
  TenantApiError,
  withTenantTransaction,
} from "@/app/lib/tenant-api";

export async function POST(request: Request) {
  const context = await requireTenantApiContext(request, "manifests:write");
  if (context instanceof Response) return context;
  if (context.user.tenantRole === "driver") {
    return apiJson({ error: "Drivers can only update their assigned manifest from the Driver Portal." }, 403);
  }

  const body = await readJsonBody(request);
  if (body.error) return body.error;
  const input = body.value;

  try {
    if (!Array.isArray(input.shipmentIds) || input.shipmentIds.length < 1 || input.shipmentIds.length > 500) {
      throw new TenantApiError("Select between 1 and 500 shipments for the manifest.");
    }
    const shipmentIds = input.shipmentIds.map((value) => {
      if (typeof value !== "string" || value.length > 40) {
        throw new TenantApiError("Every shipment selection must be a waybill number.");
      }
      return value;
    });
    if (new Set(shipmentIds).size !== shipmentIds.length) {
      throw new TenantApiError("A shipment can only appear once in a manifest.");
    }

    const destination = typeof input.destination === "string" ? input.destination.trim() : "";
    const vehicle = typeof input.vehicle === "string" ? input.vehicle.trim().toUpperCase() : "";
    if (!destination || destination.length > 120 || !vehicle || vehicle.length > 20) {
      throw new TenantApiError("Destination and vehicle are required.");
    }

    const manifest = await withTenantTransaction(context.database, async (client) => {
      const stationResult = await client.query<{ id: string; status: string }>(
        "SELECT id, status FROM stations WHERE name = $1 FOR SHARE",
        [destination],
      );
      const station = stationResult.rows[0];
      if (!station || station.status === "closed") {
        throw new TenantApiError("Choose an open destination station.");
      }
      const vehicleResult = await client.query<{
        registration: string;
        driver_name: string;
        driver_phone: string;
      }>(
        `UPDATE vehicles vehicle
         SET status = 'busy', updated_at = NOW()
         FROM module_records driver_employee
         WHERE vehicle.registration = $1
           AND vehicle.driver_employee_id = driver_employee.id
           AND driver_employee.module_key = $2
           AND LOWER(driver_employee.status) = 'active'
           AND LOWER(BTRIM(driver_employee.fields->>'department')) = 'driver'
           AND NULLIF(BTRIM(driver_employee.fields->>'email'), '') IS NOT NULL
           AND NULLIF(BTRIM(driver_employee.fields->>'phone'), '') IS NOT NULL
           AND vehicle.status = 'active'
           AND NOT EXISTS (
             SELECT 1
             FROM manifests active_manifest
             WHERE active_manifest.vehicle_registration = vehicle.registration
               AND active_manifest.status IN ('Draft', 'Dispatched')
           )
         RETURNING vehicle.registration,
                   driver_employee.name AS driver_name,
                   driver_employee.fields->>'phone' AS driver_phone`,
        [vehicle, "employees"],
      );
      const selectedVehicle = vehicleResult.rows[0];
      if (!selectedVehicle) {
        throw new TenantApiError("Choose an active vehicle that is not already assigned to a dispatch.");
      }
      const driver = selectedVehicle.driver_name;
      const driverPhone = selectedVehicle.driver_phone;

      const selected = await client.query<{
        id: string;
        waybill_no: string;
        status: string;
        origin_station_id: string;
        destination_station_id: string;
        active_manifest: boolean;
      }>(
        `SELECT
           s.id,
           s.waybill_no,
           s.status,
           s.origin_station_id,
           s.destination_station_id,
           EXISTS (
             SELECT 1
             FROM manifest_shipments ms
             JOIN manifests m ON m.id = ms.manifest_id
             WHERE ms.shipment_id = s.id
               AND m.status IN ('Draft', 'Dispatched')
           ) AS active_manifest
         FROM shipments s
         WHERE s.waybill_no = ANY($1::TEXT[])
         FOR UPDATE`,
        [shipmentIds],
      );
      if (selected.rows.length !== shipmentIds.length) {
        throw new TenantApiError("One or more selected waybills do not exist.", 404);
      }
      if (selected.rows.some((row) =>
        !["Booked", "Received", "Processing", "Sorted", "Ready for dispatch"].includes(row.status)
        || row.destination_station_id !== station.id
        || row.active_manifest,
      )) {
        throw new TenantApiError("Every parcel must be dispatch-ready, unassigned, and routed to this destination.", 409);
      }
      const originIds = new Set(selected.rows.map((row) => row.origin_station_id));
      if (originIds.size !== 1) {
        throw new TenantApiError("A manifest can only contain shipments on one configured route.", 409);
      }
      if (context.user.tenantRole === "station_agent"
        && selected.rows.some((row) => row.origin_station_id !== context.stationAssignment?.id)) {
        throw new TenantApiError("Station users can only dispatch shipments from their assigned station.", 403);
      }
      const originResult = await client.query<{ name: string }>(
        "SELECT name FROM stations WHERE id = $1",
        [selected.rows[0].origin_station_id],
      );
      const originName = originResult.rows[0]?.name;
      if (!originName) {
        throw new TenantApiError("The shipment origin station could not be found.", 409);
      }
      const route = `${originName} → ${destination}`;

      const year = new Date().getFullYear();
      const counter = await client.query<{ allocated: string }>(
        `INSERT INTO manifest_counters (calendar_year, next_value)
         VALUES ($1, 2)
         ON CONFLICT (calendar_year) DO UPDATE
           SET next_value = manifest_counters.next_value + 1
         RETURNING next_value - 1 AS allocated`,
        [year],
      );
      const manifestNumber = `MAN-${year}-${String(counter.rows[0].allocated).padStart(5, "0")}`;
      const manifestId = randomUUID();
      await client.query(
        `INSERT INTO manifests (
           id, manifest_number, destination_station_id, vehicle_registration,
           driver_name, driver_phone, route, departure_at, expected_arrival_at,
           status, created_by_user_id
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, NULL, 'Dispatched', $8)`,
        [
          manifestId,
          manifestNumber,
          station.id,
          vehicle,
          driver,
          driverPhone,
          route,
          context.user.id,
        ],
      );

      for (const shipment of selected.rows) {
        await client.query(
          `INSERT INTO manifest_shipments (manifest_id, shipment_id)
           VALUES ($1, $2)`,
          [manifestId, shipment.id],
        );
        await client.query(
          `UPDATE shipments SET status = 'Dispatched', updated_at = NOW()
           WHERE id = $1`,
          [shipment.id],
        );
        await client.query(
          `INSERT INTO shipment_events
             (id, shipment_id, status, detail, location, actor_user_id, actor_name)
           VALUES ($1, $2, 'Dispatched', $3, $4, $5, $6)`,
          [
            randomUUID(),
            shipment.id,
            `Dispatched on manifest ${manifestNumber} for ${destination}.`,
            route,
            context.user.id,
            context.user.fullName,
          ],
        );
      }
      return { id: manifestNumber, shipmentCount: shipmentIds.length, status: "Dispatched" };
    });

    return apiJson(manifest, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
