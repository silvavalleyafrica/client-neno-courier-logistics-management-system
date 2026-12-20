import { getCurrentUser } from "@/app/lib/auth";
import { getMasterDatabase } from "@/app/lib/database";
import { getEmailBaseUrl, sendCargoEmail } from "@/app/lib/email";
import { createInvitation, revokeInvitation, tenantInvitationRoles } from "@/app/lib/invitations";
import { isSameOriginRequest } from "@/app/lib/request-security";
import { apiJson, readJsonBody } from "@/app/lib/tenant-api";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return apiJson({ error: "A same-origin request is required." }, 403);
  }
  const actor = await getCurrentUser();
  if (!actor) return apiJson({ error: "Authentication required." }, 401);
  if (actor.systemRole !== "super_admin") {
    return apiJson({ error: "Platform administrator access is required." }, 403);
  }

  const body = await readJsonBody(request, 10_000);
  if ("error" in body) return body.error;
  const email = body.value.email;
  const fullName = body.value.fullName;
  const type = body.value.type;
  const tenantId = body.value.tenantId;
  const tenantRole = body.value.tenantRole;
  if (
    typeof email !== "string"
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    || email.trim().length > 254
    || typeof fullName !== "string"
    || fullName.trim().length < 2
    || fullName.trim().length > 120
    || (type !== "platform_support" && type !== "tenant_member")
    || (type === "tenant_member" && (
      typeof tenantId !== "string"
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenantId)
      || typeof tenantRole !== "string"
      || !tenantInvitationRoles.includes(tenantRole as (typeof tenantInvitationRoles)[number])
    ))
  ) {
    return apiJson({ error: "Provide a valid email, full name, invitation type, and workspace role." }, 400);
  }
  if (type === "platform_support" && (tenantId !== undefined || tenantRole !== undefined)) {
    return apiJson({ error: "Platform support invitations cannot include a tenant role." }, 400);
  }

  const normalizedEmail = email.trim().toLowerCase();
  const result = await createInvitation({
    email: normalizedEmail,
    fullName: fullName.trim(),
    type,
    tenantId: type === "tenant_member" ? tenantId as string : null,
    tenantRole: type === "tenant_member" ? tenantRole as (typeof tenantInvitationRoles)[number] : null,
    invitedByUserId: actor.id,
  });
  if (!result.created) {
    return apiJson({ error: "Invitations can only be sent to active organizations." }, 409);
  }

  try {
    const tenantName = type === "tenant_member"
      ? (await getMasterDatabase().query<{ name: string }>(
        "SELECT name FROM tenants WHERE id = $1",
        [tenantId],
      )).rows[0]?.name ?? "your organization"
      : null;
    const inviteUrl = new URL(`/invite/${result.token}`, getEmailBaseUrl(request));
    await sendCargoEmail({
      to: normalizedEmail,
      subject: "You're invited to Cargo360",
      heading: "Cargo360 account invitation",
      body: type === "platform_support"
        ? `${fullName.trim()}, you have been invited to join the Cargo360 platform support team. This invitation expires in seven days.`
        : `${fullName.trim()}, you have been invited to ${tenantName} as a ${tenantRole}. This invitation expires in seven days.`,
      actionLabel: "Accept invitation",
      actionUrl: inviteUrl.toString(),
    });
    return apiJson({ success: true, message: `Invitation sent to ${normalizedEmail}.` }, 201);
  } catch (error) {
    await revokeInvitation(result.invitationId);
    console.error("Cargo360 platform invitation email could not be delivered:", error instanceof Error ? error.message : "Unknown email error");
    return apiJson({ error: "The invitation could not be emailed. Check Resend configuration and try again." }, 503);
  }
}
