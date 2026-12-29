import { getMasterDatabase } from "@/app/lib/database";
import { mobileBearerToken, requireMobileTenantContext } from "@/app/lib/mobile-api";
import { apiJson } from "@/app/lib/tenant-api";
import { resolveMobileSessionId } from "@/app/lib/auth";

export async function GET(request: Request) {
  const context = await requireMobileTenantContext(request, "workspace:read");
  if (context instanceof Response) return context;
  const currentSessionId = await resolveMobileSessionId({
    accessToken: mobileBearerToken(request) ?? undefined,
  });
  const sessions = await getMasterDatabase().query<{
    id: string;
    device_name: string;
    app_version: string;
    created_at: Date;
    last_seen_at: Date;
    access_expires_at: Date;
  }>(
    `SELECT id, device_name, app_version, created_at, last_seen_at, access_expires_at
     FROM mobile_device_sessions
     WHERE user_id = $1 AND tenant_id = $2 AND revoked_at IS NULL
       AND refresh_expires_at > NOW()
     ORDER BY last_seen_at DESC
     LIMIT 50`,
    [context.user.id, context.user.tenantId],
  );
  return apiJson({
    sessions: sessions.rows.map((session) => ({
      id: session.id,
      deviceName: session.device_name,
      appVersion: session.app_version,
      createdAt: new Date(session.created_at).toISOString(),
      lastSeenAt: new Date(session.last_seen_at).toISOString(),
      accessExpiresAt: new Date(session.access_expires_at).toISOString(),
      current: session.id === currentSessionId,
    })),
  });
}
