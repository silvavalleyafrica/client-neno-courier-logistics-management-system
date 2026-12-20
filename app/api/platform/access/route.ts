import { getCurrentUser, returnToPlatformAdminSession, switchPlatformAdminToTenant } from "@/app/lib/auth";
import { apiJson, readJsonBody } from "@/app/lib/tenant-api";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return apiJson({ error: "A same-origin request is required." }, 403);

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

  const user = await getCurrentUser();
  if (!user) return apiJson({ error: "Authentication required." }, 401);
  if (user.systemRole !== "super_admin") {
    return apiJson({ error: "Platform administrator access is required." }, 403);
  }

  const body = await readJsonBody(request, 10_000);
  if ("error" in body) return body.error;
  if (body.value.action === "return") {
    const result = await returnToPlatformAdminSession();
    return result.ok
      ? apiJson({ success: true, redirectTo: "/platform-admin" })
      : apiJson({ error: result.error }, result.status);
  }

  const tenantPublicId = body.value.tenantPublicId;
  if (body.value.action !== "enter" || typeof tenantPublicId !== "string") {
    return apiJson({ error: "A valid platform access action is required." }, 400);
  }

  const result = await switchPlatformAdminToTenant(tenantPublicId);
  return result.ok
    ? apiJson({ success: true, redirectTo: `/${result.tenantPublicId}/business-intelligence` })
    : apiJson({ error: result.error }, result.status);
}
