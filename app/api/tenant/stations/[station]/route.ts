import {
  apiJson,
  handleApiError,
  readJsonBody,
  requireTenantApiContext,
  TenantApiError,
  withTenantTransaction,
} from "@/app/lib/tenant-api";

const stationStatuses = ["Open", "Busy", "Closed"] as const;

export async function PATCH(
  request: Request,
  context: { params: Promise<{ station: string }> },
) {
  const apiContext = await requireTenantApiContext(request, "stations:write");
  if (apiContext instanceof Response) return apiContext;

  const body = await readJsonBody(request, 30000);
  if (body.error) return body.error;
  const status = body.value.status;
  if (!stationStatuses.includes(status as (typeof stationStatuses)[number])) {
    return apiJson({ error: "Choose Open, Busy, or Closed." }, 400);
  }
  const { station } = await context.params;
  if (apiContext.stationAssignment && apiContext.stationAssignment.id !== station) {
    return apiJson({ error: "Station-assigned accounts can only update their own station." }, 403);
  }

  try {
    const updated = await withTenantTransaction(apiContext.database, async (client) => {
      const result = await client.query(
        `UPDATE stations
         SET status = $2, updated_at = NOW()
         WHERE id = $1::UUID
         RETURNING id, name, status`,
        [station, String(status).toLowerCase()],
      );
      if (!result.rows[0]) throw new TenantApiError("Station was not found.", 404);
      return result.rows[0];
    });
    return apiJson(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
