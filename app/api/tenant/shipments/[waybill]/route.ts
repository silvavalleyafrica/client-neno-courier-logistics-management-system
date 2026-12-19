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
  const detail = optionalText(body.value.detail, 1000);
  const location = optionalText(body.value.location, 160);
  const { waybill } = await context.params;

  try {
    const updated = await withTenantTransaction(apiContext.database, async (client) => {
      const result = await client.query<{
        id: string;
        status: ShipmentStatus;
        destination: string;
      }>(
        `SELECT s.id, s.status, destination.name AS destination
         FROM shipments s
         JOIN stations destination ON destination.id = s.destination_station_id
         WHERE s.waybill_no = $1
         FOR UPDATE OF s`,
        [waybill],
      );
      const shipment = result.rows[0];
      if (!shipment) throw new TenantApiError("Shipment waybill was not found.", 404);
      if (shipment.status === status) {
        throw new TenantApiError(`Shipment is already ${status.toLowerCase()}.`, 409);
      }
      if (!validTransitions[shipment.status].includes(status as ShipmentStatus)) {
        throw new TenantApiError(
          `A shipment cannot move from ${shipment.status} to ${status}.`,
          409,
        );
      }

      const eventDetail = detail ?? `Shipment status updated to ${status.toLowerCase()}.`;
      const eventLocation = location ?? shipment.destination;
      await client.query(
        `UPDATE shipments
         SET status = $2,
             updated_at = NOW(),
             delivered_at = CASE WHEN $2 = 'Delivered' THEN NOW() ELSE delivered_at END
         WHERE id = $1`,
        [shipment.id, status],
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
      await enqueueShipmentNotice(client, shipment.id, status);
      return { waybill, status };
    });

    return apiJson(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
