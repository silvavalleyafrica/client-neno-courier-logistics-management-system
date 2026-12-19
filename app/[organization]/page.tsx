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
    if (user?.tenantSlug === tenant.slug && tenant.status === "active") {
      redirect(`/${tenant.slug}/business-intelligence`);
    }
    if (user?.systemRole === "super_admin") redirect("/platform-admin");
    redirect(`/${tenant.slug}/login`);
  }

  if (!workspaceSlugs.has(organization)) notFound();
  if (!user) redirect("/neno-courier/login");
  if (user.systemRole === "super_admin" && (user.tenantStatus !== "active" || user.membershipStatus !== "active")) {
    redirect("/platform-admin");
  }
  redirect(`/${user.tenantSlug}/${organization}`);
}
