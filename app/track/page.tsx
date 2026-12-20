import { redirect } from "next/navigation";
import { getTenantWorkspaceInfo } from "../lib/platform";

export default async function TrackPage() {
  const tenant = await getTenantWorkspaceInfo("neno-courier");
  if (!tenant) throw new Error("The Neno Courier workspace is not configured.");
  redirect(`/${tenant.publicId}/track`);
}
