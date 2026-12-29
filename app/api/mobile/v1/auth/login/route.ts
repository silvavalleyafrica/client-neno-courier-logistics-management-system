import { createMobileSessionForCredentials } from "@/app/lib/auth";
import { mobileBearerToken, requireSecureMobileTransport } from "@/app/lib/mobile-api";
import { apiJson, readJsonBody } from "@/app/lib/tenant-api";
import { isSameOriginRequest } from "@/app/lib/request-security";

export async function POST(request: Request) {
  const secureTransportError = requireSecureMobileTransport(request);
  if (secureTransportError) return secureTransportError;
  if (request.headers.has("origin") && !isSameOriginRequest(request)) {
    return apiJson({ error: "Cross-origin mobile sign-in is not allowed.", code: "origin_not_allowed" }, 403);
  }
  if (mobileBearerToken(request)) {
    return apiJson({ error: "Sign-in must not include an existing Bearer token.", code: "unexpected_auth" }, 400);
  }

  const body = await readJsonBody(request, 8_000);
  if (body.error) return body.error;
  const { email, password, tenantIdentifier, deviceName, appVersion } = body.value;
  if (
    typeof email !== "string"
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    || email.trim().length > 254
    || typeof password !== "string"
    || password.length === 0
    || password.length > 128
    || typeof tenantIdentifier !== "string"
    || tenantIdentifier.trim().length < 1
    || tenantIdentifier.trim().length > 120
    || typeof deviceName !== "string"
    || deviceName.trim().length < 1
    || deviceName.trim().length > 80
    || (appVersion !== undefined
      && (typeof appVersion !== "string" || appVersion.length > 40))
  ) {
    return apiJson({ error: "Email, password, organization, and device name are required.", code: "invalid_credentials" }, 400);
  }

  const session = await createMobileSessionForCredentials({
    email: email.trim().toLowerCase(),
    password,
    tenantIdentifier: tenantIdentifier.trim(),
    deviceName: deviceName.replace(/[\u0000-\u001f\u007f]/g, "").trim(),
    appVersion: typeof appVersion === "string"
      ? appVersion.replace(/[\u0000-\u001f\u007f]/g, "").trim()
      : "",
  });
  if (!session) {
    return apiJson({ error: "Email, password, or organization is incorrect.", code: "invalid_credentials" }, 401);
  }
  return apiJson(session, 201);
}
