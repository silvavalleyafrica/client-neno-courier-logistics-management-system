import Link from "next/link";
import { CheckCircle2 } from "lucide-react";

export default function SignupReceivedPage() {
  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="signup-received-title">
        <div className="auth-brand"><span className="auth-brand-mark">L</span><span>Logistic360<small>BY SILVA VALLEY TECHNOLOGIES</small></span></div>
        <div className="auth-heading">
          <span className="auth-kicker"><CheckCircle2 size={15} /> REQUEST RECEIVED</span>
          <h1 id="signup-received-title">Workspace under review</h1>
          <p>Your organization and owner account have been registered. A platform administrator must configure and approve a dedicated tenant database before you can sign in.</p>
        </div>
        <p className="auth-setup-link"><Link href="/register">Return to registration</Link></p>
      </section>
      <p className="auth-page-footer">Logistic360 · Silva Valley Technologies</p>
    </main>
  );
}
