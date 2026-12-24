import { apiJson, readJsonBody } from "@/app/lib/tenant-api";
import { acceptInvitation, getInvitation } from "@/app/lib/invitations";
import { isSameOriginRequest } from "@/app/lib/request-security";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return apiJson({ error: "Invitation is invalid or expired." }, 404);
  }
  const invitation = await getInvitation(token);
  if (!invitation) return apiJson({ error: "Invitation is invalid or expired." }, 404);
  return apiJson({
    email: invitation.email,
    full_name: invitation.full_name,
    invitation_type: invitation.invitation_type,
    tenant_role: invitation.tenant_role,
    tenant_name: invitation.tenant_name,
    existing_user: invitation.existing_user,
  });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  if (!isSameOriginRequest(request)) {
    return apiJson({ error: "A same-origin request is required." }, 403);
  }
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return apiJson({ error: "Invitation is invalid or expired." }, 400);
  }
  const body = await readJsonBody(request, 10_000);
  if ("error" in body) return body.error;
  const password = body.value.password;
  if (password !== undefined && typeof password !== "string") {
    return apiJson({ error: "Password must be text." }, 400);
  }
  if (
    typeof password === "string"
    && password !== body.value.confirmPassword
  ) {
    return apiJson({ error: "The passwords do not match." }, 400);
  }

  try {
    const result = await acceptInvitation({
      token,
      password: typeof password === "string" ? password : undefined,
    });
    if (!result.accepted) {
      const error = result.reason === "password_required"
        ? "Set a password between 12 and 128 characters to activate this account."
        : result.reason === "account_suspended"
          ? "This account is suspended. Contact a Cargo360 administrator."
          : result.reason === "account_role_conflict"
            ? "This invitation conflicts with the account's existing role. Contact an administrator."
            : result.reason === "session_unavailable"
              ? "Cargo360 is not ready to activate this account. Contact an administrator."
            : "Invitation is invalid, expired, or already used.";
      return apiJson({ error }, 400);
    }
    return apiJson({
      success: true,
      authenticated: result.authenticated,
      redirectTo: result.redirectTo,
    });
  } catch (error) {
    console.error("Cargo360 invitation could not be accepted:", error instanceof Error ? error.message : "Unknown error");
    return apiJson({ error: "Invitation could not be accepted. Please try again." }, 500);
  }
}
