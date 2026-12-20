import Link from "next/link";
import { notFound } from "next/navigation";
import { InvitationAcceptanceForm } from "../../components/auth-security-forms";
import { getInvitation } from "../../lib/invitations";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cargo360 invitation" };

export default async function InvitationPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) notFound();
  const invitation = await getInvitation(token);
  if (!invitation) notFound();

  const accessLabel = invitation.invitation_type === "platform_support"
    ? "Cargo360 support team"
    : `${invitation.tenant_name ?? "organization"} workspace · ${invitation.tenant_role?.replaceAll("_", " ")}`;

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand"><span className="auth-brand-mark">C</span><span>Cargo360<small>BY SILVA VALLEY TECHNOLOGIES</small></span></div>
        <div className="auth-heading">
          <span className="auth-kicker"><span aria-hidden="true">↗</span> SECURE INVITATION</span>
          <h1 id="auth-title">You&apos;re invited, {invitation.full_name}</h1>
          <p><strong>{invitation.email}</strong> has been invited to join {accessLabel}. The invitation expires in seven days.</p>
        </div>
        <InvitationAcceptanceForm token={token} existingUser={invitation.existing_user} />
        <p className="auth-setup-link"><Link href="/login">Already have access? Sign in</Link></p>
      </section>
      <p className="auth-page-footer">Cargo360 · Silva Valley Technologies</p>
    </main>
  );
}
