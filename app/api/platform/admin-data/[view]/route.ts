import { getCurrentUser } from "@/app/lib/auth";
import {
  getPlatformBillingOverview,
  getPlatformOverview,
  listPlatformAuditEvents,
  listPlatformSettings,
  listPlatformUsers,
} from "@/app/lib/platform";
import { listSupportAgents } from "@/app/lib/support-tickets";
import { apiJson } from "@/app/lib/tenant-api";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ view: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return apiJson({ error: "Authentication required." }, 401);
  const { view } = await params;
  if (view === "support-agents" && ["super_admin", "platform_support"].includes(user.systemRole)) {
    return apiJson(await listSupportAgents());
  }
  if (user.systemRole !== "super_admin") {
    return apiJson({ error: "Platform administrator access is required." }, 403);
  }

  switch (view) {
    case "overview":
      return apiJson(await getPlatformOverview());
    case "billing":
      return apiJson(await getPlatformBillingOverview());
    case "users":
      return apiJson({ users: await listPlatformUsers(), currentUserId: user.id });
    case "settings":
      return apiJson(await listPlatformSettings());
    case "audit-log":
      return apiJson(await listPlatformAuditEvents(100));
    default:
      return apiJson({ error: "Platform workspace data was not found." }, 404);
  }
}
