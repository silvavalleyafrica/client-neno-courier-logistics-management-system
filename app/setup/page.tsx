import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { SetupAdminForm } from "../components/auth-forms";
import { getCurrentUser, isBootstrapAvailable } from "../lib/auth";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  const user = await getCurrentUser();
  if (user) redirect(user.systemRole === "super_admin" ? "/platform-admin" : `/${user.tenantSlug}/business-intelligence`);
  if (!(await isBootstrapAvailable())) redirect("/login");

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand"><span className="auth-brand-mark">L</span><span>Logistic360<small>BY SILVA VALLEY TECHNOLOGIES</small></span></div>
        <div className="auth-heading">
          <span className="auth-kicker"><ShieldCheck size={15} /> FIRST-TIME SECURE SETUP</span>
          <h1 id="auth-title">Create your system admin</h1>
          <p>This one-time account will manage Logistic360 and its courier organization workspaces.</p>
        </div>
        <SetupAdminForm />
        <p className="auth-security-note">Your password is securely hashed. This setup closes automatically after the first account is created.</p>
      </section>
      <p className="auth-page-footer">Logistic360 · Silva Valley Technologies</p>
    </main>
  );
}
