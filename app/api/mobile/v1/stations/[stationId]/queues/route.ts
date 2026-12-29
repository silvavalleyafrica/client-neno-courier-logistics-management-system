import { moduleByTitle } from "@/app/data/module-catalog";
import { hasTenantModulePermission } from "@/app/lib/tenant-permissions";
import { requireMobileTenantContext } from "@/app/lib/mobile-api";
import { apiJson } from "@/app/lib/tenant-api";

type QueueCursor = { updatedAt: string; waybill: string };

function parseCursor(value: string | null): QueueCursor | null | false {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
    const cursor = parsed as Record<string, unknown>;
    if (typeof cursor.updatedAt !== "string" || Number.isNaN(Date.parse(cursor.updatedAt))
      || typeof cursor.waybill !== "string" || cursor.waybill.length > 40) return false;
    return { updatedAt: cursor.updatedAt, waybill: cursor.waybill };
  } catch {
    return false;
  }
}

export async function GET(
  request: Request,
  routeContext: { params: Promise<{ stationId: string }> },
) {
  const context = await requireMobileTenantContext(request, "workspace:read");
  if (context instanceof Response) return context;
  const shipmentModuleKey = moduleByTitle.get("Shipments & Consignments")?.key;
  if (!shipmentModuleKey || !hasTenantModulePermission(context.user, shipmentModuleKey, "view")) {
    return apiJson({ error: "Shipment viewing access is required.", code: "permission_denied" }, 403);
  }

  const { stationId } = await routeContext.params;
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(stationId)) {
    return apiJson({ error: "Station ID is invalid.", code: "invalid_station_id" }, 400);
  }
  if (context.stationAssignment && context.stationAssignment.id !== stationId) {
    return apiJson({ error: "This account can only view its assigned station.", code: "station_scope_denied" }, 403);
  }
  if (!context.stationAssignment) {
    const stationAccess = moduleByTitle.get("All Stations")?.key;
    if (!stationAccess || !hasTenantModulePermission(context.user, stationAccess, "view")) {
      return apiJson({ error: "Station-specific access is required.", code: "permission_denied" }, 403);
    }
  }
  const station = await context.database.query<{ id: string }>(
    "SELECT id FROM stations WHERE id = $1 AND status <> 'closed'",
    [stationId],
  );
  if (!station.rows[0]) {
    return apiJson({ error: "Open station was not found.", code: "station_not_found" }, 404);
  }

  const url = new URL(request.url);
  const kind = url.searchParams.get("kind") ?? "inbound";
  if (!["inbound", "dispatch", "collection"].includes(kind)) {
    return apiJson({ error: "Queue kind must be inbound, dispatch, or collection.", code: "invalid_queue_kind" }, 400);
  }
  const rawLimit = Number(url.searchParams.get("limit") ?? 50);
  if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 100) {
    return apiJson({ error: "Queue limit must be between 1 and 100.", code: "invalid_limit" }, 400);
  }
  const cursor = parseCursor(url.searchParams.get("cursor"));
  if (cursor === false) {
    return apiJson({ error: "Queue cursor is invalid.", code: "invalid_cursor" }, 400);
  }

  const statuses = kind === "inbound"
    ? ["Dispatched", "In transit", "Arrived at destination station"]
    : kind === "dispatch"
      ? ["Booked", "Received", "Processing", "Sorted", "Ready for dispatch"]
      : ["At pickup station", "Awaiting collection"];
  const direction = kind === "dispatch"
    ? "s.origin_station_id = $1"
    : "s.destination_station_id = $1";
  const cursorClause = cursor
    ? "AND (s.updated_at, s.waybill_no) < ($4::TIMESTAMPTZ, $5::TEXT)"
    : "";
  const queryValues: unknown[] = [stationId, statuses, rawLimit + 1];
  if (cursor) queryValues.push(cursor.updatedAt, cursor.waybill);
  const result = await context.database.query<{
    waybill_no: string;
    status: string;
    origin: string;
    destination: string;
    manifest_number: string | null;
    updated_at: Date;
  }>(
    `SELECT s.waybill_no, s.status, origin.name AS origin, destination.name AS destination,
            (
              SELECT manifest.manifest_number
              FROM manifest_shipments link
              JOIN manifests manifest ON manifest.id = link.manifest_id
              WHERE link.shipment_id = s.id
              ORDER BY manifest.created_at DESC
              LIMIT 1
            ) AS manifest_number,
            s.updated_at
     FROM shipments s
     JOIN stations origin ON origin.id = s.origin_station_id
     JOIN stations destination ON destination.id = s.destination_station_id
     WHERE ${direction}
       AND s.status = ANY($2::TEXT[])
       ${kind === "dispatch" ? `AND NOT EXISTS (
         SELECT 1 FROM manifest_shipments link
         JOIN manifests manifest ON manifest.id = link.manifest_id
         WHERE link.shipment_id = s.id AND manifest.status IN ('Draft', 'Dispatched')
       )` : ""}
       ${cursorClause}
     ORDER BY s.updated_at DESC, s.waybill_no DESC
     LIMIT $3`,
    queryValues,
  );
  const hasMore = result.rows.length > rawLimit;
  const items = result.rows.slice(0, rawLimit).map((row) => ({
    waybill: row.waybill_no,
    status: row.status,
    origin: row.origin,
    destination: row.destination,
    manifestNumber: row.manifest_number,
    updatedAt: new Date(row.updated_at).toISOString(),
  }));
  const last = items[items.length - 1];
  return apiJson({
    stationId,
    kind,
    items,
    nextCursor: hasMore && last
      ? Buffer.from(JSON.stringify({ updatedAt: last.updatedAt, waybill: last.waybill })).toString("base64url")
      : null,
  });
}
