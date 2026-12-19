import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Building2, Clock3, KeyRound, ShieldX } from "lucide-react";
import { LoginForm } from "../../components/auth-forms";
import { getCurrentUser } from "../../lib/auth";
import { getTenantWorkspaceInfo } from "../../lib/platform";

export const dynamic = "force-dynamic";

export default async function OrganizationLoginPage({
  params,
}: {
  params: Promise<{ organization: string }>;
}) {
  const { organization } = await params;
  const tenant = await getTenantWorkspaceInfo(organization);
  if (!tenant) notFound();
  if (organization !== tenant.slug) redirect(`/${tenant.slug}/login`);

  const user = await getCurrentUser();
  if (user?.systemRole === "super_admin") redirect("/platform-admin");
  if (user?.tenantSlug === tenant.slug && user.tenantStatus === "active" && user.membershipStatus === "active") {
    redirect(`/${tenant.slug}/business-intelligence`);
  }

  const pending = tenant.status === "provisioning";
  const suspended = tenant.status === "suspended";

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand"><span className="auth-brand-mark">L</span><span>Logistic360<small>BY SILVA VALLEY TECHNOLOGIES</small></span></div>
        <div className="organization-login-context">
          <span className="organization-login-icon"><Building2 size={18} /></span>
          <span><small>ORGANIZATION WORKSPACE</small><strong>{tenant.name}</strong><code>/{tenant.slug}</code></span>
        </div>
        {pending || suspended ? (
          <>
            <div className="auth-heading organization-status-heading">
              <span className="auth-kicker">{pending ? <Clock3 size={15} /> : <ShieldX size={15} />}{pending ? "PROVISIONING IN PROGRESS" : "WORKSPACE SUSPENDED"}</span>
              <h1 id="auth-title">{pending ? "Workspace under review" : "Access is paused"}</h1>
              <p>{pending
                ? "Your organization has been registered. A Logistic360 administrator will enable sign-in after the dedicated workspace database is ready."
                : "This organization workspace is currently suspended. Please contact your Logistic360 platform administrator."}</p>
            </div>
            <p className="auth-setup-link"><Link href="/login">Logistic360 platform sign in</Link></p>
          </>
        ) : (
          <>
            <div className="auth-heading">
              <span className="auth-kicker"><KeyRound size={15} /> SECURE ORGANIZATION SIGN IN</span>
              <h1 id="auth-title">Sign in to {tenant.name}</h1>
              <p>Your sign-in is scoped to this organization&apos;s private courier workspace.</p>
            </div>
            <LoginForm tenantSlug={tenant.slug} />
            <p className="auth-security-note">Access is isolated to {tenant.name}. Use your organization&apos;s workspace URL when signing in.</p>
            <p className="auth-setup-link"><Link href="/login">Logistic360 platform administrator sign in</Link></p>
          </>
        )}
      </section>
      <p className="auth-page-footer">Logistic360 · Silva Valley Technologies</p>
    </main>
  );
}
