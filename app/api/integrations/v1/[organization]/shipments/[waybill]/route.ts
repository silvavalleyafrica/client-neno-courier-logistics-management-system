import { createHash } from "node:crypto";
import { getTenantDatabase } from "@/app/lib/database";
import { getTenantWorkspaceInfo } from "@/app/lib/platform";
import { apiJson } from "@/app/lib/tenant-api";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ organization: string; waybill: string }> },
) {
  const token = request.headers.get("x-cargo360-api-key");
  if (!token || !/^c360_live_[A-Za-z0-9_-]{30,}$/.test(token)) {
    return apiJson({ error: "A valid x-cargo360-api-key header is required." }, 401);
  }
  const { organization, waybill: rawWaybill } = await params;
  const tenant = await getTenantWorkspaceInfo(organization);
  if (!tenant || tenant.status !== "active") {
    return apiJson({ error: "Organization workspace not found." }, 404);
  }
  const database = getTenantDatabase(tenant.slug);
  const keyHash = createHash("sha256").update(token).digest("hex");
  const keyResult = await database.query<{ id: string; scopes: string[] }>(
    `UPDATE external_api_keys
     SET last_used_at = NOW()
     WHERE key_hash = $1 AND status = 'active'
     RETURNING id, scopes`,
    [keyHash],
  );
  const key = keyResult.rows[0];
  if (!key) return apiJson({ error: "API key is invalid or revoked." }, 401);
  if (!key.scopes.includes("shipments:read")) {
    return apiJson({ error: "API key does not have shipment read access." }, 403);
  }

  const waybill = rawWaybill.trim().toUpperCase();
  if (!/^[A-Z0-9-]{5,40}$/.test(waybill)) {
    return apiJson({ error: "Waybill is invalid." }, 400);
  }
  const result = await database.query<{
    waybill_no: string;
    status: string;
    service_type: string;
    origin: string;
    destination: string;
    updated_at: Date;
  }>(
    `SELECT shipment.waybill_no, shipment.status, shipment.service_type,
            origin.name AS origin, destination.name AS destination, shipment.updated_at
     FROM shipments shipment
     JOIN stations origin ON origin.id = shipment.origin_station_id
     JOIN stations destination ON destination.id = shipment.destination_station_id
     WHERE shipment.waybill_no = $1`,
    [waybill],
  );
  const shipment = result.rows[0];
  if (!shipment) return apiJson({ error: "Shipment was not found." }, 404);
  const events = await database.query<{ status: string; location: string; created_at: Date }>(
    `SELECT status, location, created_at
     FROM shipment_events
     WHERE shipment_id = (SELECT id FROM shipments WHERE waybill_no = $1)
     ORDER BY created_at DESC
     LIMIT 25`,
    [waybill],
  );
  return apiJson({
    data: {
      waybill: shipment.waybill_no,
      status: shipment.status,
      service: shipment.service_type,
      origin: shipment.origin,
      destination: shipment.destination,
      updatedAt: shipment.updated_at.toISOString(),
      events: events.rows.map((event) => ({
        status: event.status,
        location: event.location,
        occurredAt: event.created_at.toISOString(),
      })),
    },
  });
}
