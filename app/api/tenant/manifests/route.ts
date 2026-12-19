import { randomUUID } from "node:crypto";
import {
  apiJson,
  handleApiError,
  optionalText,
  readJsonBody,
  requireTenantApiContext,
  TenantApiError,
  withTenantTransaction,
} from "@/app/lib/tenant-api";

function parseLocalDateTime(value: unknown, label: string) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    throw new TenantApiError(`${label} is required.`);
  }
  const date = new Date(`${value}:00+03:00`);
  if (Number.isNaN(date.getTime())) throw new TenantApiError(`${label} is invalid.`);
  return date;
}

export async function POST(request: Request) {
  const context = await requireTenantApiContext(request, "manifests:write");
  if (context instanceof Response) return context;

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
    const driver = typeof input.driver === "string" ? input.driver.trim() : "";
    const route = typeof input.route === "string" ? input.route.trim() : "";
    const driverPhone = optionalText(input.driverPhone, 40);
    if (!destination || destination.length > 120 || !vehicle || vehicle.length > 20 || !driver || driver.length > 160 || !route || route.length > 240) {
      throw new TenantApiError("Destination, vehicle, driver and route are required.");
    }
    const departureAt = parseLocalDateTime(input.departureAt, "Departure time");
    const expectedArrivalAt = parseLocalDateTime(input.expectedArrival, "Expected arrival");
    if (expectedArrivalAt <= departureAt) {
      throw new TenantApiError("Expected arrival must be later than departure.");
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
      const vehicleResult = await client.query<{ registration: string }>(
        "SELECT registration FROM vehicles WHERE registration = $1 AND status <> 'retired' FOR SHARE",
        [vehicle],
      );
      if (!vehicleResult.rows[0]) {
        throw new TenantApiError("Select a registered vehicle.");
      }

      const selected = await client.query<{
        id: string;
        waybill_no: string;
        status: string;
        destination_station_id: string;
        active_manifest: boolean;
      }>(
        `SELECT
           s.id,
           s.waybill_no,
           s.status,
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
        !["Received", "Processing", "Sorted", "Ready for dispatch"].includes(row.status)
        || row.destination_station_id !== station.id
        || row.active_manifest,
      )) {
        throw new TenantApiError("Every parcel must be dispatch-ready, unassigned, and routed to this destination.", 409);
      }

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
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'Draft', $10)`,
        [
          manifestId,
          manifestNumber,
          station.id,
          vehicle,
          driver,
          driverPhone,
          route,
          departureAt,
          expectedArrivalAt,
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
          `UPDATE shipments SET status = 'Ready for dispatch', updated_at = NOW()
           WHERE id = $1`,
          [shipment.id],
        );
        await client.query(
          `INSERT INTO shipment_events
             (id, shipment_id, status, detail, location, actor_user_id, actor_name)
           VALUES ($1, $2, 'Ready for dispatch', $3, $4, $5, $6)`,
          [
            randomUUID(),
            shipment.id,
            `Added to manifest ${manifestNumber} for ${destination}.`,
            route,
            context.user.id,
            context.user.fullName,
          ],
        );
      }
      return { id: manifestNumber, shipmentCount: shipmentIds.length };
    });

    return apiJson(manifest, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
