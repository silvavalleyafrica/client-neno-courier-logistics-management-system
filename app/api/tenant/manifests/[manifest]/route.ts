import {
  apiJson,
  handleApiError,
  optionalText,
  readJsonBody,
  requireTenantApiContext,
  TenantApiError,
  withTenantTransaction,
} from "@/app/lib/tenant-api";
import { enqueueShipmentNotice } from "@/app/lib/tenant-notifications";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ manifest: string }> },
) {
  const apiContext = await requireTenantApiContext(request, "manifests:write");
  if (apiContext instanceof Response) return apiContext;

  const body = await readJsonBody(request, 30000);
  if (body.error) return body.error;
  const action = body.value.action;
  if (!["dispatch", "arrive", "close"].includes(String(action))) {
    return apiJson({ error: "Choose dispatch, arrive, or close." }, 400);
  }
  const discrepancy = optionalText(body.value.discrepancy, 1500);
  const { manifest: manifestNumber } = await context.params;

  try {
    const updated = await withTenantTransaction(apiContext.database, async (client) => {
      const result = await client.query<{
        id: string;
        status: string;
        destination: string;
      }>(
        `SELECT m.id, m.status, station.name AS destination
         FROM manifests m
         JOIN stations station ON station.id = m.destination_station_id
         WHERE m.manifest_number = $1
         FOR UPDATE OF m`,
        [manifestNumber],
      );
      const manifest = result.rows[0];
      if (!manifest) throw new TenantApiError("Manifest was not found.", 404);

      if (action === "dispatch") {
        if (manifest.status !== "Draft") {
          throw new TenantApiError("Only a draft manifest can be dispatched.", 409);
        }
        await client.query(
          `UPDATE manifests SET status = 'Dispatched', updated_at = NOW() WHERE id = $1`,
          [manifest.id],
        );
        await client.query(
          `UPDATE shipments s
           SET status = 'Dispatched', updated_at = NOW()
           FROM manifest_shipments ms
           WHERE ms.manifest_id = $1 AND s.id = ms.shipment_id`,
          [manifest.id],
        );
        await client.query(
          `INSERT INTO shipment_events
             (id, shipment_id, status, detail, location, actor_user_id, actor_name)
           SELECT gen_random_uuid(), s.id, 'Dispatched',
                  'Dispatched on manifest ' || $1 || '.',
                  $2, $3, $4
           FROM manifest_shipments ms
           JOIN shipments s ON s.id = ms.shipment_id
           WHERE ms.manifest_id = $5`,
          [manifestNumber, manifest.destination, apiContext.user.id, apiContext.user.fullName, manifest.id],
        );
      } else if (action === "arrive") {
        if (manifest.status !== "Dispatched") {
          throw new TenantApiError("Only a dispatched manifest can be received.", 409);
        }
        await client.query(
          `UPDATE manifests
           SET status = 'Arrived', received_by = $2, discrepancy_notes = $3, updated_at = NOW()
           WHERE id = $1`,
          [manifest.id, apiContext.user.fullName, discrepancy],
        );
        await client.query(
          `UPDATE shipments s
           SET status = 'Arrived at destination station', updated_at = NOW()
           FROM manifest_shipments ms
           WHERE ms.manifest_id = $1 AND s.id = ms.shipment_id`,
          [manifest.id],
        );
        await client.query(
          `INSERT INTO shipment_events
             (id, shipment_id, status, detail, location, actor_user_id, actor_name)
           SELECT gen_random_uuid(), s.id, 'Arrived at destination station',
                  'Manifest ' || $1 || ' received at ' || $2 || $3,
                  $2, $4, $5
           FROM manifest_shipments ms
           JOIN shipments s ON s.id = ms.shipment_id
           WHERE ms.manifest_id = $6`,
          [
            manifestNumber,
            manifest.destination,
            discrepancy ? '; discrepancy noted.' : '; no discrepancy recorded.',
            apiContext.user.id,
            apiContext.user.fullName,
            manifest.id,
          ],
        );
        const shipments = await client.query<{ id: string }>(
          `SELECT shipment_id AS id FROM manifest_shipments WHERE manifest_id = $1`,
          [manifest.id],
        );
        for (const shipment of shipments.rows) {
          await enqueueShipmentNotice(client, shipment.id, "Arrived at destination station");
        }
      } else {
        if (manifest.status !== "Arrived") {
          throw new TenantApiError("Only an arrived manifest can be closed.", 409);
        }
        await client.query(
          `UPDATE manifests SET status = 'Closed', updated_at = NOW() WHERE id = $1`,
          [manifest.id],
        );
      }

      return { id: manifestNumber, status: action };
    });
    return apiJson(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
