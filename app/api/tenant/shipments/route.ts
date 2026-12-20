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

  try {
    const input = parseShipmentInput(body.value);
    if (context.user.tenantRole === "station_agent"
      && input.originStation !== context.stationAssignment?.name) {
      throw new TenantApiError("Station users can only create shipments from their assigned station.", 403);
    }
    const created = await withTenantTransaction(context.database, (client) =>
      insertShipment(client, context.user, input),
    );
    return apiJson(created, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
