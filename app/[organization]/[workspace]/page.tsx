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
  "support-tickets",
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
  if (organization !== tenant.publicId) redirect(`/${tenant.publicId}/${workspace}`);
  if (!workspaceSlugs.has(workspace)) notFound();

  const user = await getCurrentUser();
  if (!user) redirect(`/${tenant.publicId}/login`);
  if (user.tenantPublicId !== tenant.publicId) redirect("/access");
  if (tenant.status !== "active" || user.tenantStatus !== "active" || user.membershipStatus !== "active") {
    redirect("/access");
  }

  getTenantDatabase(tenant.slug);
  const moduleEntry = moduleByKey.get(workspace);
  const initialPage = moduleEntry?.title
    ?? (workspace === "settings" ? "Settings" : workspace === "support-tickets" ? "Support tickets" : "Notifications");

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
