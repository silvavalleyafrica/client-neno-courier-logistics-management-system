import "server-only";
import { getTenantDatabase } from "./database";
import { getTenantWorkspaceInfo } from "./platform";

export async function getPublicShipmentTracking(organization: string, rawWaybill: string) {
  const tenant = await getTenantWorkspaceInfo(organization);
  if (!tenant || tenant.status !== "active") {
    return Response.json({ error: "This organization workspace is unavailable." }, { status: 404 });
  }

  const waybill = rawWaybill.trim().toUpperCase();
  if (!/^[A-Z0-9-]{5,40}$/.test(waybill)) {
    return Response.json({ error: "Enter a valid waybill number." }, { status: 400 });
  }

  try {
    const database = getTenantDatabase(tenant.slug);
    const result = await database.query<{
      waybill_no: string;
      status: string;
      service_type: string;
      origin: string;
      destination: string;
      updated_at: Date;
    }>(
      `SELECT
         shipment.waybill_no,
         shipment.status,
         shipment.service_type,
         origin.name AS origin,
         destination.name AS destination,
         shipment.updated_at
       FROM shipments shipment
       JOIN stations origin ON origin.id = shipment.origin_station_id
       JOIN stations destination ON destination.id = shipment.destination_station_id
       WHERE shipment.waybill_no = $1`,
      [waybill],
    );
    const shipment = result.rows[0];
    if (!shipment) {
      return Response.json({ error: "No shipment matches that waybill." }, { status: 404 });
    }

    const events = await database.query<{
      status: string;
      location: string;
      created_at: Date;
    }>(
      `SELECT status, location, created_at
       FROM shipment_events
       WHERE shipment_id = (
         SELECT id FROM shipments WHERE waybill_no = $1
       )
       ORDER BY created_at DESC
       LIMIT 50`,
      [waybill],
    );

    return Response.json(
      {
        waybill: shipment.waybill_no,
        status: shipment.status,
        service: shipment.service_type,
        from: shipment.origin,
        to: shipment.destination,
        updatedAt: shipment.updated_at.toISOString(),
        events: events.rows.map((event) => ({
          status: event.status,
          location: event.location,
          time: event.created_at.toISOString(),
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Public shipment tracking failed.", error instanceof Error ? error.name : "Unknown error");
    return Response.json({ error: "Tracking is temporarily unavailable." }, { status: 500 });
  }
}
