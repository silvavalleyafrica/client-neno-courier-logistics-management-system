import Link from "next/link";
import { redirect } from "next/navigation";
import { KeyRound } from "lucide-react";
import { LoginForm } from "../components/auth-forms";
import { getCurrentUser, isBootstrapAvailable } from "../lib/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect("/access");
  const bootstrapAvailable = await isBootstrapAvailable();

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand"><span className="auth-brand-mark">C</span><span>Cargo360<small>BY SILVA VALLEY TECHNOLOGIES</small></span></div>
        <div className="auth-heading">
          <span className="auth-kicker"><KeyRound size={15} /> CARGO360 ACCOUNT ACCESS</span>
          <h1 id="auth-title">Sign in to Cargo360</h1>
          <p>Sign in with your Cargo360 account to see the organizations and platform services available to you.</p>
        </div>
        <LoginForm />
        {bootstrapAvailable && <p className="auth-setup-link">First time here? <Link href="/setup">Set up the system administrator</Link></p>}
        {!bootstrapAvailable && <p className="auth-setup-link">Courier organization? <Link href="/register">Request a workspace</Link></p>}
        <p className="auth-security-note">Protected by a secure, server-managed session.</p>
        <p className="auth-security-note">You can also sign in from an organization-specific URL when you know which workspace you need.</p>
      </section>
      <p className="auth-page-footer">Cargo360 · Silva Valley Technologies</p>
    </main>
  );
}
