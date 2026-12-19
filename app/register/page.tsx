import Link from "next/link";
import { redirect } from "next/navigation";
import { Building2 } from "lucide-react";
import { OrganizationSignupForm } from "../components/auth-forms";
import { getCurrentUser, isBootstrapAvailable } from "../lib/auth";

export const dynamic = "force-dynamic";

export default async function RegisterOrganizationPage() {
  const user = await getCurrentUser();
  if (user) redirect(user.systemRole === "super_admin" ? "/platform-admin" : `/${user.tenantSlug}/business-intelligence`);
  if (await isBootstrapAvailable()) redirect("/setup");

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand"><span className="auth-brand-mark">L</span><span>Logistic360<small>BY SILVA VALLEY TECHNOLOGIES</small></span></div>
        <div className="auth-heading">
          <span className="auth-kicker"><Building2 size={15} /> ORGANIZATION ONBOARDING</span>
          <h1 id="auth-title">Request a workspace</h1>
          <p>Register your courier organization. A platform administrator will configure and approve its dedicated database before access is enabled.</p>
        </div>
        <OrganizationSignupForm />
        <p className="auth-setup-link">Platform administrator? <Link href="/login">Sign in to Logistic360</Link></p>
        <p className="auth-security-note">Each organization receives its own dedicated database. Sign-in is enabled only after provisioning and approval.</p>
      </section>
      <p className="auth-page-footer">Logistic360 · Silva Valley Technologies</p>
    </main>
  );
}
