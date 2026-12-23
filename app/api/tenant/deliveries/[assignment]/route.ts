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
import { enqueueShipmentNotice } from "@/app/lib/tenant-notifications";
import { processTenantEmailNotifications } from "@/app/lib/notification-delivery";
import { publishTenantNotification } from "@/app/lib/realtime";

const deliveryStatuses = [
  "Assigned",
  "Out for delivery",
  "Delivered",
  "Delivery attempted",
  "Returned to station",
] as const;

const shipmentStatusForDelivery: Partial<Record<(typeof deliveryStatuses)[number], string>> = {
  "Out for delivery": "Out for delivery",
  Delivered: "Delivered",
  "Delivery attempted": "Delivery attempted",
  "Returned to station": "Returned",
};

export async function PATCH(
  request: Request,
  context: { params: Promise<{ assignment: string }> },
) {
  const apiContext = await requireTenantApiContext(request, "deliveries:write");
  if (apiContext instanceof Response) return apiContext;

  const body = await readJsonBody(request, 30000);
  if (body.error) return body.error;
  const input = body.value;
  const statusValue = input.status;
  if (typeof statusValue !== "string"
    || !deliveryStatuses.includes(statusValue as (typeof deliveryStatuses)[number])
    || statusValue === "Assigned") {
    return apiJson({ error: "Choose an outcome for this delivery." }, 400);
  }
  const status = statusValue as (typeof deliveryStatuses)[number];
  const recipientName = optionalText(input.recipientName, 160);
  const proofNotes = optionalText(input.proofNotes, 1500);
  if (status === "Delivered" && (!recipientName || !proofNotes)) {
    return apiJson({ error: "Recipient name and handover notes are required to record delivery." }, 400);
  }
  if (status !== "Out for delivery" && !proofNotes) {
    return apiJson({ error: "Record the delivery result or attempt notes." }, 400);
  }
  const { assignment } = await context.params;

  try {
    const updated = await withTenantTransaction(apiContext.database, async (client) => {
      let notification: Awaited<ReturnType<typeof enqueueShipmentNotice>> = null;
      const result = await client.query<{
        id: string;
        shipment_id: string;
        waybill_no: string;
        assignment_status: string;
        rider_name: string;
        route: string;
        origin_station_id: string;
        destination_station_id: string;
      }>(
        `SELECT
           d.id,
           d.shipment_id,
           s.waybill_no,
           d.status AS assignment_status,
           COALESCE(d.rider_name, r.full_name, 'Rider') AS rider_name,
           d.route, s.origin_station_id, s.destination_station_id
         FROM delivery_assignments d
         JOIN shipments s ON s.id = d.shipment_id
         LEFT JOIN riders r ON r.id = d.rider_id
         WHERE d.id = $1::UUID
         FOR UPDATE OF d, s`,
        [assignment],
      );
      const current = result.rows[0];
      if (!current) throw new TenantApiError("Delivery assignment was not found.", 404);
      if (apiContext.stationAssignment
        && current.destination_station_id !== apiContext.stationAssignment.id) {
        throw new TenantApiError("Station-assigned accounts can only update deliveries for their destination station.", 403);
      }
      if (!["Assigned", "Out for delivery", "Delivery attempted"].includes(current.assignment_status)) {
        throw new TenantApiError("This delivery assignment is already complete.", 409);
      }
      if (status === "Out for delivery" && !["Assigned", "Delivery attempted"].includes(current.assignment_status)) {
        throw new TenantApiError("This delivery cannot be started from its current status.", 409);
      }
      const nextAttemptCount = status === "Delivery attempted" ? 1 : 0;
      await client.query(
        `UPDATE delivery_assignments
         SET status = $2,
             attempt_count = attempt_count + $3,
             recipient_name = COALESCE($4, recipient_name),
             proof_notes = COALESCE($5, proof_notes),
             completed_at = CASE WHEN $2 IN ('Delivered', 'Returned to station') THEN NOW() ELSE completed_at END,
             updated_at = NOW()
         WHERE id = $1`,
        [current.id, status, nextAttemptCount, recipientName, proofNotes],
      );

      const shipmentStatus = shipmentStatusForDelivery[status];
      if (shipmentStatus) {
        await client.query(
          `UPDATE shipments SET status = $2, updated_at = NOW(),
             delivered_at = CASE WHEN $2 = 'Delivered' THEN NOW() ELSE delivered_at END
           WHERE id = $1`,
          [current.shipment_id, shipmentStatus],
        );
        await client.query(
          `INSERT INTO shipment_events
             (id, shipment_id, status, detail, location, actor_user_id, actor_name)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            randomUUID(),
            current.shipment_id,
            shipmentStatus,
            status === "Delivered"
              ? `Recipient ${recipientName} confirmed handover. ${proofNotes}`
              : status === "Out for delivery"
                ? `Delivery started by ${current.rider_name}${proofNotes ? `: ${proofNotes}` : "."}`
                : `Delivery ${status.toLowerCase()} by ${current.rider_name}: ${proofNotes}`,
            current.route,
            apiContext.user.id,
            apiContext.user.fullName,
          ],
        );
        notification = await enqueueShipmentNotice(client, current.shipment_id, shipmentStatus);
      }
      return { id: current.id, status, notification };
    });
    const { notification, ...response } = updated;
    if (notification) {
      const { stationIds, ...event } = notification;
      for (const stationId of stationIds) {
        publishTenantNotification({ tenantId: apiContext.user.tenantId, stationId, ...event });
      }
    }
    try {
      const emailNotifications = await processTenantEmailNotifications(apiContext.database);
      return apiJson({ ...response, emailNotifications });
    } catch (error) {
      console.error("Cargo360 delivery notification dispatch failed after the delivery update committed:", error);
      return apiJson({ ...response, emailNotifications: { sent: 0, queued: true, reason: "dispatch_error" } });
    }
  } catch (error) {
    return handleApiError(error);
  }
}
