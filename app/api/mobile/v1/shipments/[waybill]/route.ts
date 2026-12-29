import { moduleByTitle } from "@/app/data/module-catalog";
import { hasTenantModulePermission } from "@/app/lib/tenant-permissions";
import { requireMobileTenantContext } from "@/app/lib/mobile-api";
import { apiJson } from "@/app/lib/tenant-api";

export async function GET(
  request: Request,
  routeContext: { params: Promise<{ waybill: string }> },
) {
  const context = await requireMobileTenantContext(request, "workspace:read");
  if (context instanceof Response) return context;
  const shipmentsModule = moduleByTitle.get("Shipments & Consignments")?.key;
  if (!shipmentsModule || !hasTenantModulePermission(context.user, shipmentsModule, "view")) {
    return apiJson({ error: "Shipment viewing access is required.", code: "permission_denied" }, 403);
  }

  const { waybill: rawWaybill } = await routeContext.params;
  const waybill = rawWaybill.trim().toUpperCase();
  if (!waybill || waybill.length > 40) {
    return apiJson({ error: "Waybill is invalid.", code: "invalid_waybill" }, 400);
  }
  const result = await context.database.query<{
    id: string;
    waybill_no: string;
    status: string;
    origin_station_id: string;
    destination_station_id: string;
    origin: string;
    destination: string;
    recipient_name: string;
    service_type: string;
    updated_at: Date;
    manifest_number: string | null;
  }>(
    `SELECT shipment.id, shipment.waybill_no, shipment.status,
            shipment.origin_station_id, shipment.destination_station_id,
            origin.name AS origin, destination.name AS destination,
            shipment.recipient_name, shipment.service_type, shipment.updated_at,
            (
              SELECT manifest.manifest_number
              FROM manifest_shipments link
              JOIN manifests manifest ON manifest.id = link.manifest_id
              WHERE link.shipment_id = shipment.id
              ORDER BY manifest.created_at DESC
              LIMIT 1
            ) AS manifest_number
     FROM shipments shipment
     JOIN stations origin ON origin.id = shipment.origin_station_id
     JOIN stations destination ON destination.id = shipment.destination_station_id
     WHERE shipment.waybill_no = $1`,
    [waybill],
  );
  const shipment = result.rows[0];
  if (!shipment) return apiJson({ error: "Shipment was not found.", code: "waybill_not_found" }, 404);
  if (context.stationAssignment
    && shipment.origin_station_id !== context.stationAssignment.id
    && shipment.destination_station_id !== context.stationAssignment.id) {
    return apiJson({ error: "Shipment is outside this station's scope.", code: "station_scope_denied" }, 403);
  }

  const events = await context.database.query<{
    status: string;
    detail: string;
    location: string;
    actor_name: string | null;
    created_at: Date;
  }>(
    `SELECT status, detail, location, actor_name, created_at
     FROM shipment_events
     WHERE shipment_id = $1
     ORDER BY created_at DESC
     LIMIT 25`,
    [shipment.id],
  );
  const canWrite = hasTenantModulePermission(context.user, shipmentsModule, "update");
  const atOrigin = context.stationAssignment?.id === shipment.origin_station_id;
  const atDestination = context.stationAssignment?.id === shipment.destination_station_id;
  const allowedActions = !canWrite
    ? []
    : atDestination && ["Dispatched", "In transit", "Arrived at destination station"].includes(shipment.status)
      ? ["receive"]
      : atDestination && ["At pickup station", "Awaiting collection"].includes(shipment.status)
        ? ["collect"]
        : atOrigin && ["Booked", "Received", "Processing", "Sorted", "Ready for dispatch"].includes(shipment.status)
          ? ["forward", "reroute"]
          : [];
  return apiJson({
    waybill: shipment.waybill_no,
    status: shipment.status,
    serviceType: shipment.service_type,
    origin: shipment.origin,
    destination: shipment.destination,
    manifestNumber: shipment.manifest_number,
    recipientName: context.stationAssignment?.id === shipment.destination_station_id
      ? shipment.recipient_name
      : null,
    updatedAt: new Date(shipment.updated_at).toISOString(),
    allowedActions,
    events: events.rows.map((event) => ({
      status: event.status,
      detail: event.detail,
      location: event.location,
      actor: event.actor_name,
      occurredAt: new Date(event.created_at).toISOString(),
    })),
  });
}
