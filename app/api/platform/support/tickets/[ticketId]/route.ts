import { getCurrentUser } from "@/app/lib/auth";
import { getEmailBaseUrl, sendCargoEmail } from "@/app/lib/email";
import {
  getPlatformSupportTicket,
  supportPriorities,
  supportStatuses,
  updatePlatformSupportTicket,
} from "@/app/lib/support-tickets";
import { isSameOriginRequest } from "@/app/lib/request-security";
import { apiJson, readJsonBody } from "@/app/lib/tenant-api";

export const dynamic = "force-dynamic";

async function requireSupportAgent() {
  const user = await getCurrentUser();
  if (!user) return { error: apiJson({ error: "Authentication required." }, 401) } as const;
  if (!["super_admin", "platform_support"].includes(user.systemRole)) {
    return { error: apiJson({ error: "Cargo360 support access is required." }, 403) } as const;
  }
  return { user } as const;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ ticketId: string }> },
) {
  const access = await requireSupportAgent();
  if ("error" in access) return access.error;
  const { ticketId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ticketId)) {
    return apiJson({ error: "Ticket ID is invalid." }, 400);
  }
  try {
    const ticket = await getPlatformSupportTicket(ticketId);
    return ticket ? apiJson(ticket) : apiJson({ error: "Ticket not found." }, 404);
  } catch (error) {
    console.error("Cargo360 support ticket could not be loaded:", error);
    return apiJson({ error: "Support ticket could not be loaded." }, 500);
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ ticketId: string }> },
) {
  if (!isSameOriginRequest(request)) {
    return apiJson({ error: "A same-origin request is required." }, 403);
  }
  const access = await requireSupportAgent();
  if ("error" in access) return access.error;
  const { ticketId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ticketId)) {
    return apiJson({ error: "Ticket ID is invalid." }, 400);
  }
  const body = await readJsonBody(request, 20_000);
  if ("error" in body) return body.error;
  const { status, priority, assigneeId, reply, internal } = body.value;
  if (status !== undefined && !supportStatuses.includes(status as (typeof supportStatuses)[number])) {
    return apiJson({ error: "Choose a valid ticket status." }, 400);
  }
  if (priority !== undefined && !supportPriorities.includes(priority as (typeof supportPriorities)[number])) {
    return apiJson({ error: "Choose a valid priority." }, 400);
  }
  if (
    assigneeId !== undefined
    && assigneeId !== null
    && (typeof assigneeId !== "string"
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assigneeId))
  ) {
    return apiJson({ error: "Assignee ID is invalid." }, 400);
  }
  if (reply !== undefined && (
    typeof reply !== "string" || !reply.trim() || reply.trim().length > 10_000
  )) {
    return apiJson({ error: "Reply must contain 1 to 10,000 characters." }, 400);
  }
  if (internal !== undefined && typeof internal !== "boolean") {
    return apiJson({ error: "Internal note must be true or false." }, 400);
  }
  if (status === undefined && priority === undefined && assigneeId === undefined && reply === undefined) {
    return apiJson({ error: "Choose a ticket change to save." }, 400);
  }

  try {
    const result = await updatePlatformSupportTicket({
      ticketId,
      actorId: access.user.id,
      ...(status ? { status: status as (typeof supportStatuses)[number] } : {}),
      ...(priority ? { priority: priority as (typeof supportPriorities)[number] } : {}),
      ...(assigneeId !== undefined ? { assigneeId: assigneeId as string | null } : {}),
      ...(typeof reply === "string" ? { message: reply.trim(), internal: Boolean(internal) } : {}),
    });
    if (!result) return apiJson({ error: "Support ticket not found." }, 404);
    if (result === "invalid_assignee") return apiJson({ error: "Choose an active Cargo360 support agent." }, 400);

    let emailSent: boolean | null = null;
    if (result.publicReply) {
      try {
        const replyUrl = new URL(`/${result.tenantPublicId}/support-tickets?ticketId=${encodeURIComponent(result.ticketId)}`, getEmailBaseUrl(request));
        await sendCargoEmail({
          to: result.requesterEmail,
          subject: `Update on your Cargo360 support ticket: ${result.subject}`,
          heading: "Cargo360 support replied",
          body: "A support agent replied to your request. Sign in to your organization workspace to view the response and continue the conversation.",
          actionLabel: "View support ticket",
          actionUrl: replyUrl.toString(),
        });
        emailSent = true;
      } catch (error) {
        emailSent = false;
        console.error("Cargo360 support reply email could not be delivered:", error instanceof Error ? error.message : "Unknown email error");
      }
    }
    return apiJson({ success: true, emailSent });
  } catch (error) {
    console.error("Cargo360 support ticket could not be updated:", error);
    return apiJson({ error: "Support ticket could not be updated." }, 500);
  }
}
