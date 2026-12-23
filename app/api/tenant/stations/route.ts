import { randomUUID } from "node:crypto";
import {
  apiJson,
  handleApiError,
  readJsonBody,
  requireTenantApiContext,
  optionalText,
  requiredText,
  TenantApiError,
  withTenantTransaction,
} from "@/app/lib/tenant-api";

export async function POST(request: Request) {
  const context = await requireTenantApiContext(request, "stations:write");
  if (context instanceof Response) return context;
  if (context.stationAssignment) {
    return apiJson({ error: "Station-assigned accounts cannot create organization-wide stations." }, 403);
  }

  const body = await readJsonBody(request);
  if (body.error) return body.error;
  const input = body.value;

  try {
    const code = requiredText(input.code, "Station code", 20).toUpperCase();
    if (!/^[A-Z0-9-]+$/.test(code)) {
      throw new TenantApiError("Station code may contain only letters, numbers, and hyphens.");
    }
    const name = requiredText(input.name, "Station name", 120);
    const location = requiredText(input.location, "Station address", 240);
    const capacity = Number(input.capacity);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100000) {
      throw new TenantApiError("Station capacity must be a whole number above zero.");
    }

    const result = await withTenantTransaction(context.database, async (client) => {
      const id = randomUUID();
      await client.query(
        `INSERT INTO stations (
           id, station_code, name, town, county, address, contact_phone,
           contact_email, manager_name, capacity, operating_hours,
           mpesa_till_reference, status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'open')`,
        [
          id,
          code,
          name,
          name,
          optionalText(input.county, 120),
          location,
          optionalText(input.phone, 40),
          optionalText(input.email, 254),
          optionalText(input.manager, 160),
          capacity,
          optionalText(input.operatingHours, 120),
          optionalText(input.mpesaTill, 80),
        ],
      );
      return { id, name, code };
    });
    return apiJson(result, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
