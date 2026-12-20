import { getEmailBaseUrl, sendCargoEmail } from "@/app/lib/email";
import {
  addTenantSupportReply,
  createSupportTicket,
  getTenantSupportTicket,
  listTenantSupportTickets,
  supportCategories,
} from "@/app/lib/support-tickets";
import { apiJson, readJsonBody, requireTenantApiContext } from "@/app/lib/tenant-api";
import { isSameOriginRequest } from "@/app/lib/request-security";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const context = await requireTenantApiContext(request, "workspace:read");
  if (context instanceof Response) return context;
  try {
    const ticketId = new URL(request.url).searchParams.get("ticketId");
    if (ticketId) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ticketId)) {
        return apiJson({ error: "Ticket ID is invalid." }, 400);
      }
      const ticket = await getTenantSupportTicket(ticketId, context.user.tenantId);
      return ticket ? apiJson(ticket) : apiJson({ error: "Ticket not found." }, 404);
    }
    return apiJson(await listTenantSupportTickets(context.user.tenantId));
  } catch (error) {
    console.error("Cargo360 workspace support tickets could not be loaded:", error);
    return apiJson({ error: "Support tickets could not be loaded." }, 500);
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return apiJson({ error: "A same-origin request is required." }, 403);
  }
  const context = await requireTenantApiContext(request, "workspace:read");
  if (context instanceof Response) return context;
  const body = await readJsonBody(request, 30_000);
  if ("error" in body) return body.error;

  const ticketId = body.value.ticketId;
  const message = body.value.message;
  if (typeof message !== "string" || !message.trim() || message.trim().length > 10_000) {
    return apiJson({ error: "Message must contain 1 to 10,000 characters." }, 400);
  }
  try {
    if (typeof ticketId === "string") {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ticketId)) {
        return apiJson({ error: "Ticket ID is invalid." }, 400);
      }
      const updated = await addTenantSupportReply({
        ticketId,
        tenantId: context.user.tenantId,
        userId: context.user.id,
        message: message.trim(),
      });
      if (updated === "closed") return apiJson({ error: "This ticket is closed. Create a new ticket for further help." }, 409);
      if (!updated) return apiJson({ error: "Ticket not found." }, 404);
      let emailSent: boolean | null = null;
      const supportEmail = process.env.CARGO360_SUPPORT_EMAIL;
      if (supportEmail && process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL) {
        try {
          await sendCargoEmail({
            to: supportEmail,
            subject: `Customer replied to Cargo360 ticket ${ticketId.slice(0, 8)}`,
            heading: "A customer replied to a support ticket",
            body: `${context.user.tenantName} · ${context.user.fullName}\n\n${message.trim()}`,
            actionLabel: "Open support ticket",
            actionUrl: new URL(`/support-desk?ticketId=${encodeURIComponent(ticketId)}`, getEmailBaseUrl(request)).toString(),
          });
          emailSent = true;
        } catch (error) {
          emailSent = false;
          console.error("Cargo360 support reply notification email could not be delivered:", error instanceof Error ? error.message : "Unknown email error");
        }
      }
      return apiJson({ success: true, emailSent });
    }

    const subject = body.value.subject;
    const category = body.value.category;
    if (
      typeof subject !== "string"
      || subject.trim().length < 4
      || subject.trim().length > 180
      || typeof category !== "string"
      || !supportCategories.includes(category as (typeof supportCategories)[number])
    ) {
      return apiJson({ error: "Enter a subject and choose a support category." }, 400);
    }
    const ticket = await createSupportTicket({
      tenantId: context.user.tenantId,
      userId: context.user.id,
      subject: subject.trim(),
      category: category as (typeof supportCategories)[number],
      message: message.trim(),
    });
    if (!ticket) return apiJson({ error: "This organization is not active." }, 403);

    const supportEmail = process.env.CARGO360_SUPPORT_EMAIL;
    if (supportEmail && process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL) {
      try {
        await sendCargoEmail({
          to: supportEmail,
          subject: `New support ticket: ${ticket.subject}`,
          heading: "New Cargo360 support ticket",
          body: `${context.user.tenantName} · ${context.user.fullName} · ${ticket.category}\n\n${ticket.message}`,
          actionLabel: "Open support desk",
          actionUrl: new URL(`/support-desk?ticketId=${encodeURIComponent(ticket.id)}`, getEmailBaseUrl(request)).toString(),
        });
      } catch (error) {
        console.error("Cargo360 support ticket notification email could not be delivered:", error instanceof Error ? error.message : "Unknown email error");
      }
    }
    return apiJson({ success: true, id: ticket.id, message: "Your support request has been submitted." }, 201);
  } catch (error) {
    console.error("Cargo360 workspace support request failed:", error instanceof Error ? error.message : "Unknown error");
    return apiJson({ error: "Support request could not be completed." }, 500);
  }
}
