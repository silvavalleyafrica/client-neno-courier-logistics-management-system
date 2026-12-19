import { redirect } from "next/navigation";
import { getCurrentUser } from "../lib/auth";
import { PlatformAdminDashboard } from "../components/platform-admin-dashboard";

export const dynamic = "force-dynamic";

export default async function PlatformAdminPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.systemRole !== "super_admin") {
    redirect(user.tenantStatus === "active" && user.membershipStatus === "active"
      ? `/${user.tenantSlug}/business-intelligence`
      : "/login");
  }

  return (
    <PlatformAdminDashboard
      userName={user.fullName}
      userEmail={user.email}
    />
  );
}
