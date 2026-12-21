import { getTenantWorkspaceInfo } from "@/app/lib/platform";
import { apiJson } from "@/app/lib/tenant-api";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ organization: string }> },
) {
  const { organization } = await params;
  const tenant = await getTenantWorkspaceInfo(organization);
  if (!tenant) return apiJson({ error: "Organization workspace not found." }, 404);
  return apiJson({
    publicId: tenant.publicId,
    name: tenant.name,
    status: tenant.status,
  });
}
