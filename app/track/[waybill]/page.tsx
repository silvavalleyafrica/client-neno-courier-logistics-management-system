import { redirect } from "next/navigation";
import { getTenantWorkspaceInfo } from "../../lib/platform";

export default async function TrackWaybillPage({
  params,
}: {
  params: Promise<{ waybill: string }>;
}) {
  const { waybill } = await params;
  const tenant = await getTenantWorkspaceInfo("neno-courier");
  if (!tenant) throw new Error("The Neno Courier workspace is not configured.");
  redirect(`/${tenant.publicId}/track/${encodeURIComponent(waybill)}`);
}
