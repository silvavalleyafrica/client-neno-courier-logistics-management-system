import {
  apiJson,
  handleApiError,
  optionalText,
  readJsonBody,
  requireTenantApiContext,
  TenantApiError,
  withTenantTransaction,
} from "@/app/lib/tenant-api";
import { enqueueShipmentNotice } from "@/app/lib/tenant-notifications";
import { processTenantEmailNotifications } from "@/app/lib/notification-delivery";
import { publishTenantNotification } from "@/app/lib/realtime";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ manifest: string }> },
) {
  const apiContext = await requireTenantApiContext(request, "manifests:write");
  if (apiContext instanceof Response) return apiContext;

  const body = await readJsonBody(request, 30000);
  if (body.error) return body.error;
  const action = body.value.action;
  if (!["dispatch", "arrive", "close"].includes(String(action))) {
    return apiJson({ error: "Choose dispatch, arrive, or close." }, 400);
  }
  const discrepancy = optionalText(body.value.discrepancy, 1500);
  const { manifest: manifestNumber } = await context.params;

  try {
    const updated = await withTenantTransaction(apiContext.database, async (client) => {
      const notificationEvents: Awaited<ReturnType<typeof enqueueShipmentNotice>>[] = [];
      const result = await client.query<{
        id: string;
        status: string;
        destination: string;
        destination_station_id: string;
        vehicle_registration: string | null;
      }>(
        `SELECT m.id, m.status, station.name AS destination, m.destination_station_id,
                m.vehicle_registration
         FROM manifests m
         JOIN stations station ON station.id = m.destination_station_id
         WHERE m.manifest_number = $1
         FOR UPDATE OF m`,
        [manifestNumber],
      );
      const manifest = result.rows[0];
      if (!manifest) throw new TenantApiError("Manifest was not found.", 404);

      if (apiContext.user.tenantRole === "driver") {
        if (action !== "arrive") {
          throw new TenantApiError("Drivers can only confirm arrival for their assigned trips.", 403);
        }
        const assignedDriver = await client.query<{ assigned: boolean }>(
          `SELECT EXISTS (
             SELECT 1
             FROM vehicles vehicle
             JOIN module_records employee ON employee.id = vehicle.driver_employee_id
             WHERE vehicle.registration = $1
               AND employee.module_key = 'employees'
               AND LOWER(employee.status) = 'active'
               AND LOWER(BTRIM(employee.fields->>'department')) = 'driver'
               AND LOWER(employee.fields->>'email') = LOWER($2)
           ) AS assigned`,
          [manifest.vehicle_registration, apiContext.user.email],
        );
        if (!assignedDriver.rows[0]?.assigned) {
          throw new TenantApiError("This trip is not assigned to your driver account.", 403);
        }
      }

      if (apiContext.stationAssignment) {
        if (action === "dispatch") {
          const origins = await client.query<{ total: number; assigned: number }>(
            `SELECT
               COUNT(*)::INTEGER AS total,
               COUNT(*) FILTER (WHERE shipment.origin_station_id = $2)::INTEGER AS assigned
             FROM manifest_shipments link
             JOIN shipments shipment ON shipment.id = link.shipment_id
             WHERE link.manifest_id = $1`,
            [manifest.id, apiContext.stationAssignment?.id],
          );
          if (!origins.rows[0]?.total || origins.rows[0].total !== origins.rows[0].assigned) {
            throw new TenantApiError("Only the origin station can dispatch its manifest shipments.", 403);
          }
        } else if (manifest.destination_station_id !== apiContext.stationAssignment?.id) {
          throw new TenantApiError("Only the manifest destination station can confirm arrival or close it.", 403);
        }
      }

      if (action === "dispatch") {
        if (manifest.status !== "Draft") {
          throw new TenantApiError("Only a draft manifest can be dispatched.", 409);
        }
        const vehicle = await client.query(
          `UPDATE vehicles
           SET status = 'busy', updated_at = NOW()
           WHERE registration = $1
             AND status = 'active'
             AND NOT EXISTS (
               SELECT 1
               FROM manifests active_manifest
               WHERE active_manifest.vehicle_registration = vehicles.registration
                 AND active_manifest.status IN ('Draft', 'Dispatched')
                 AND active_manifest.id <> $2
             )`,
          [manifest.vehicle_registration, manifest.id],
        );
        if (vehicle.rowCount !== 1) {
          throw new TenantApiError("The assigned vehicle is no longer available for dispatch.", 409);
        }
        await client.query(
          `UPDATE manifests SET status = 'Dispatched', updated_at = NOW() WHERE id = $1`,
          [manifest.id],
        );
        await client.query(
          `UPDATE shipments s
           SET status = 'Dispatched', updated_at = NOW()
           FROM manifest_shipments ms
           WHERE ms.manifest_id = $1 AND s.id = ms.shipment_id`,
          [manifest.id],
        );
        await client.query(
          `INSERT INTO shipment_events
             (id, shipment_id, status, detail, location, actor_user_id, actor_name)
           SELECT gen_random_uuid(), s.id, 'Dispatched',
                  'Dispatched on manifest ' || $1 || '.',
                  $2, $3, $4
           FROM manifest_shipments ms
           JOIN shipments s ON s.id = ms.shipment_id
           WHERE ms.manifest_id = $5`,
          [manifestNumber, manifest.destination, apiContext.user.id, apiContext.user.fullName, manifest.id],
        );
      } else if (action === "arrive") {
        if (manifest.status !== "Dispatched") {
          throw new TenantApiError("Only a dispatched manifest can be received.", 409);
        }
        await client.query(
          `UPDATE manifests
           SET status = 'Arrived', received_by = $2, discrepancy_notes = $3, updated_at = NOW()
           WHERE id = $1`,
          [manifest.id, apiContext.user.fullName, discrepancy],
        );
        await client.query(
          `UPDATE shipments s
           SET status = 'Arrived at destination station', updated_at = NOW()
           FROM manifest_shipments ms
           WHERE ms.manifest_id = $1 AND s.id = ms.shipment_id`,
          [manifest.id],
        );
        await client.query(
          `INSERT INTO shipment_events
             (id, shipment_id, status, detail, location, actor_user_id, actor_name)
           SELECT gen_random_uuid(), s.id, 'Arrived at destination station',
                  'Manifest ' || $1 || ' received at ' || $2 || $3,
                  $2, $4, $5
           FROM manifest_shipments ms
           JOIN shipments s ON s.id = ms.shipment_id
           WHERE ms.manifest_id = $6`,
          [
            manifestNumber,
            manifest.destination,
            discrepancy ? '; discrepancy noted.' : '; no discrepancy recorded.',
            apiContext.user.id,
            apiContext.user.fullName,
            manifest.id,
          ],
        );
        const shipments = await client.query<{ id: string }>(
          `SELECT shipment_id AS id FROM manifest_shipments WHERE manifest_id = $1`,
          [manifest.id],
        );
        for (const shipment of shipments.rows) {
          notificationEvents.push(await enqueueShipmentNotice(client, shipment.id, "Arrived at destination station"));
        }
      } else {
        if (manifest.status !== "Arrived") {
          throw new TenantApiError("Only an arrived manifest can be closed.", 409);
        }
        await client.query(
          `UPDATE manifests SET status = 'Closed', updated_at = NOW() WHERE id = $1`,
          [manifest.id],
        );
        if (manifest.vehicle_registration) {
          await client.query(
            `UPDATE vehicles
             SET status = 'active', updated_at = NOW()
             WHERE registration = $1
               AND status = 'busy'
               AND NOT EXISTS (
                 SELECT 1
                 FROM manifests active_manifest
                 WHERE active_manifest.vehicle_registration = vehicles.registration
                   AND active_manifest.status IN ('Draft', 'Dispatched')
               )`,
            [manifest.vehicle_registration],
          );
        }
      }

      return { id: manifestNumber, status: action, notificationEvents };
    });
    const { notificationEvents, ...response } = updated;
    for (const notification of notificationEvents) {
      if (!notification) continue;
      const { stationIds, ...event } = notification;
      for (const stationId of stationIds) {
        publishTenantNotification({ tenantId: apiContext.user.tenantId, stationId, ...event });
      }
    }
    try {
      const emailNotifications = await processTenantEmailNotifications(apiContext.database);
      return apiJson({ ...response, emailNotifications });
    } catch (error) {
      console.error("Cargo360 manifest notification dispatch failed after the manifest update committed:", error);
      return apiJson({ ...response, emailNotifications: { sent: 0, queued: true, reason: "dispatch_error" } });
    }
  } catch (error) {
    return handleApiError(error);
  }
}
