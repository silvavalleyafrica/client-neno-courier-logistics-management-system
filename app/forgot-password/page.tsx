import Link from "next/link";
import { PasswordResetRequestForm } from "../components/auth-security-forms";

export const metadata = { title: "Password recovery | Cargo360" };

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ tenant?: string }>;
}) {
  const { tenant } = await searchParams;
  const tenantPublicId = tenant && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenant)
    ? tenant
    : undefined;
  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand"><span className="auth-brand-mark">C</span><span>Cargo360<small>BY SILVA VALLEY TECHNOLOGIES</small></span></div>
        <div className="auth-heading">
          <span className="auth-kicker"><MailIcon /> ACCOUNT SECURITY</span>
          <h1 id="auth-title">Reset your password</h1>
          <p>Enter your account email and we&apos;ll send a one-time reset link if the account is eligible.</p>
        </div>
        <PasswordResetRequestForm tenantPublicId={tenantPublicId} />
        <p className="auth-setup-link"><Link href={tenantPublicId ? `/${tenantPublicId}/login` : "/login"}>Return to sign in</Link></p>
      </section>
      <p className="auth-page-footer">Cargo360 · Silva Valley Technologies</p>
    </main>
  );
}

function MailIcon() {
  return <span aria-hidden="true">@</span>;
}
