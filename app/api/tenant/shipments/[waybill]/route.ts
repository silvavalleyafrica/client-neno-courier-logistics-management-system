import { randomUUID } from "node:crypto";
import { shipmentStatuses, type ShipmentStatus } from "@/app/data/operations";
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

const validTransitions: Record<ShipmentStatus, ShipmentStatus[]> = {
  Booked: ["Received", "Processing", "Cancelled", "On hold"],
  Received: ["Processing", "Sorted", "Damaged", "On hold"],
  Processing: ["Sorted", "Ready for dispatch", "Damaged", "On hold"],
  Sorted: ["Ready for dispatch", "Damaged", "On hold"],
  "Ready for dispatch": ["Dispatched", "In transit", "On hold"],
  Dispatched: ["In transit", "Arrived at destination station", "Delayed", "Lost", "Damaged", "On hold"],
  "In transit": ["Arrived at destination station", "Delayed", "Lost", "Damaged", "On hold"],
  "Arrived at destination station": ["At pickup station", "Awaiting collection", "Out for delivery", "On hold", "Damaged"],
  "Awaiting collection": ["At pickup station", "Delivered", "Returned", "On hold"],
  "At pickup station": ["Delivered", "Returned", "On hold", "Damaged"],
  "Out for delivery": ["Delivered", "Delivery attempted", "Returned", "Delayed", "On hold"],
  Delivered: [],
  "Delivery attempted": ["Out for delivery", "Delivered", "Returned", "On hold"],
  Delayed: ["In transit", "Arrived at destination station", "On hold", "Cancelled"],
  "On hold": ["Processing", "Sorted", "In transit", "Returned", "Cancelled"],
  Returned: [],
  Cancelled: [],
  Lost: [],
  Damaged: ["On hold", "Returned", "Cancelled"],
};

