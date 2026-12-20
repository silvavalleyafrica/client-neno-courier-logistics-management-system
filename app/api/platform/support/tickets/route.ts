import { getCurrentUser } from "@/app/lib/auth";
import {
  listPlatformSupportTickets,
  supportStatuses,
} from "@/app/lib/support-tickets";
import { apiJson } from "@/app/lib/tenant-api";

export const dynamic = "force-dynamic";

async function requireSupportAgent() {
  const user = await getCurrentUser();
  if (!user) return { error: apiJson({ error: "Authentication required." }, 401) } as const;
  if (!["super_admin", "platform_support"].includes(user.systemRole)) {
    return { error: apiJson({ error: "Cargo360 support access is required." }, 403) } as const;
  }
  return { user } as const;
}

export async function GET(request: Request) {
  const access = await requireSupportAgent();
  if ("error" in access) return access.error;
  const status = new URL(request.url).searchParams.get("status");
  if (status && status !== "all" && !supportStatuses.includes(status as (typeof supportStatuses)[number])) {
    return apiJson({ error: "Choose a valid ticket status." }, 400);
  }
  try {
    return apiJson(await listPlatformSupportTickets(
      status && status !== "all" ? status as (typeof supportStatuses)[number] : undefined,
    ));
  } catch (error) {
    console.error("Cargo360 support queue could not be loaded:", error);
    return apiJson({ error: "Support queue could not be loaded." }, 500);
  }
}
