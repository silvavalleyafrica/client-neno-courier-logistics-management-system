import Link from "next/link";
import { PasswordResetForm } from "../components/auth-security-forms";

export const metadata = { title: "Choose a new password | Cargo360" };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token = "" } = await searchParams;
  const validToken = /^[A-Za-z0-9_-]{43}$/.test(token);
  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand"><span className="auth-brand-mark">C</span><span>Cargo360<small>BY SILVA VALLEY TECHNOLOGIES</small></span></div>
        <div className="auth-heading">
          <span className="auth-kicker"><span aria-hidden="true">●</span> ACCOUNT SECURITY</span>
          <h1 id="auth-title">Choose a new password</h1>
          <p>Use a unique password with at least 12 characters.</p>
        </div>
        {validToken
          ? <PasswordResetForm token={token} />
          : <p className="auth-form-error" role="alert">This reset link is missing or invalid. Request a new link to continue.</p>}
        <p className="auth-setup-link"><Link href="/forgot-password">Request another reset link</Link></p>
      </section>
      <p className="auth-page-footer">Cargo360 · Silva Valley Technologies</p>
    </main>
  );
}
