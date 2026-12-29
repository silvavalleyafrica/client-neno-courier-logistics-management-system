import { rotateMobileRefreshToken } from "@/app/lib/auth";
import { requireSecureMobileTransport } from "@/app/lib/mobile-api";
import { apiJson, readJsonBody } from "@/app/lib/tenant-api";

export async function POST(request: Request) {
  const secureTransportError = requireSecureMobileTransport(request);
  if (secureTransportError) return secureTransportError;
  const body = await readJsonBody(request, 2_000);
  if (body.error) return body.error;
  const refreshToken = body.value.refreshToken;
  if (typeof refreshToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(refreshToken)) {
    return apiJson({ error: "A valid refresh token is required.", code: "invalid_refresh_token" }, 400);
  }

  const rotated = await rotateMobileRefreshToken(refreshToken);
  if (!rotated) {
    return apiJson({ error: "Mobile session is invalid, expired, revoked, or requires sign-in again.", code: "mobile_session_expired" }, 401);
  }
  return apiJson(rotated);
}
