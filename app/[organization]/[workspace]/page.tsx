import { notFound, redirect } from "next/navigation";
import NenoApp from "../../components/neno-app";
import { PlatformAdminAccessBanner } from "../../components/platform-admin-access-banner";
import { moduleByKey, modules } from "../../data/module-catalog";
import { getCurrentUser } from "../../lib/auth";
import { getTenantDatabase } from "../../lib/database";
import { getTenantWorkspaceInfo } from "../../lib/platform";

const workspaceSlugs = new Set([
  ...modules.map((module) => module.key),
  "notifications",
  "settings",
]);

export const dynamic = "force-dynamic";

export default async function OrganizationWorkspacePage({
  params,
}: {
  params: Promise<{ organization: string; workspace: string }>;
}) {
  const { organization, workspace } = await params;
  const tenant = await getTenantWorkspaceInfo(organization);
  if (!tenant) notFound();
  if (organization !== tenant.slug) redirect(`/${tenant.slug}/${workspace}`);
  if (!workspaceSlugs.has(workspace)) notFound();

  const user = await getCurrentUser();
  if (!user) redirect(`/${tenant.slug}/login`);
  if (user.tenantSlug !== tenant.slug) {
    redirect(user.systemRole === "super_admin" ? "/platform-admin" : `/${tenant.slug}/login`);
  }
  if (tenant.status !== "active" || user.tenantStatus !== "active" || user.membershipStatus !== "active") {
    if (user.systemRole === "super_admin") redirect("/platform-admin");
    redirect(`/${tenant.slug}/login`);
  }

  getTenantDatabase(tenant.slug);
  const moduleEntry = moduleByKey.get(workspace);
  const initialPage = moduleEntry?.title
    ?? (workspace === "settings" ? "Settings" : "Notifications");

  return (
    <>
      {user.systemRole === "super_admin" && user.platformAccess && (
        <PlatformAdminAccessBanner tenantName={tenant.name} />
      )}
      <NenoApp
        key={`${tenant.slug}:${workspace}`}
        user={user}
        initialPage={initialPage}
        initialModuleKey={moduleEntry?.key}
        initialGroupKey={moduleEntry?.groupKey}
      />
    </>
  );
}
