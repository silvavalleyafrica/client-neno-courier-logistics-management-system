import { moduleByTitle } from "@/app/data/module-catalog";
import { recordMobileScan } from "@/app/lib/mobile-scans";
import { requireMobileTenantContext } from "@/app/lib/mobile-api";
import { apiJson, handleApiError, readJsonBody } from "@/app/lib/tenant-api";
import { hasTenantModulePermission } from "@/app/lib/tenant-permissions";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  routeContext: { params: Promise<{ manifestNumber: string }> },
) {
  const context = await requireMobileTenantContext(request, "manifests:write");
  if (context instanceof Response) return context;
  const shipmentsModule = moduleByTitle.get("Shipments & Consignments")?.key;
  if (!shipmentsModule || !hasTenantModulePermission(context.user, shipmentsModule, "update")) {
    return apiJson({ error: "Shipment update access is required.", code: "permission_denied" }, 403);
  }
  const body = await readJsonBody(request, 8_000);
  if (body.error) return body.error;
  const { manifestNumber } = await routeContext.params;
  const waybill = typeof body.value.waybill === "string"
    ? body.value.waybill.trim().toUpperCase()
    : "";
  const clientActionId = body.value.clientActionId;
  if (!manifestNumber || manifestNumber.length > 40 || !waybill || waybill.length > 40
    || typeof clientActionId !== "string" || !uuidPattern.test(clientActionId)) {
    return apiJson({ error: "A valid manifest number, waybill, and UUID clientActionId are required.", code: "invalid_scan" }, 400);
  }
  try {
    const result = await recordMobileScan(context, {
      action: "receive",
      waybill,
      clientActionId,
      manifestNumber,
    });
    return apiJson(result, result.duplicate ? 200 : 201);
  } catch (error) {
    return handleApiError(error);
  }
}
