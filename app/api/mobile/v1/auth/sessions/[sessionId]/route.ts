import { randomUUID } from "node:crypto";
import { getMasterDatabase } from "@/app/lib/database";
import { requireMobileTenantContext } from "@/app/lib/mobile-api";
import { apiJson } from "@/app/lib/tenant-api";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function DELETE(
  request: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  const auth = await requireMobileTenantContext(request, "workspace:read");
  if (auth instanceof Response) return auth;
  const { sessionId } = await context.params;
  if (!uuidPattern.test(sessionId)) {
    return apiJson({ error: "Mobile session ID is invalid.", code: "invalid_session_id" }, 400);
  }

  const database = getMasterDatabase();
  const client = await database.connect();
  try {
    await client.query("BEGIN");
    const revoked = await client.query<{ id: string }>(
      `UPDATE mobile_device_sessions
       SET revoked_at = NOW()
       WHERE id = $1 AND user_id = $2 AND tenant_id = $3 AND revoked_at IS NULL
       RETURNING id`,
      [sessionId, auth.user.id, auth.user.tenantId],
    );
    if (!revoked.rows[0]) {
      await client.query("ROLLBACK");
      return apiJson({ error: "Active mobile session was not found.", code: "session_not_found" }, 404);
    }
    await client.query(
      "UPDATE mobile_refresh_tokens SET revoked_at = NOW() WHERE session_id = $1 AND revoked_at IS NULL",
      [sessionId],
    );
    await client.query(
      `INSERT INTO platform_audit_events
         (id, actor_user_id, tenant_id, event_type, entity_type, entity_id)
       VALUES ($1, $2, $3, 'auth.mobile.device_session.revoked', 'mobile_device_session', $4)`,
      [randomUUID(), auth.user.id, auth.user.tenantId, sessionId],
    );
    await client.query("COMMIT");
    return apiJson({ success: true, sessionId });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Cargo360 mobile session could not be revoked:", error instanceof Error ? error.name : "Unknown error");
    return apiJson({ error: "Mobile session could not be revoked.", code: "session_revoke_failed" }, 500);
  } finally {
    client.release();
  }
}
