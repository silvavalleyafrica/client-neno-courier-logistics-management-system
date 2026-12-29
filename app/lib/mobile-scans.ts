import { createHash, randomUUID } from "node:crypto";
import { TenantApiError, withTenantTransaction, type TenantApiContext } from "./tenant-api";
import { enqueueShipmentNotice } from "./tenant-notifications";
import { processTenantEmailNotifications } from "./notification-delivery";
import { publishTenantNotification } from "./realtime";

export type MobileScanAction = "receive" | "collect";

export async function recordMobileScan(
  context: TenantApiContext,
  input: {
    action: MobileScanAction;
    waybill: string;
    clientActionId: string;
    recipientName?: string;
    manifestNumber?: string;
  },
) {
  const station = context.stationAssignment;
  if (!station) throw new TenantApiError("A station assignment is required to scan parcels.", 403);
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([
      input.action,
      input.waybill,
      input.recipientName ?? "",
      input.manifestNumber ?? "",
    ]))
    .digest("hex");

  const saved = await withTenantTransaction(context.database, async (client) => {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))",
      [station.id, input.clientActionId],
    );
    const previous = await client.query<{ request_fingerprint: string; result: unknown }>(
      `SELECT request_fingerprint, result
       FROM mobile_station_scan_actions
       WHERE station_id = $1 AND client_action_id = $2
       FOR UPDATE`,
      [station.id, input.clientActionId],
    );
    if (previous.rows[0]) {
      if (previous.rows[0].request_fingerprint !== fingerprint) {
        throw new TenantApiError("This client action ID was already used for a different scan.", 409);
      }
      return { result: previous.rows[0].result, duplicate: true, notifications: [] };
    }

    const shipmentResult = await client.query<{
      id: string;
      waybill_no: string;
      status: string;
      destination_station_id: string;
      destination_station: string;
    }>(
      `SELECT shipment.id, shipment.waybill_no, shipment.status,
              shipment.destination_station_id, destination.name AS destination_station
       FROM shipments shipment
       JOIN stations destination ON destination.id = shipment.destination_station_id
       WHERE shipment.waybill_no = $1
       FOR UPDATE OF shipment`,
      [input.waybill],
    );
    const shipment = shipmentResult.rows[0];
    if (!shipment) throw new TenantApiError("Shipment waybill was not found.", 404);
    if (shipment.destination_station_id !== station.id) {
      throw new TenantApiError("This station can only scan parcels assigned to its destination.", 403);
    }

    const notifications: Awaited<ReturnType<typeof enqueueShipmentNotice>>[] = [];
    if (input.action === "receive") {
      if (!["Dispatched", "In transit", "Arrived at destination station"].includes(shipment.status)) {
        throw new TenantApiError("Only inbound parcels can be received at this station.", 409);
      }
      if (input.manifestNumber) {
        const manifest = await client.query<{ id: string; status: string }>(
          `SELECT manifest.id, manifest.status
           FROM manifests manifest
           JOIN manifest_shipments link ON link.manifest_id = manifest.id
           WHERE manifest.manifest_number = $1
             AND manifest.destination_station_id = $2
             AND link.shipment_id = $3
           FOR UPDATE OF manifest`,
          [input.manifestNumber, station.id, shipment.id],
        );
        if (manifest.rows[0]?.status !== "Dispatched") {
          throw new TenantApiError("The parcel is not part of an active dispatched manifest for this station.", 409);
        }
      }
      if (shipment.status !== "Arrived at destination station") {
        await client.query(
          `INSERT INTO shipment_events
             (id, shipment_id, status, detail, location, actor_user_id, actor_name)
           VALUES ($1, $2, 'Arrived at destination station', $3, $4, $5, $6)`,
          [
            randomUUID(),
            shipment.id,
            `Carrier arrival confirmed at ${station.name}.`,
            station.name,
            context.user.id,
            context.user.fullName,
          ],
        );
        notifications.push(await enqueueShipmentNotice(client, shipment.id, "Arrived at destination station"));
      }
      await client.query(
        `UPDATE shipments SET status = 'At pickup station', updated_at = NOW()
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
          station.name,
          context.user.id,
          context.user.fullName,
        ],
      );
      notifications.push(await enqueueShipmentNotice(client, shipment.id, "At pickup station"));
      if (input.manifestNumber) {
        await client.query(
          `UPDATE manifests manifest
           SET status = 'Arrived', received_by = $2, updated_at = NOW()
           WHERE manifest.manifest_number = $1
             AND manifest.status = 'Dispatched'
             AND NOT EXISTS (
               SELECT 1
               FROM manifest_shipments link
               JOIN shipments linked_shipment ON linked_shipment.id = link.shipment_id
               WHERE link.manifest_id = manifest.id
                 AND linked_shipment.status NOT IN (
                   'At pickup station', 'Awaiting collection', 'Delivered',
                   'Returned', 'Damaged', 'Lost', 'Cancelled'
                 )
             )`,
          [input.manifestNumber, context.user.fullName],
        );
      }
    } else {
      if (!input.recipientName) {
        throw new TenantApiError("Recipient name is required when collecting a parcel.");
      }
      if (!["At pickup station", "Awaiting collection"].includes(shipment.status)) {
        throw new TenantApiError("Only parcels ready for collection can be handed over.", 409);
      }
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
          `Station collection verified for ${input.recipientName}.`,
          station.name,
          context.user.id,
          context.user.fullName,
        ],
      );
      notifications.push(await enqueueShipmentNotice(client, shipment.id, "Delivered"));
    }

    const result = {
      waybill: shipment.waybill_no,
      action: input.action,
      status: input.action === "receive" ? "At pickup station" : "Delivered",
      stationId: station.id,
      stationName: station.name,
      manifestNumber: input.manifestNumber ?? null,
    };
    await client.query(
      `INSERT INTO mobile_station_scan_actions
         (id, station_id, actor_user_id, client_action_id, request_fingerprint,
          waybill_no, action, result)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::JSONB)`,
      [
        randomUUID(),
        station.id,
        context.user.id,
        input.clientActionId,
        fingerprint,
        shipment.waybill_no,
        input.action,
        JSON.stringify(result),
      ],
    );
    return { result, duplicate: false, notifications };
  });

  for (const notification of saved.notifications) {
    if (!notification) continue;
    const { stationIds, ...event } = notification;
    for (const stationId of stationIds) {
      publishTenantNotification({ tenantId: context.user.tenantId, stationId, ...event });
    }
  }
  let emailNotifications: Awaited<ReturnType<typeof processTenantEmailNotifications>> | {
    sent: number;
    queued: boolean;
    reason: "not_dispatched" | "dispatch_error";
  } = {
    sent: 0,
    queued: true,
    reason: "not_dispatched",
  };
  if (!saved.duplicate) {
    try {
      emailNotifications = await processTenantEmailNotifications(context.database);
    } catch (error) {
      console.error("Cargo360 mobile scan notification dispatch failed after the scan committed:", error instanceof Error ? error.name : "Unknown error");
      emailNotifications = { sent: 0, queued: true, reason: "dispatch_error" };
    }
  }
  return { ...saved.result as Record<string, unknown>, duplicate: saved.duplicate, emailNotifications };
}
