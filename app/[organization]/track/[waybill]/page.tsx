import { notFound, redirect } from "next/navigation";
import PublicTracking from "../../../components/public-tracking";
import { getTenantWorkspaceInfo } from "../../../lib/platform";

export const dynamic = "force-dynamic";

export default async function OrganizationTrackWaybillPage({
  params,
}: {
  params: Promise<{ organization: string; waybill: string }>;
}) {
  const { organization, waybill } = await params;
  const tenant = await getTenantWorkspaceInfo(organization);
  if (!tenant || tenant.status !== "active") notFound();
  if (organization !== tenant.publicId) redirect(`/${tenant.publicId}/track/${encodeURIComponent(waybill)}`);

  return <PublicTracking key={waybill} tenantPublicId={tenant.publicId} tenantName={tenant.name} initialWaybill={waybill} />;
}
