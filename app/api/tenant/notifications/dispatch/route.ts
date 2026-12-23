import { isSameOriginRequest } from "@/app/lib/request-security";
import { processTenantEmailNotifications } from "@/app/lib/notification-delivery";
import { apiJson, requireTenantApiContext } from "@/app/lib/tenant-api";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return apiJson({ error: "A same-origin request is required." }, 403);
  }
  const context = await requireTenantApiContext(request, "workspace:read");
  if (context instanceof Response) return context;
  if (context.stationAssignment) {
    return apiJson({ error: "Station-scoped accounts cannot dispatch organization-wide email queues." }, 403);
  }
  if (!["tenant_owner", "admin", "manager", "operations"].includes(context.user.tenantRole)
    && context.user.systemRole !== "super_admin") {
    return apiJson({ error: "Workspace operations access is required to dispatch notification email." }, 403);
  }
  try {
    const result = await processTenantEmailNotifications(context.database, 25);
    if (result.reason === "email_not_configured") {
      return apiJson({ error: "Email delivery is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL." }, 503);
    }
    return apiJson(result);
  } catch (error) {
    console.error("Cargo360 queued email notifications could not be dispatched:", error);
    return apiJson({ error: "Queued email notifications could not be dispatched." }, 500);
  }
}
