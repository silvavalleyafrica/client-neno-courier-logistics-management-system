import { randomBytes, randomUUID, createHash } from "node:crypto";
import { getCurrentUser } from "@/app/lib/auth";
import { apiJson, readJsonBody } from "@/app/lib/tenant-api";
import { getMasterDatabase, getTenantDatabase } from "@/app/lib/database";

export const dynamic = "force-dynamic";

function isIntegrationAdmin(user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>) {
  return user.systemRole === "super_admin"
    || user.tenantRole === "tenant_owner"
    || user.tenantRole === "admin";
}

async function getAuthorizedUser(request: Request) {
  const user = await getCurrentUser();
  if (!user) return { response: apiJson({ error: "Authentication required." }, 401) } as const;
  if (user.tenantStatus !== "active" || user.membershipStatus !== "active") {
    return { response: apiJson({ error: "This tenant workspace is not active." }, 403) } as const;
  }
  if (!isIntegrationAdmin(user)) {
    return { response: apiJson({ error: "Only workspace administrators can manage API keys." }, 403) } as const;
  }
  if (request.method !== "GET") {
    const origin = request.headers.get("origin");
    if (origin) {
      const requestOrigin = new URL(request.url);
      const host = request.headers.get("host");
      if (host) requestOrigin.host = host;
      try {
        if (new URL(origin).origin !== requestOrigin.origin) {
          return { response: apiJson({ error: "Cross-origin requests are not allowed." }, 403) } as const;
        }
      } catch {
        return { response: apiJson({ error: "Cross-origin requests are not allowed." }, 403) } as const;
      }
    }
  }
  return { user, database: getTenantDatabase(user.tenantSlug) } as const;
}

export async function GET(request: Request) {
  const context = await getAuthorizedUser(request);
  if ("response" in context) return context.response;
  const result = await context.database.query<{
    id: string;
    name: string;
    key_prefix: string;
    scopes: string[];
    status: string;
    created_at: Date;
    last_used_at: Date | null;
    revoked_at: Date | null;
  }>(
    `SELECT id, name, key_prefix, scopes, status, created_at, last_used_at, revoked_at
     FROM external_api_keys
     ORDER BY created_at DESC`,
  );
  return apiJson({
    keys: result.rows.map((key) => ({
      id: key.id,
      name: key.name,
      prefix: key.key_prefix,
      scopes: key.scopes,
      status: key.status,
      createdAt: key.created_at.toISOString(),
      lastUsedAt: key.last_used_at?.toISOString() ?? null,
      revokedAt: key.revoked_at?.toISOString() ?? null,
    })),
  });
}

export async function POST(request: Request) {
  const context = await getAuthorizedUser(request);
  if ("response" in context) return context.response;
  const body = await readJsonBody(request, 4096);
  if ("error" in body) return body.error;
  const name = body.value.name;
  if (typeof name !== "string" || !name.trim() || name.trim().length > 80) {
    return apiJson({ error: "Key name must contain 1 to 80 characters." }, 400);
  }

  const secret = `c360_live_${randomBytes(32).toString("base64url")}`;
  const prefix = secret.slice(0, 18);
  const hash = createHash("sha256").update(secret).digest("hex");
  const id = randomUUID();
  await context.database.query(
    `INSERT INTO external_api_keys (id, name, key_prefix, key_hash, created_by_user_id)
     VALUES ($1, $2, $3, $4, $5)`,
    [id, name.trim(), prefix, hash, context.user.id],
  );
  await getMasterDatabase().query(
    `INSERT INTO platform_audit_events (id, actor_user_id, tenant_id, event_type, entity_type, entity_id, details)
     VALUES ($1, $2, $3, 'external_api_key.created', 'external_api_key', $4, $5::jsonb)`,
    [randomUUID(), context.user.id, context.user.tenantId, id, JSON.stringify({ name: name.trim(), prefix })],
  );
  return apiJson({ id, name: name.trim(), key: secret, prefix, scopes: ["shipments:read"] }, 201);
}

export async function DELETE(request: Request) {
  const context = await getAuthorizedUser(request);
  if ("response" in context) return context.response;
  const id = new URL(request.url).searchParams.get("id");
  if (!id || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) {
    return apiJson({ error: "A valid API key id is required." }, 400);
  }
  const result = await context.database.query<{ id: string; name: string; key_prefix: string }>(
    `UPDATE external_api_keys
     SET status = 'revoked', revoked_at = NOW()
     WHERE id = $1 AND status = 'active'
     RETURNING id, name, key_prefix`,
    [id],
  );
  const revoked = result.rows[0];
  if (!revoked) return apiJson({ error: "Active API key was not found." }, 404);
  await getMasterDatabase().query(
    `INSERT INTO platform_audit_events (id, actor_user_id, tenant_id, event_type, entity_type, entity_id, details)
     VALUES ($1, $2, $3, 'external_api_key.revoked', 'external_api_key', $4, $5::jsonb)`,
    [randomUUID(), context.user.id, context.user.tenantId, id, JSON.stringify({ name: revoked.name, prefix: revoked.key_prefix })],
  );
  return apiJson({ id, status: "revoked" });
}
