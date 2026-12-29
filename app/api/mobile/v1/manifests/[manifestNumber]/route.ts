import { moduleByTitle } from "@/app/data/module-catalog";
import { requireMobileTenantContext } from "@/app/lib/mobile-api";
import { apiJson } from "@/app/lib/tenant-api";
import { hasTenantModulePermission } from "@/app/lib/tenant-permissions";

export async function GET(
  request: Request,
  routeContext: { params: Promise<{ manifestNumber: string }> },
) {
  const context = await requireMobileTenantContext(request, "workspace:read");
  if (context instanceof Response) return context;
  const moduleKey = moduleByTitle.get("Dispatch & Manifests")?.key;
  if (!moduleKey || !hasTenantModulePermission(context.user, moduleKey, "view")) {
    return apiJson({ error: "Manifest viewing access is required.", code: "permission_denied" }, 403);
  }
  const { manifestNumber } = await routeContext.params;
  if (!manifestNumber || manifestNumber.length > 40) {
    return apiJson({ error: "Manifest number is invalid.", code: "invalid_manifest" }, 400);
  }
  const result = await context.database.query<{
    id: string;
    manifest_number: string;
    status: string;
    destination_station_id: string;
    destination: string;
    vehicle_registration: string | null;
    driver_name: string | null;
    driver_phone: string | null;
    route: string;
    shipment_count: number;
  }>(
    `SELECT manifest.id, manifest.manifest_number, manifest.status,
            manifest.destination_station_id, destination.name AS destination,
            manifest.vehicle_registration, manifest.driver_name, manifest.driver_phone,
            manifest.route,
            COUNT(link.shipment_id)::INTEGER AS shipment_count
     FROM manifests manifest
     JOIN stations destination ON destination.id = manifest.destination_station_id
     LEFT JOIN manifest_shipments link ON link.manifest_id = manifest.id
     WHERE manifest.manifest_number = $1
     GROUP BY manifest.id, destination.name`,
    [manifestNumber],
  );
  const manifest = result.rows[0];
  if (!manifest) return apiJson({ error: "Manifest was not found.", code: "manifest_not_found" }, 404);
  if (context.stationAssignment && manifest.destination_station_id !== context.stationAssignment.id) {
    const originCheck = await context.database.query<{ belongs: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM manifest_shipments link
         JOIN shipments shipment ON shipment.id = link.shipment_id
         WHERE link.manifest_id = $1 AND shipment.origin_station_id = $2
       ) AS belongs`,
      [manifest.id, context.stationAssignment.id],
    );
    if (!originCheck.rows[0]?.belongs) {
      return apiJson({ error: "Manifest is outside this station's scope.", code: "station_scope_denied" }, 403);
    }
  }
  const shipments = await context.database.query<{
    waybill_no: string;
    status: string;
    scanned_at: Date | null;
  }>(
    `SELECT shipment.waybill_no, shipment.status,
            (
              SELECT scan.created_at
              FROM mobile_station_scan_actions scan
              WHERE scan.waybill_no = shipment.waybill_no
                AND scan.action = 'receive'
                AND scan.station_id = $2
                AND scan.result->>'manifestNumber' = $3
              ORDER BY scan.created_at DESC
              LIMIT 1
            ) AS scanned_at
     FROM manifest_shipments link
     JOIN shipments shipment ON shipment.id = link.shipment_id
     WHERE link.manifest_id = $1
     ORDER BY shipment.waybill_no`,
    [manifest.id, manifest.destination_station_id, manifest.manifest_number],
  );
  return apiJson({
    manifestNumber: manifest.manifest_number,
    status: manifest.status,
    destination: manifest.destination,
    route: manifest.route,
    vehicle: manifest.vehicle_registration,
    driver: manifest.driver_name,
    driverPhone: manifest.driver_phone,
    shipmentCount: manifest.shipment_count,
    receivedCount: shipments.rows.filter((shipment) => shipment.scanned_at).length,
    shipments: shipments.rows.map((shipment) => ({
      waybill: shipment.waybill_no,
      status: shipment.status,
      scannedAt: shipment.scanned_at ? new Date(shipment.scanned_at).toISOString() : null,
    })),
  });
}
