import { getCurrentUser } from "@/app/lib/auth";
import { setPlatformUserStatus } from "@/app/lib/platform";
import { apiJson, readJsonBody } from "@/app/lib/tenant-api";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ userId: string }> },
) {
  const origin = request.headers.get("origin");
  if (!origin) return apiJson({ error: "A same-origin request is required." }, 403);

  let providedOrigin: URL;
  try {
    providedOrigin = new URL(origin);
  } catch {
    return apiJson({ error: "Cross-origin requests are not allowed." }, 403);
  }
  const requestOrigin = new URL(request.url);
  const host = request.headers.get("host");
  const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (host) requestOrigin.host = host;
  if (protocol === "http" || protocol === "https") requestOrigin.protocol = `${protocol}:`;
  if (providedOrigin.origin !== requestOrigin.origin) {
    return apiJson({ error: "Cross-origin requests are not allowed." }, 403);
  }

  const actor = await getCurrentUser();
  if (!actor) return apiJson({ error: "Authentication required." }, 401);
  if (actor.systemRole !== "super_admin") {
    return apiJson({ error: "Platform administrator access is required." }, 403);
  }

  const { userId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
    return apiJson({ error: "A valid platform user is required." }, 400);
  }
  const body = await readJsonBody(request, 10_000);
  if ("error" in body) return body.error;
  const status = body.value.status;
  if (status !== "active" && status !== "suspended") {
    return apiJson({ error: "A valid user status is required." }, 400);
  }

  try {
    const result = await setPlatformUserStatus(userId, status, actor.id);
    if (!result.updated && result.reason === "not_found") {
      return apiJson({ error: "Platform user not found." }, 404);
    }
    if (!result.updated && result.reason === "cannot_suspend_self") {
      return apiJson({ error: "You cannot suspend your own platform account." }, 409);
    }
    if (!result.updated && result.reason === "last_super_admin") {
      return apiJson({ error: "The last active super administrator cannot be suspended." }, 409);
    }
    return apiJson({ success: true });
  } catch (error) {
    console.error("Could not update platform user:", error);
    return apiJson({ error: "Platform user status could not be updated." }, 500);
  }
}
