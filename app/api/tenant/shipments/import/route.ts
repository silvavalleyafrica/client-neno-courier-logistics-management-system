import {
  apiJson,
  handleApiError,
  readJsonBody,
  requireTenantApiContext,
  TenantApiError,
  withTenantTransaction,
} from "@/app/lib/tenant-api";
import {
  insertShipment,
  parseShipmentInput,
} from "@/app/lib/shipment-service";

export async function POST(request: Request) {
  const context = await requireTenantApiContext(request, "shipments:write");
  if (context instanceof Response) return context;

  const body = await readJsonBody(request);
  if (body.error) return body.error;
  const shipments = body.value.shipments;
  if (!Array.isArray(shipments) || shipments.length < 1 || shipments.length > 500) {
    return apiJson({ error: "Import between 1 and 500 valid shipments per batch." }, 400);
  }

  try {
    const inputs = shipments.map((shipment) => {
      if (!shipment || typeof shipment !== "object" || Array.isArray(shipment)) {
        throw new TenantApiError("Every imported shipment must be a JSON object.");
      }
      return parseShipmentInput(shipment as Record<string, unknown>);
    });
    if (context.stationAssignment
      && inputs.some((input) => input.originStation !== context.stationAssignment?.name)) {
      throw new TenantApiError("Station-assigned accounts can only import shipments originating at their assigned station.", 403);
    }
    const created = await withTenantTransaction(context.database, async (client) => {
      const results = [];
      for (const input of inputs) {
        results.push(await insertShipment(client, context.user, input));
      }
      return results;
    });
    return apiJson({ shipments: created }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
