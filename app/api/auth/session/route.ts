import { getCurrentUser, isBootstrapAvailable } from "@/app/lib/auth";
import { apiJson } from "@/app/lib/tenant-api";
import { listUserWorkspaceAccess } from "@/app/lib/platform";

export async function GET() {
  const user = await getCurrentUser();
  const [bootstrapAvailable, workspaces] = await Promise.all([
    user ? Promise.resolve(false) : isBootstrapAvailable(),
    user ? listUserWorkspaceAccess(user.id) : Promise.resolve([]),
  ]);
  return apiJson({ user, bootstrapAvailable, workspaces });
}
