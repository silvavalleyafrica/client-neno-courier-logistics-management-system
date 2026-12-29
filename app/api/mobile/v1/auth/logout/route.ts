import { revokeMobileSession } from "@/app/lib/auth";
import { mobileBearerToken, requireSecureMobileTransport } from "@/app/lib/mobile-api";
import { apiJson, readJsonBody } from "@/app/lib/tenant-api";

export async function POST(request: Request) {
  const secureTransportError = requireSecureMobileTransport(request);
  if (secureTransportError) return secureTransportError;

  const accessToken = mobileBearerToken(request);
  let refreshToken: string | undefined;
  if (!accessToken) {
    const body = await readJsonBody(request, 2_000);
    if (body.error) return body.error;
    if (typeof body.value.refreshToken === "string"
      && /^[A-Za-z0-9_-]{43}$/.test(body.value.refreshToken)) {
      refreshToken = body.value.refreshToken;
    }
  }
  if (!accessToken && !refreshToken) {
    return apiJson({ error: "An active mobile access or refresh token is required.", code: "mobile_auth_required" }, 401);
  }
  await revokeMobileSession({ accessToken: accessToken ?? undefined, refreshToken });
  return apiJson({ success: true });
}
