import { PlatformUserTable } from "../../components/platform-admin-views";
import { getCurrentUser } from "../../lib/auth";
import { listPlatformUsers } from "../../lib/platform";
import { Users } from "lucide-react";
import { PlatformInviteForm } from "../../components/platform-invite-form";

export default async function PlatformUsersPage() {
  const [users, currentUser] = await Promise.all([listPlatformUsers(), getCurrentUser()]);
  if (!currentUser) throw new Error("Platform administrator session is unavailable.");
  return (
    <div className="platform-admin-content">
      <nav className="platform-breadcrumb" aria-label="Breadcrumb"><span>Platform</span><span>/</span><strong>Platform users</strong></nav>
      <section className="platform-welcome">
        <div><span className="platform-eyebrow"><Users size={15} /> ACCESS GOVERNANCE</span><h1>Platform users</h1><p>Review platform administrators, support operators, and organization accounts with access to Cargo360.</p></div>
      </section>
      <PlatformInviteForm />
      <PlatformUserTable users={users} currentUserId={currentUser.id} />
    </div>
  );
}