export async function PATCH(
  request: Request,
  context: { params: Promise<{ waybill: string }> },
) {
  const apiContext = await requireTenantApiContext(request, "shipments:write");
  if (apiContext instanceof Response) return apiContext;

  const body = await readJsonBody(request, 30000);
  if (body.error) return body.error;
  const status = body.value.status;
  if (typeof status !== "string" || !shipmentStatuses.includes(status as ShipmentStatus)) {
    return apiJson({ error: "Choose a valid shipment status." }, 400);
  }
  const { waybill } = await context.params;

  try {
    const detail = optionalText(body.value.detail, 1000);
    const location = optionalText(body.value.location, 160);
    const destinationStationName = optionalText(body.value.destinationStation, 120);
    const updated = await withTenantTransaction(apiContext.database, async (client) => {
      const result = await client.query<{
        id: string;
        status: ShipmentStatus;
        destination: string;
        origin: string;
        origin_station_id: string;
        destination_station_id: string;
      }>(
        `SELECT s.id, s.status, origin.name AS origin, destination.name AS destination,
                s.origin_station_id, s.destination_station_id
         FROM shipments s
         JOIN stations origin ON origin.id = s.origin_station_id
         JOIN stations destination ON destination.id = s.destination_station_id
         WHERE s.waybill_no = $1
         FOR UPDATE OF s`,
        [waybill],
      );
      const shipment = result.rows[0];
      if (!shipment) throw new TenantApiError("Shipment waybill was not found.", 404);

      let nextDestinationId: string | null = null;
      let nextDestinationName: string | null = null;
      if (destinationStationName) {
        if (status !== shipment.status) {
          throw new TenantApiError("A transfer can change the destination without changing the shipment stage.", 409);
        }
        if ([
          "Arrived at destination station",
          "Awaiting collection",
          "At pickup station",
          "Out for delivery",
          "Delivery attempted",
          "Delivered",
          "Returned",
          "Cancelled",
          "Lost",
        ].includes(shipment.status)) {
          throw new TenantApiError("A shipment cannot be rerouted after it reaches its destination.", 409);
        }
        if (apiContext.user.tenantRole === "station_agent"
          && shipment.origin_station_id !== apiContext.stationAssignment?.id) {
          throw new TenantApiError("Only the origin station can reroute this shipment before arrival.", 403);
        }
        const destinationResult = await client.query<{ id: string; name: string }>(
          "SELECT id, name FROM stations WHERE name = $1 AND status <> 'closed' FOR SHARE",
          [destinationStationName],
        );
        const destination = destinationResult.rows[0];
        if (!destination) {
          throw new TenantApiError("Choose an open destination station.", 400);
        }
        if (destination.id === shipment.destination_station_id) {
          throw new TenantApiError("Choose a destination different from the current route.", 409);
        }
        const activeManifestResult = await client.query<{
          id: string;
          manifest_number: string;
          status: "Draft" | "Dispatched";
          vehicle_registration: string | null;
          driver_name: string | null;
          driver_phone: string | null;
          departure_at: Date | null;
          expected_arrival_at: Date | null;
          shipment_count: number;
        }>(
          `SELECT
             m.id,
             m.manifest_number,
             m.status,
             m.vehicle_registration,
             m.driver_name,
             m.driver_phone,
             m.departure_at,
             m.expected_arrival_at,
             (
               SELECT COUNT(*)::INTEGER
               FROM manifest_shipments active_links
               WHERE active_links.manifest_id = m.id
             ) AS shipment_count
           FROM manifests m
           JOIN manifest_shipments link ON link.manifest_id = m.id
           WHERE link.shipment_id = $1
             AND m.status IN ('Draft', 'Dispatched')
           FOR UPDATE OF m`,
          [shipment.id],
        );
        const activeManifest = activeManifestResult.rows[0];
        if (activeManifest) {
          if (activeManifest.shipment_count === 1) {
            await client.query(
              `UPDATE manifests
               SET destination_station_id = $2, route = $3, updated_at = NOW()
               WHERE id = $1`,
              [activeManifest.id, destination.id, `${shipment.origin} → ${destination.name}`],
            );
          } else {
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
               ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
              [
                manifestId,
                manifestNumber,
                destination.id,
                activeManifest.vehicle_registration,
                activeManifest.driver_name,
                activeManifest.driver_phone,
                `${shipment.origin} → ${destination.name}`,
                activeManifest.departure_at,
                activeManifest.expected_arrival_at,
                activeManifest.status,
                apiContext.user.id,
              ],
            );
            await client.query(
              "DELETE FROM manifest_shipments WHERE manifest_id = $1 AND shipment_id = $2",
              [activeManifest.id, shipment.id],
            );
            await client.query(
              "INSERT INTO manifest_shipments (manifest_id, shipment_id) VALUES ($1, $2)",
              [manifestId, shipment.id],
            );
          }
        }
        nextDestinationId = destination.id;
        nextDestinationName = destination.name;
      } else {
        if (shipment.status === status) {
          throw new TenantApiError(`Shipment is already ${status.toLowerCase()}.`, 409);
        }
        if (apiContext.user.tenantRole === "station_agent") {
          const destinationAction = ["At pickup station", "Awaiting collection", "Delivered"].includes(status);
          if (destinationAction) {
            if (shipment.destination_station_id !== apiContext.stationAssignment?.id) {
              throw new TenantApiError("Only the destination station can receive or hand over this shipment.", 403);
            }
          } else {
            if (shipment.origin_station_id !== apiContext.stationAssignment?.id) {
              throw new TenantApiError("This station can only manage shipments originating from its station.", 403);
            }
            if ([
              "Arrived at destination station",
              "At pickup station",
              "Awaiting collection",
              "Out for delivery",
              "Delivery attempted",
              "Delivered",
              "Returned",
            ].includes(shipment.status)) {
              throw new TenantApiError("The origin station can no longer update this shipment after destination arrival.", 403);
            }
            if (status === "Arrived at destination station") {
              throw new TenantApiError("Record carrier arrival through the dispatch manifest.", 403);
            }
          }
        }
      }
      if (!destinationStationName && !validTransitions[shipment.status].includes(status as ShipmentStatus)) {
        throw new TenantApiError(
          `A shipment cannot move from ${shipment.status} to ${status}.`,
          409,
        );
      }

      const eventDetail = detail ?? (nextDestinationName
        ? `Shipment rerouted to ${nextDestinationName}.`
        : `Shipment status updated to ${status.toLowerCase()}.`);
      const eventLocation = location ?? nextDestinationName ?? shipment.destination;
      await client.query(
        `UPDATE shipments
         SET status = $2,
             destination_station_id = COALESCE($3::UUID, destination_station_id),
             updated_at = NOW(),
             delivered_at = CASE WHEN $2 = 'Delivered' THEN NOW() ELSE delivered_at END
         WHERE id = $1`,
        [shipment.id, status, nextDestinationId],
      );
      await client.query(
        `INSERT INTO shipment_events
           (id, shipment_id, status, detail, location, actor_user_id, actor_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          randomUUID(),
          shipment.id,
          status,
          eventDetail,
          eventLocation,
          apiContext.user.id,
          apiContext.user.fullName,
        ],
      );
      if (!destinationStationName) {
        await enqueueShipmentNotice(client, shipment.id, status);
      }
      return { waybill, status, destinationStation: nextDestinationName };
    });

    try {
      const emailNotifications = await processTenantEmailNotifications(apiContext.database);
      return apiJson({ ...updated, emailNotifications });
    } catch (error) {
      console.error("Cargo360 shipment notification dispatch failed after the shipment update committed:", error);
      return apiJson({ ...updated, emailNotifications: { sent: 0, queued: true, reason: "dispatch_error" } });
    }
  } catch (error) {
    return handleApiError(error);
  }
}
