import { notFound, redirect } from "next/navigation";
import PublicTracking from "../../components/public-tracking";
import { getTenantWorkspaceInfo } from "../../lib/platform";

export const dynamic = "force-dynamic";

export default async function OrganizationTrackPage({
  params,
}: {
  params: Promise<{ organization: string }>;
}) {
  const { organization } = await params;
  const tenant = await getTenantWorkspaceInfo(organization);
  if (!tenant || tenant.status !== "active") notFound();
  if (organization !== tenant.publicId) redirect(`/${tenant.publicId}/track`);

  return <PublicTracking tenantPublicId={tenant.publicId} tenantName={tenant.name} />;
}
