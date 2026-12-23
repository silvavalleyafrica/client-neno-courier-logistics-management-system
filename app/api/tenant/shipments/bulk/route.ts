import { randomUUID } from "node:crypto";
import {
  apiJson,
  handleApiError,
  isRecord,
  optionalText,
  readJsonBody,
  requireTenantApiContext,
  TenantApiError,
  withTenantTransaction,
} from "@/app/lib/tenant-api";
import { enqueueShipmentNotice } from "@/app/lib/tenant-notifications";
import { processTenantEmailNotifications } from "@/app/lib/notification-delivery";
import { publishTenantNotification } from "@/app/lib/realtime";

type StationShipmentAction = "receive" | "collect";

type StationShipmentInput = {
  waybill: string;
  recipientName: string | null;
};

function parseItems(value: unknown, action: StationShipmentAction): StationShipmentInput[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 250) {
    throw new TenantApiError("Select between 1 and 250 shipments.");
  }
  const items = value.map((item) => {
    if (!isRecord(item) || typeof item.waybill !== "string" || !item.waybill.trim() || item.waybill.length > 40) {
      throw new TenantApiError("Every selection must include a valid waybill number.");
    }
    return {
      waybill: item.waybill.trim().toUpperCase(),
      recipientName: optionalText(item.recipientName, 160),
    };
  });
  if (new Set(items.map((item) => item.waybill)).size !== items.length) {
    throw new TenantApiError("A waybill can only be included once.");
  }
  if (action === "collect" && items.some((item) => !item.recipientName)) {
    throw new TenantApiError("Enter the verified recipient name for every collection.");
  }
  return items;
}

export async function POST(request: Request) {
  const context = await requireTenantApiContext(request, "shipments:write");
  if (context instanceof Response) return context;

  const body = await readJsonBody(request, 30_000);
  if (body.error) return body.error;
  const action = body.value.action;
  if (action !== "receive" && action !== "collect") {
    return apiJson({ error: "Choose receive or collect." }, 400);
  }

  try {
    const items = parseItems(body.value.items, action);
    const updated = await withTenantTransaction(context.database, async (client) => {
      const notificationEvents: Awaited<ReturnType<typeof enqueueShipmentNotice>>[] = [];
      const shipments = await client.query<{
        id: string;
        waybill_no: string;
        status: string;
        destination_station_id: string;
        destination_station: string;
      }>(
        `SELECT
           shipment.id,
           shipment.waybill_no,
           shipment.status,
           shipment.destination_station_id,
           destination.name AS destination_station
         FROM shipments shipment
         JOIN stations destination ON destination.id = shipment.destination_station_id
         WHERE shipment.waybill_no = ANY($1::TEXT[])
         ORDER BY shipment.waybill_no
         FOR UPDATE OF shipment`,
        [items.map((item) => item.waybill)],
      );
      if (shipments.rows.length !== items.length) {
        throw new TenantApiError("One or more selected waybills do not exist.", 404);
      }

      const validStatuses = action === "receive"
        ? ["Dispatched", "In transit", "Arrived at destination station"]
        : ["At pickup station", "Awaiting collection"];
      if (shipments.rows.some((shipment) => !validStatuses.includes(shipment.status))) {
        throw new TenantApiError(
          action === "receive"
            ? "Only dispatched or inbound shipments can be received."
            : "Only shipments ready for collection can be handed over.",
          409,
        );
      }
      if (context.stationAssignment
        && shipments.rows.some((shipment) => shipment.destination_station_id !== context.stationAssignment?.id)) {
        throw new TenantApiError("Station users can only receive and hand over parcels at their assigned destination station.", 403);
      }

      const inputByWaybill = new Map(items.map((item) => [item.waybill, item]));
      for (const shipment of shipments.rows) {
        const item = inputByWaybill.get(shipment.waybill_no);
        if (!item) throw new TenantApiError("A selected shipment could not be matched.", 409);

        if (action === "receive") {
          if (shipment.status !== "Arrived at destination station") {
            await client.query(
              `INSERT INTO shipment_events
                 (id, shipment_id, status, detail, location, actor_user_id, actor_name)
               VALUES ($1, $2, 'Arrived at destination station', $3, $4, $5, $6)`,
              [
                randomUUID(),
                shipment.id,
                `Carrier arrival confirmed at ${shipment.destination_station}.`,
                shipment.destination_station,
                context.user.id,
                context.user.fullName,
              ],
            );
            notificationEvents.push(await enqueueShipmentNotice(client, shipment.id, "Arrived at destination station"));
          }
          await client.query(
            `UPDATE shipments
             SET status = 'At pickup station', updated_at = NOW()
             WHERE id = $1`,
            [shipment.id],
          );
          await client.query(
            `INSERT INTO shipment_events
               (id, shipment_id, status, detail, location, actor_user_id, actor_name)
             VALUES ($1, $2, 'At pickup station', $3, $4, $5, $6)`,
            [
              randomUUID(),
              shipment.id,
              "Received and verified at the destination station; ready for recipient collection.",
              shipment.destination_station,
              context.user.id,
              context.user.fullName,
            ],
          );
          notificationEvents.push(await enqueueShipmentNotice(client, shipment.id, "At pickup station"));
        } else {
          await client.query(
            `UPDATE shipments
             SET status = 'Delivered', delivered_at = NOW(), updated_at = NOW()
             WHERE id = $1`,
            [shipment.id],
          );
          await client.query(
            `INSERT INTO shipment_events
               (id, shipment_id, status, detail, location, actor_user_id, actor_name)
             VALUES ($1, $2, 'Delivered', $3, $4, $5, $6)`,
            [
              randomUUID(),
              shipment.id,
              `Station collection verified for ${item.recipientName}.`,
              shipment.destination_station,
              context.user.id,
              context.user.fullName,
            ],
          );
          notificationEvents.push(await enqueueShipmentNotice(client, shipment.id, "Delivered"));
        }
      }

      if (action === "receive") {
        await client.query(
          `UPDATE manifests manifest
           SET status = 'Arrived', received_by = $2, updated_at = NOW()
           WHERE manifest.status = 'Dispatched'
             AND manifest.id IN (
               SELECT manifest_shipments.manifest_id
               FROM manifest_shipments
               JOIN shipments selected ON selected.id = manifest_shipments.shipment_id
               WHERE selected.waybill_no = ANY($1::TEXT[])
             )
             AND NOT EXISTS (
               SELECT 1
               FROM manifest_shipments link
               JOIN shipments shipment ON shipment.id = link.shipment_id
               WHERE link.manifest_id = manifest.id
                 AND shipment.status NOT IN (
                   'At pickup station', 'Awaiting collection', 'Delivered',
                   'Returned', 'Damaged', 'Lost', 'Cancelled'
                 )
             )`,
          [items.map((item) => item.waybill), context.user.fullName],
        );
      }
      return { updated: shipments.rows.length, notificationEvents };
    });
    const { notificationEvents, ...response } = updated;
    for (const notification of notificationEvents) {
      if (!notification) continue;
      const { stationIds, ...event } = notification;
      for (const stationId of stationIds) {
        publishTenantNotification({ tenantId: context.user.tenantId, stationId, ...event });
      }
    }

    try {
      const emailNotifications = await processTenantEmailNotifications(context.database);
      return apiJson({ ...response, emailNotifications });
    } catch (error) {
      console.error("Cargo360 station shipment notifications could not be dispatched:", error);
      return apiJson({ ...response, emailNotifications: { sent: 0, queued: true, reason: "dispatch_error" } });
    }
  } catch (error) {
    return handleApiError(error);
  }
}
