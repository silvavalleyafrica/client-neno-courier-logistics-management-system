import Link from "next/link";
import { redirect } from "next/navigation";
import { KeyRound } from "lucide-react";
import { LoginForm } from "../components/auth-forms";
import { getCurrentUser, isBootstrapAvailable } from "../lib/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect(user.systemRole === "super_admin" ? "/platform-admin" : `/${user.tenantSlug}/business-intelligence`);
  const bootstrapAvailable = await isBootstrapAvailable();

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand"><span className="auth-brand-mark">L</span><span>Logistic360<small>BY SILVA VALLEY TECHNOLOGIES</small></span></div>
        <div className="auth-heading">
          <span className="auth-kicker"><KeyRound size={15} /> PLATFORM ADMINISTRATOR ACCESS</span>
          <h1 id="auth-title">Sign in to Logistic360</h1>
          <p>This sign-in opens the Logistic360 platform control center, not an individual courier organization workspace.</p>
        </div>
        <LoginForm />
        {bootstrapAvailable && <p className="auth-setup-link">First time here? <Link href="/setup">Set up the system administrator</Link></p>}
        {!bootstrapAvailable && <p className="auth-setup-link">Courier organization? <Link href="/register">Request a workspace</Link></p>}
        <p className="auth-security-note">Protected by a secure, server-managed session.</p>
        <p className="auth-security-note">Organization staff should sign in using their organization-specific Logistic360 workspace URL.</p>
      </section>
      <p className="auth-page-footer">Logistic360 · Silva Valley Technologies</p>
    </main>
  );
}
