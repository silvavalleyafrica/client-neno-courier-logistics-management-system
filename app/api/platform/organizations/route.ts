import { getCurrentUser } from "@/app/lib/auth";
import { apiJson, readJsonBody } from "@/app/lib/tenant-api";
import { listPlatformOrganizations, setTenantStatus } from "@/app/lib/platform";

export const dynamic = "force-dynamic";

async function requirePlatformAdmin() {
  const user = await getCurrentUser();
  if (!user) return { error: apiJson({ error: "Authentication required." }, 401) } as const;
  if (user.systemRole !== "super_admin") {
    return { error: apiJson({ error: "Platform administrator access is required." }, 403) } as const;
  }
  return { user } as const;
}

export async function GET() {
  const authorization = await requirePlatformAdmin();
  if ("error" in authorization) return authorization.error;

  try {
    return apiJson(await listPlatformOrganizations());
  } catch (error) {
    console.error("Could not load platform organizations:", error);
    return apiJson({ error: "Organizations could not be loaded." }, 500);
  }
}

export async function PATCH(request: Request) {
  const authorization = await requirePlatformAdmin();
  if ("error" in authorization) return authorization.error;

  const origin = request.headers.get("origin");
  if (origin) {
    let providedOrigin: URL;
    try {
      providedOrigin = new URL(origin);
    } catch {
      return apiJson({ error: "Cross-origin requests are not allowed." }, 403);
    }
    const requestOrigin = new URL(request.url);
    const host = request.headers.get("host");
    const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    if (host) requestOrigin.host = host;
    if (protocol === "http" || protocol === "https") requestOrigin.protocol = `${protocol}:`;
    if (providedOrigin.origin !== requestOrigin.origin) {
      return apiJson({ error: "Cross-origin requests are not allowed." }, 403);
    }
  }

  const body = await readJsonBody(request, 10_000);
  if ("error" in body) return body.error;
  const tenantId = body.value.tenantId;
  const status = body.value.status;
  if (
    typeof tenantId !== "string"
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenantId)
    || (status !== "active" && status !== "suspended")
  ) {
    return apiJson({ error: "A valid organization and status are required." }, 400);
  }

  try {
    const result = await setTenantStatus(tenantId, status, authorization.user.id);
    if (!result.updated && result.reason === "database_not_ready") {
      return apiJson({
        error: "This organization cannot be activated until its dedicated database is configured and all tenant migrations have completed.",
        databaseEnvKey: result.databaseEnvKey,
        databaseReason: result.databaseReason,
      }, 409);
    }
    if (!result.updated) return apiJson({ error: "Organization not found." }, 404);
    return apiJson({ success: true });
  } catch (error) {
    console.error("Could not update platform organization:", error);
    return apiJson({ error: "Organization status could not be updated." }, 500);
  }
}
