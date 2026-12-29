import { requireMobileTenantContext } from "@/app/lib/mobile-api";
import { apiJson } from "@/app/lib/tenant-api";

type ActivityCursor = { createdAt: string; id: string };

function parseCursor(value: string | null): ActivityCursor | null | false {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
    const cursor = parsed as Record<string, unknown>;
    if (typeof cursor.createdAt !== "string" || Number.isNaN(Date.parse(cursor.createdAt))
      || typeof cursor.id !== "string"
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cursor.id)) {
      return false;
    }
    return { createdAt: cursor.createdAt, id: cursor.id };
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  const context = await requireMobileTenantContext(request, "workspace:read");
  if (context instanceof Response) return context;
  const url = new URL(request.url);
  const rawLimit = Number(url.searchParams.get("limit") ?? 50);
  if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 100) {
    return apiJson({ error: "Activity limit must be between 1 and 100.", code: "invalid_limit" }, 400);
  }
  const cursor = parseCursor(url.searchParams.get("cursor"));
  if (cursor === false) {
    return apiJson({ error: "Activity cursor is invalid.", code: "invalid_cursor" }, 400);
  }
  const cursorClause = cursor
    ? "AND (scan.created_at, scan.id) < ($3::TIMESTAMPTZ, $4::UUID)"
    : "";
  const values: unknown[] = [context.user.id, rawLimit + 1];
  if (cursor) values.push(cursor.createdAt, cursor.id);
  const result = await context.database.query<{
    id: string;
    waybill_no: string;
    action: string;
    result: Record<string, unknown>;
    station_id: string;
    station_name: string;
    created_at: Date;
  }>(
    `SELECT scan.id, scan.waybill_no, scan.action, scan.result,
            scan.station_id, station.name AS station_name, scan.created_at
     FROM mobile_station_scan_actions scan
     JOIN stations station ON station.id = scan.station_id
     WHERE scan.actor_user_id = $1
       ${cursorClause}
     ORDER BY scan.created_at DESC, scan.id DESC
     LIMIT $2`,
    values,
  );
  const hasMore = result.rows.length > rawLimit;
  const activities = result.rows.slice(0, rawLimit).map((row) => ({
    id: row.id,
    type: `shipment.${row.action}`,
    waybill: row.waybill_no,
    station: { id: row.station_id, name: row.station_name },
    outcome: row.result,
    occurredAt: new Date(row.created_at).toISOString(),
  }));
  const last = activities[activities.length - 1];
  return apiJson({
    activities,
    nextCursor: hasMore && last
      ? Buffer.from(JSON.stringify({ createdAt: last.occurredAt, id: last.id })).toString("base64url")
      : null,
  });
}
