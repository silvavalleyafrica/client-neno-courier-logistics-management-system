import { apiJson, readJsonBody } from "@/app/lib/tenant-api";
import {
  completePasswordReset,
  createPasswordResetToken,
  invalidatePasswordResetToken,
} from "@/app/lib/account-security";
import { getEmailBaseUrl, sendCargoEmail } from "@/app/lib/email";
import { isSameOriginRequest } from "@/app/lib/request-security";

export const dynamic = "force-dynamic";

const genericResponse = {
  message: "If an eligible account matches those details, password reset instructions will be emailed shortly.",
};

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return apiJson({ error: "A same-origin request is required." }, 403);
  }
  const body = await readJsonBody(request, 10_000);
  if ("error" in body) return body.error;
  const email = body.value.email;
  const tenantPublicId = body.value.tenantPublicId;
  if (
    typeof email !== "string"
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    || email.trim().length > 254
    || (tenantPublicId !== undefined && (
      typeof tenantPublicId !== "string"
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenantPublicId)
    ))
  ) {
    return apiJson({ error: "Enter a valid account email address." }, 400);
  }

  const normalizedEmail = email.trim().toLowerCase();
  const scope = typeof tenantPublicId === "string" ? tenantPublicId : null;
  try {
    const reset = await createPasswordResetToken(normalizedEmail, scope);
    if (!reset) return apiJson(genericResponse);

    const baseUrl = getEmailBaseUrl(request);
    const link = new URL(`/reset-password?token=${encodeURIComponent(reset.token)}`, baseUrl);
    try {
      await sendCargoEmail({
        to: normalizedEmail,
        subject: "Reset your Cargo360 password",
        heading: "Password reset requested",
        body: "Use the secure link below to choose a new password. This link expires in 30 minutes and can only be used once. If you did not request a reset, you can ignore this email.",
        actionLabel: "Reset password",
        actionUrl: link.toString(),
      });
    } catch (error) {
      await invalidatePasswordResetToken(reset.token);
      console.error("Cargo360 password reset email could not be delivered:", error instanceof Error ? error.message : "Unknown email error");
    }
    return apiJson(genericResponse);
  } catch (error) {
    console.error("Cargo360 password reset request failed:", error instanceof Error ? error.message : "Unknown error");
    return apiJson({ error: "Password reset could not be requested. Please try again later." }, 500);
  }
}

export async function PATCH(request: Request) {
  if (!isSameOriginRequest(request)) {
    return apiJson({ error: "A same-origin request is required." }, 403);
  }
  const body = await readJsonBody(request, 10_000);
  if ("error" in body) return body.error;
  const token = body.value.token;
  const password = body.value.password;
  const confirmPassword = body.value.confirmPassword;
  if (
    typeof token !== "string"
    || !/^[A-Za-z0-9_-]{43}$/.test(token)
    || typeof password !== "string"
    || password.length < 12
    || password.length > 128
    || password !== confirmPassword
  ) {
    return apiJson({ error: "Check the reset link and enter matching passwords of at least 12 characters." }, 400);
  }

  try {
    const result = await completePasswordReset(token, password);
    if (!result) return apiJson({ error: "This password reset link is invalid, expired, or already used." }, 400);
    return apiJson({ success: true, redirectTo: result.redirectTo });
  } catch (error) {
    console.error("Cargo360 password reset could not be completed:", error instanceof Error ? error.message : "Unknown error");
    return apiJson({ error: "Password could not be updated. Please request a new reset link." }, 500);
  }
}
