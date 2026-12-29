import { getCurrentUser, touchMobileSession } from "./auth";
import {
  apiJson,
  requireTenantApiContext,
  type TenantApiContext,
  type TenantPermission,
} from "./tenant-api";

const mobileBearerPattern = /^Bearer ([A-Za-z0-9_-]{43})$/;

export function mobileBearerToken(request: Request) {
  return request.headers.get("authorization")?.match(mobileBearerPattern)?.[1] ?? null;
}

export function requireSecureMobileTransport(request: Request) {
  if (process.env.NODE_ENV !== "production" || new URL(request.url).protocol === "https:") {
    return null;
  }
  return apiJson({ error: "HTTPS is required for mobile API connections.", code: "https_required" }, 426);
}

export async function requireMobileTenantContext(
  request: Request,
  permission: TenantPermission,
): Promise<TenantApiContext | Response> {
  const secureTransportError = requireSecureMobileTransport(request);
  if (secureTransportError) return secureTransportError;
  const accessToken = mobileBearerToken(request);
  if (!accessToken) {
    return apiJson({ error: "A valid mobile Bearer token is required.", code: "mobile_auth_required" }, 401);
  }
  const user = await getCurrentUser();
  if (!user) {
    return apiJson({ error: "Mobile session is invalid or expired.", code: "mobile_session_expired" }, 401);
  }
  await touchMobileSession(accessToken);
  return requireTenantApiContext(request, permission);
}
