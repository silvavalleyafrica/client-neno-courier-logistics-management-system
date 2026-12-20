import { redirect } from "next/navigation";
import { PlatformAdminShell } from "../components/platform-admin-shell";
import { getCurrentUser } from "../lib/auth";

export const dynamic = "force-dynamic";

export default async function PlatformAdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.systemRole !== "super_admin") {
    redirect(user.systemRole === "platform_support" ? "/support-desk" : "/access");
  }

  return (
    <PlatformAdminShell userName={user.fullName} userEmail={user.email}>
      {children}
    </PlatformAdminShell>
  );
}
