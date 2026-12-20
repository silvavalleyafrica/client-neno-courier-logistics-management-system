import { redirect } from "next/navigation";
import Link from "next/link";
import { Building2, CircleHelp, LogOut, ShieldCheck } from "lucide-react";
import { logoutAction, selectWorkspaceAction } from "../actions/auth";
import { getCurrentUser } from "../lib/auth";
import { listUserWorkspaceAccess } from "../lib/platform";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your Cargo360 access" };

export default async function AccessPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.platformAccess) redirect("/platform-admin");
  const [workspaces, query] = await Promise.all([
    listUserWorkspaceAccess(user.id),
    searchParams,
  ]);
  const accessError = query.error === "workspace-unavailable"
    ? "That organization is no longer available to your account."
    : query.error === "invalid-workspace"
      ? "Choose an organization from your access list."
      : "";

  return (
    <main className="access-page">
      <header className="access-header">
        <Link className="access-brand" href="/access">
          <span className="access-brand-mark">C</span>
          <span><strong>Cargo360</strong><small>BY SILVA VALLEY TECHNOLOGIES</small></span>
        </Link>
        <div className="access-header-actions">
          <span className="access-user"><strong>{user.fullName}</strong><small>{user.email}</small></span>
          <form action={logoutAction}><button className="access-signout" type="submit"><LogOut size={15} /> Sign out</button></form>
        </div>
      </header>
      <section className="access-content">
        <span className="access-eyebrow"><ShieldCheck size={15} /> YOUR CARGO360 ACCOUNT</span>
        <h1>Choose where to continue</h1>
        <p className="access-intro">Your email gives you one secure account. Select an organization or platform service assigned to you.</p>
        {accessError && <p className="access-error" role="alert">{accessError}</p>}

        {(user.systemRole === "super_admin" || user.systemRole === "platform_support") && (
          <section className="access-section" aria-label="Platform services">
            <h2>Platform services</h2>
            <div className="access-grid">
              {user.systemRole === "super_admin" && <Link className="access-card access-platform-card" href="/platform-admin">
                <span className="access-card-icon"><ShieldCheck size={19} /></span>
                <span className="access-card-copy"><strong>Platform administration</strong><small>Manage organizations, users, onboarding, billing, and audit history.</small></span>
                <span className="access-card-arrow">Open</span>
              </Link>}
              {user.systemRole === "platform_support" && <Link className="access-card access-platform-card" href="/support-desk">
                <span className="access-card-icon"><CircleHelp size={19} /></span>
                <span className="access-card-copy"><strong>Customer support</strong><small>Review and respond to organization support requests.</small></span>
                <span className="access-card-arrow">Open</span>
              </Link>}
            </div>
          </section>
        )}

        <section className="access-section" aria-label="Organization workspaces">
          <div className="access-section-heading"><div><h2>Organization workspaces</h2><p>Only organizations connected to your account are listed.</p></div><span>{workspaces.length}</span></div>
          <div className="access-grid">
            {workspaces.map((workspace) => {
              const active = workspace.tenantStatus === "active" && workspace.membershipStatus === "active";
              const pending = workspace.tenantStatus === "provisioning";
              const statusLabel = active ? "Active access" : pending ? "Registration pending" : "Access suspended";
              return (
                <article className={`access-card ${active ? "" : "access-card-disabled"}`} key={workspace.publicId}>
                  <span className="access-card-icon"><Building2 size={19} /></span>
                  <span className="access-card-copy"><strong>{workspace.name}</strong><small>{workspace.role.replaceAll("_", " ")} · {statusLabel}</small></span>
                  {active
                    ? <form action={selectWorkspaceAction}><input type="hidden" name="tenantPublicId" value={workspace.publicId} /><button className="access-card-action" type="submit">Continue</button></form>
                    : <span className={`access-card-status ${pending ? "pending" : "suspended"}`}>{statusLabel}</span>}
                </article>
              );
            })}
            {workspaces.length === 0 && <div className="access-empty"><Building2 size={21} /><strong>No organization access yet</strong><span>When an organization invites or approves you, it will appear here.</span></div>}
          </div>
        </section>
        <p className="access-footer">Signed in as {user.email} · Access is based on your organization memberships and platform role.</p>
      </section>
    </main>
  );
}
