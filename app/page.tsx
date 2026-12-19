import { redirect } from "next/navigation";
import { getCurrentUser, isBootstrapAvailable } from "./lib/auth";

export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await getCurrentUser();
  if (user) {
    redirect(user.systemRole === "super_admin" ? "/platform-admin" : `/${user.tenantSlug}/business-intelligence`);
  }
  redirect((await isBootstrapAvailable()) ? "/setup" : "/login");
}
