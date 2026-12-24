"use client";

import { useState } from "react";
import { useRouter } from "../lib/navigation";
import { ArrowRight, LoaderCircle, MailCheck, ShieldCheck } from "lucide-react";

type FormNotice = { error?: string; message?: string };

async function postJson(url: string, method: "POST" | "PATCH", body: unknown) {
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const result = await response.json() as {
    error?: string;
    message?: string;
    redirectTo?: string;
    authenticated?: boolean;
  };
  if (!response.ok) throw new Error(result.error ?? "The request could not be completed.");
  return result;
}

export function PasswordResetRequestForm({ tenantPublicId }: { tenantPublicId?: string }) {
  const [notice, setNotice] = useState<FormNotice>({});
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setNotice({});
    const form = new FormData(event.currentTarget);
    try {
      const result = await postJson("/api/auth/password-reset", "POST", {
        email: form.get("email"),
        ...(tenantPublicId ? { tenantPublicId } : {}),
      });
      setNotice({ message: result.message ?? "If your account is eligible, reset instructions are on the way." });
    } catch (error) {
      setNotice({ error: error instanceof Error ? error.message : "Password reset could not be requested." });
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      <label>
        Work email
        <input name="email" type="email" autoComplete="email" maxLength={254} required />
      </label>
      {notice.message && <p className="auth-form-success" role="status"><MailCheck size={16} />{notice.message}</p>}
      {notice.error && <p className="auth-form-error" role="alert">{notice.error}</p>}
      <button className="auth-submit" type="submit" disabled={pending}>
        {pending ? <LoaderCircle size={17} className="auth-spinner" /> : <MailCheck size={17} />}
        {pending ? "Sending instructions..." : "Send reset instructions"}
      </button>
    </form>
  );
}

export function PasswordResetForm({ token }: { token: string }) {
  const router = useRouter();
  const [notice, setNotice] = useState<FormNotice>({});
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setNotice({});
    const form = new FormData(event.currentTarget);
    try {
      const result = await postJson("/api/auth/password-reset", "PATCH", {
        token,
        password: form.get("password"),
        confirmPassword: form.get("confirmPassword"),
      });
      setNotice({ message: "Password updated. Redirecting you to sign in..." });
      window.setTimeout(() => router.push(result.redirectTo ?? "/login"), 700);
    } catch (error) {
      setNotice({ error: error instanceof Error ? error.message : "Password could not be updated." });
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      <label>
        New password
        <input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
        <small>Use at least 12 characters.</small>
      </label>
      <label>
        Confirm new password
        <input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
      </label>
      {notice.message && <p className="auth-form-success" role="status"><ShieldCheck size={16} />{notice.message}</p>}
      {notice.error && <p className="auth-form-error" role="alert">{notice.error}</p>}
      <button className="auth-submit" type="submit" disabled={pending}>
        {pending ? <LoaderCircle size={17} className="auth-spinner" /> : <ShieldCheck size={17} />}
        {pending ? "Updating password..." : "Update password"}
      </button>
    </form>
  );
}

export function InvitationAcceptanceForm({
  token,
  existingUser,
}: {
  token: string;
  existingUser: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const result = await postJson(`/api/auth/invitations/${encodeURIComponent(token)}`, "POST", {
        ...(existingUser ? {} : {
          password: form.get("password"),
          confirmPassword: form.get("confirmPassword"),
        }),
      });
      if (result.authenticated) {
        window.location.assign(result.redirectTo ?? "/access");
      } else {
        router.push(result.redirectTo ?? "/login");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Invitation could not be accepted.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      {existingUser ? (
        <p className="auth-security-note">This email already has a Cargo360 account. Accepting the invitation will add the new access to that account; your current password will stay unchanged.</p>
      ) : (
        <>
          <label>
            Create password
            <input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
            <small>Use at least 12 characters.</small>
          </label>
          <label>
            Confirm password
            <input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
          </label>
        </>
      )}
      {error && <p className="auth-form-error" role="alert">{error}</p>}
      <button className="auth-submit" type="submit" disabled={pending}>
        {pending ? <LoaderCircle size={17} className="auth-spinner" /> : <ArrowRight size={17} />}
        {pending ? "Accepting invitation..." : "Accept invitation"}
      </button>
    </form>
  );
}
