"use client";

import { useActionState } from "react";
import { Building2, KeyRound, LoaderCircle, ShieldCheck } from "lucide-react";
import Link from "next/link";
import {
  bootstrapAdminAction,
  loginAction,
  registerOrganizationAction,
  tenantLoginAction,
  type AuthFormState,
} from "../actions/auth";

const initialState: AuthFormState = {};

export function SetupAdminForm() {
  const [state, formAction, pending] = useActionState(bootstrapAdminAction, initialState);

  return (
    <form action={formAction} className="auth-form">
      <label>
        Full name
        <input name="fullName" type="text" autoComplete="name" minLength={2} maxLength={120} required />
      </label>
      <label>
        Work email
        <input name="email" type="email" autoComplete="email" maxLength={254} required />
      </label>
      <label>
        Password
        <input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
        <small>Use at least 12 characters.</small>
      </label>
      <label>
        Confirm password
        <input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
      </label>
      {state.error && <p className="auth-form-error" role="alert">{state.error}</p>}
      <button className="auth-submit" type="submit" disabled={pending}>
        {pending ? <LoaderCircle size={17} className="auth-spinner" /> : <ShieldCheck size={17} />}
        {pending ? "Creating secure account..." : "Create super admin account"}
      </button>
    </form>
  );
}

export function LoginForm({ tenantIdentifier }: { tenantIdentifier?: string }) {
  const [state, formAction, pending] = useActionState(
    tenantIdentifier ? tenantLoginAction : loginAction,
    initialState,
  );

  return (
    <form action={formAction} className="auth-form">
      {tenantIdentifier && <input type="hidden" name="tenantIdentifier" value={tenantIdentifier} />}
      <label>
        Work email
        <input name="email" type="email" autoComplete="username" maxLength={254} required />
      </label>
      <label>
        Password
        <input name="password" type="password" autoComplete="current-password" maxLength={128} required />
      </label>
      {state.error && <p className="auth-form-error" role="alert">{state.error}</p>}
      <button className="auth-submit" type="submit" disabled={pending}>
        {pending ? <LoaderCircle size={17} className="auth-spinner" /> : <KeyRound size={17} />}
        {pending ? "Signing in..." : "Sign in"}
      </button>
      <p className="auth-setup-link"><Link href={tenantIdentifier ? `/forgot-password?tenant=${encodeURIComponent(tenantIdentifier)}` : "/forgot-password"}>Forgot password?</Link></p>
    </form>
  );
}

export function OrganizationSignupForm() {
  const [state, formAction, pending] = useActionState(registerOrganizationAction, initialState);

  return (
    <form action={formAction} className="auth-form">
      <label>
        Organization name
        <input name="organizationName" type="text" autoComplete="organization" minLength={2} maxLength={120} required />
      </label>
      <label>
        Owner full name
        <input name="ownerName" type="text" autoComplete="name" minLength={2} maxLength={120} required />
      </label>
      <label>
        Work email
        <input name="email" type="email" autoComplete="email" maxLength={254} required />
      </label>
      <label>
        Password
        <input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} />
        <small>Set a password for a new Cargo360 account. Existing accounts keep their current password.</small>
      </label>
      <label>
        Confirm password
        <input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} />
      </label>
      {state.error && <p className="auth-form-error" role="alert">{state.error}</p>}
      <button className="auth-submit" type="submit" disabled={pending}>
        {pending ? <LoaderCircle size={17} className="auth-spinner" /> : <Building2 size={17} />}
        {pending ? "Submitting request..." : "Request organization workspace"}
      </button>
    </form>
  );
}
