import { notFound, redirect } from "next/navigation";
import { modules } from "../data/module-catalog";
import { getCurrentUser } from "../lib/auth";
import { getTenantWorkspaceInfo } from "../lib/platform";

const workspaceSlugs = new Set([
  ...modules.map((module) => module.key),
  "notifications",
  "settings",
]);

export const dynamic = "force-dynamic";

export default async function WorkspacePage({
  params,
}: {
  params: Promise<{ organization: string }>;
}) {
  const { organization } = await params;
  const user = await getCurrentUser();
  const tenant = await getTenantWorkspaceInfo(organization);
  if (tenant) {
    if (organization !== tenant.publicId) redirect(`/${tenant.publicId}`);
    if (user?.tenantPublicId === tenant.publicId && tenant.status === "active") {
      redirect(`/${tenant.publicId}/${user.tenantRole === "driver" ? "driver-portal" : "business-intelligence"}`);
    }
    if (user) redirect("/access");
    redirect(`/${tenant.publicId}/login`);
  }

  if (!workspaceSlugs.has(organization)) notFound();
  if (!user) redirect("/login");
  redirect("/access");
}
