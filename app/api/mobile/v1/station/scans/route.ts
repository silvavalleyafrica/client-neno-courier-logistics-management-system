import { moduleByTitle } from "@/app/data/module-catalog";
import { recordMobileScan } from "@/app/lib/mobile-scans";
import { requireMobileTenantContext } from "@/app/lib/mobile-api";
import { apiJson, handleApiError, readJsonBody } from "@/app/lib/tenant-api";
import { hasTenantModulePermission } from "@/app/lib/tenant-permissions";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const context = await requireMobileTenantContext(request, "shipments:write");
  if (context instanceof Response) return context;
  const shipmentsModule = moduleByTitle.get("Shipments & Consignments")?.key;
  if (!shipmentsModule || !hasTenantModulePermission(context.user, shipmentsModule, "update")) {
    return apiJson({ error: "Shipment update access is required.", code: "permission_denied" }, 403);
  }
  const body = await readJsonBody(request, 8_000);
  if (body.error) return body.error;
  const action = body.value.action;
  const waybill = typeof body.value.waybill === "string"
    ? body.value.waybill.trim().toUpperCase()
    : "";
  const clientActionId = body.value.clientActionId;
  const recipientName = typeof body.value.recipientName === "string"
    ? body.value.recipientName.trim()
    : undefined;
  const manifestNumber = typeof body.value.manifestNumber === "string"
    ? body.value.manifestNumber.trim()
    : undefined;
  if ((action !== "receive" && action !== "collect")
    || !waybill || waybill.length > 40
    || typeof clientActionId !== "string" || !uuidPattern.test(clientActionId)
    || (action === "collect" && (!recipientName || recipientName.length > 160))
    || (manifestNumber !== undefined && (!manifestNumber || manifestNumber.length > 40))) {
    return apiJson({
      error: "Provide a valid action, waybill, UUID clientActionId, and recipient name when collecting.",
      code: "invalid_scan",
    }, 400);
  }
  try {
    const result = await recordMobileScan(context, {
      action,
      waybill,
      clientActionId,
      ...(recipientName ? { recipientName } : {}),
      ...(manifestNumber ? { manifestNumber } : {}),
    });
    return apiJson(result, result.duplicate ? 200 : 201);
  } catch (error) {
    return handleApiError(error);
  }
}
