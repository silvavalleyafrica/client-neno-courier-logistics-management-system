import Link from "next/link";
import { redirect } from "next/navigation";
import { LifeBuoy, LogOut, ShieldCheck } from "lucide-react";
import { logoutAction } from "../actions/auth";
import { PlatformSupportDesk } from "../components/platform-support-desk";
import { getCurrentUser } from "../lib/auth";
import { listSupportAgents } from "../lib/support-tickets";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cargo360 support desk" };

export default async function SupportDeskPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!["super_admin", "platform_support"].includes(user.systemRole)) {
    redirect("/access");
  }
  const agents = await listSupportAgents();
  return (
    <div className="platform-admin-page">
      <header className="platform-admin-header">
        <Link className="platform-brand" href="/support-desk">
          <span className="platform-brand-mark">C</span>
          <span><strong>Cargo360</strong><small>SUPPORT OPERATIONS</small></span>
        </Link>
        <div className="platform-admin-header-actions">
          <span className="platform-header-label"><LifeBuoy size={15} /> Support desk</span>
          <div className="platform-admin-identity"><span className="platform-avatar">{user.fullName.slice(0, 1).toUpperCase()}</span><span><strong>{user.fullName}</strong><small>{user.email}</small></span></div>
          {user.systemRole === "super_admin" && <Link className="platform-button platform-button-secondary" href="/platform-admin">Platform admin</Link>}
          <form action={logoutAction}><button className="platform-icon-button" type="submit" aria-label="Sign out"><LogOut size={17} /></button></form>
        </div>
      </header>
      <main className="platform-admin-main support-agent-main">
        <PlatformSupportDesk agents={agents} />
        <footer className="platform-footer"><span>© {new Date().getFullYear()} Cargo360 · Silva Valley Technologies</span><span><ShieldCheck size={13} /> Support operations</span></footer>
      </main>
    </div>
  );
}
