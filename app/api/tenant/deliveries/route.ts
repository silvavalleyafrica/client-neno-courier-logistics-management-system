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

function parseScheduledAt(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    throw new TenantApiError("Enter a scheduled delivery time.");
  }
  const date = new Date(`${value}:00+03:00`);
  if (Number.isNaN(date.getTime())) throw new TenantApiError("Scheduled delivery time is invalid.");
  return date;
}

export async function POST(request: Request) {
  const context = await requireTenantApiContext(request, "deliveries:write");
  if (context instanceof Response) return context;

  const body = await readJsonBody(request);
  if (body.error) return body.error;
  const input = body.value;

  try {
    const waybill = typeof input.waybill === "string" ? input.waybill.trim() : "";
    const riderName = typeof input.rider === "string" ? input.rider.trim() : "";
    const route = typeof input.route === "string" ? input.route.trim() : "";
    if (!waybill || waybill.length > 40 || !riderName || riderName.length > 160 || !route || route.length > 300) {
      throw new TenantApiError("A valid waybill, rider name, and route are required.");
    }
    const instructions = optionalText(input.instructions, 1500);
    const phone = optionalText(input.riderPhone, 40);
    const scheduledAt = parseScheduledAt(input.scheduledAt);

    const assignment = await withTenantTransaction(context.database, async (client) => {
      const shipmentResult = await client.query<{ id: string; status: string; origin_station_id: string; destination_station_id: string }>(
        `SELECT id, status, origin_station_id, destination_station_id
         FROM shipments
         WHERE waybill_no = $1
         FOR UPDATE`,
        [waybill],
      );
      const shipment = shipmentResult.rows[0];
      if (!shipment) throw new TenantApiError("Shipment waybill was not found.", 404);
      if (context.stationAssignment
        && shipment.destination_station_id !== context.stationAssignment.id) {
        throw new TenantApiError("Station-assigned accounts can only assign deliveries for their destination station.", 403);
      }
      if (!["Awaiting collection", "At pickup station", "Arrived at destination station", "Delivery attempted"].includes(shipment.status)) {
        throw new TenantApiError("This shipment is not eligible for delivery assignment.", 409);
      }

      const previousAssignment = await client.query<{ id: string; status: string }>(
        `SELECT id, status FROM delivery_assignments
         WHERE shipment_id = $1
         FOR UPDATE`,
        [shipment.id],
      );
      if (previousAssignment.rows[0] && ["Assigned", "Out for delivery"].includes(previousAssignment.rows[0].status)) {
        throw new TenantApiError("This shipment already has an active delivery assignment.", 409);
      }

      const existingRider = await client.query<{ id: string }>(
        "SELECT id FROM riders WHERE LOWER(full_name) = LOWER($1) FOR UPDATE",
        [riderName],
      );
      let riderId = existingRider.rows[0]?.id ?? randomUUID();
      if (existingRider.rows[0]) {
        if (phone) {
          await client.query(
            "UPDATE riders SET phone = $2, updated_at = NOW() WHERE id = $1",
            [riderId, phone],
          );
        }
      } else {
        const insertedRider = await client.query<{ id: string }>(
          `INSERT INTO riders (id, full_name, phone)
           VALUES ($1, $2, $3)
           ON CONFLICT (LOWER(full_name))
           DO UPDATE SET phone = COALESCE(EXCLUDED.phone, riders.phone), updated_at = NOW()
           RETURNING id`,
          [riderId, riderName, phone],
        );
        if (insertedRider.rows[0]) riderId = insertedRider.rows[0].id;
      }

      const id = previousAssignment.rows[0]?.id ?? randomUUID();
      if (previousAssignment.rows[0]) {
        await client.query(
          `UPDATE delivery_assignments
           SET rider_id = $2, rider_name = $3, route = $4, instructions = $5,
               scheduled_at = $6, status = 'Assigned',
               assigned_by_user_id = $7, completed_at = NULL, updated_at = NOW()
           WHERE id = $1`,
          [id, riderId, riderName, route, instructions, scheduledAt, context.user.id],
        );
      } else {
        await client.query(
          `INSERT INTO delivery_assignments (
             id, shipment_id, rider_id, rider_name, route, instructions,
             scheduled_at, status, assigned_by_user_id
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'Assigned', $8)`,
          [
            id,
            shipment.id,
            riderId,
            riderName,
            route,
            instructions,
            scheduledAt,
            context.user.id,
          ],
        );
      }
      await client.query(
        `INSERT INTO workspace_notifications
           (id, notification_type, title, detail, shipment_id)
         VALUES ($1, 'general', 'Delivery assigned', $2, $3)`,
        [randomUUID(), `${waybill} assigned to rider ${riderName}.`, shipment.id],
      );
      if (phone) {
        await client.query(
          `INSERT INTO notification_outbox
             (id, shipment_id, channel, recipient, template_key, payload)
           VALUES ($1, $2, 'sms', $3, 'delivery-assigned', $4::JSONB)`,
          [
            randomUUID(),
            shipment.id,
            phone,
            JSON.stringify({ waybill, rider: riderName, route }),
          ],
        );
      }
      return { id };
    });

    return apiJson(assignment, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
