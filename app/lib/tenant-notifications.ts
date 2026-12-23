import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";

type ShipmentNoticeDetails = {
  id: string;
  waybill_no: string;
  origin_station_id: string;
  destination_station_id: string;
  recipient_name: string;
  recipient_phone: string | null;
  recipient_email: string | null;
  destination_station: string;
  driver_phone: string | null;
};

export async function enqueueShipmentNotice(
  client: PoolClient,
  shipmentId: string,
  status: string,
) {
  const result = await client.query<ShipmentNoticeDetails>(
    `SELECT
       s.id,
       s.waybill_no,
       s.recipient_name,
       s.recipient_phone,
       s.recipient_email,
        s.origin_station_id,
        s.destination_station_id,
       destination.name AS destination_station,
       manifest.driver_phone
     FROM shipments s
     JOIN stations destination ON destination.id = s.destination_station_id
     LEFT JOIN manifest_shipments ms ON ms.shipment_id = s.id
     LEFT JOIN manifests manifest ON manifest.id = ms.manifest_id
     WHERE s.id = $1`,
    [shipmentId],
  );
  const shipment = result.rows[0];
  if (!shipment) return null;

  const stationArrival = status === "Arrived at destination station";
  const readyForPickup = ["At pickup station", "Awaiting collection"].includes(status);
  const delay = ["Delayed", "Damaged", "Lost", "On hold"].includes(status);
  const delivery = status === "Delivered";
  if (!stationArrival && !readyForPickup && !delay && !delivery) return null;

  const notificationType = stationArrival || readyForPickup ? "arrival" : delay ? "delay" : "delivery";
  const title = stationArrival
    ? `Transport arrived at ${shipment.destination_station}`
    : readyForPickup
      ? `Parcel ready at ${shipment.destination_station}`
    : delay
      ? "Shipment exception reported"
      : "Shipment successfully collected or delivered";
  const detail = stationArrival
    ? `${shipment.waybill_no} arrived at ${shipment.destination_station}; station receiving is required.`
    : readyForPickup
      ? `${shipment.waybill_no} is ready for ${shipment.recipient_name} to collect.`
    : delay
      ? `${shipment.waybill_no} status changed to ${status.toLowerCase()}. Operations follow-up is required.`
      : `${shipment.waybill_no} was marked delivered.`;

  await client.query(
    `INSERT INTO workspace_notifications
       (id, notification_type, title, detail, shipment_id)
     VALUES ($1, $2, $3, $4, $5)`,
    [randomUUID(), notificationType, title, detail, shipment.id],
  );

  if (stationArrival && shipment.driver_phone) {
    await client.query(
      `INSERT INTO notification_outbox
         (id, shipment_id, channel, recipient, template_key, payload)
       VALUES ($1, $2, 'sms', $3, 'transporter-arrived', $4::JSONB)`,
      [
        randomUUID(),
        shipment.id,
        shipment.driver_phone,
        JSON.stringify({
          waybill: shipment.waybill_no,
          destination: shipment.destination_station,
        }),
      ],
    );
  }

  if (readyForPickup) {
    const smsRecipients = [shipment.recipient_phone].filter(
      (recipient): recipient is string => Boolean(recipient),
    );
    for (const recipient of smsRecipients) {
      await client.query(
        `INSERT INTO notification_outbox
           (id, shipment_id, channel, recipient, template_key, payload)
         VALUES ($1, $2, 'sms', $3, 'shipment-arrived', $4::JSONB)`,
        [
          randomUUID(),
          shipment.id,
          recipient,
          JSON.stringify({
            waybill: shipment.waybill_no,
            destination: shipment.destination_station,
            recipientName: shipment.recipient_name,
          }),
        ],
      );
    }
    if (shipment.recipient_email) {
      await client.query(
        `INSERT INTO notification_outbox
           (id, shipment_id, channel, recipient, template_key, payload)
         VALUES ($1, $2, 'email', $3, 'shipment-arrived', $4::JSONB)`,
        [
          randomUUID(),
          shipment.id,
          shipment.recipient_email,
          JSON.stringify({
            waybill: shipment.waybill_no,
            destination: shipment.destination_station,
            recipientName: shipment.recipient_name,
          }),
        ],
      );
    }
  }
    return {
      stationIds: Array.from(new Set([shipment.origin_station_id, shipment.destination_station_id])),
      notificationType,
      title,
      detail,
      waybill: shipment.waybill_no,
    } as const;
}
