import {
  apiJson,
  handleApiError,
  requireTenantApiContext,
} from "@/app/lib/tenant-api";
import { loadTenantWorkspace } from "@/app/lib/tenant-workspace";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const context = await requireTenantApiContext(request, "workspace:read");
  if (context instanceof Response) return context;

  try {
    const workspace = await loadTenantWorkspace(
      context.database,
      context.user,
      context.stationAssignment,
      context.stationAssignmentError,
    );
    return apiJson(workspace);
  } catch (error) {
    return handleApiError(error);
  }
}
