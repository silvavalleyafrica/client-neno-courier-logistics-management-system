"use server";

import { redirect } from "next/navigation";
import {
  authPasswordPolicy,
  bootstrapFirstAdmin,
  getCurrentUser,
  loginUser,
  logoutCurrentSession,
  selectUserWorkspace,
} from "../lib/auth";
import { registerOrganization } from "../lib/platform";

export type AuthFormState = {
  error?: string;
};

function formString(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function bootstrapAdminAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const fullName = formString(formData, "fullName");
  const email = formString(formData, "email").toLowerCase();
  const password = formData.get("password");
  const confirmPassword = formData.get("confirmPassword");

  if (fullName.length < 2 || fullName.length > 120) {
    return { error: "Enter your full name." };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return { error: "Enter a valid email address." };
  }
  if (
    typeof password !== "string"
    || password.length < authPasswordPolicy.minimumLength
    || password.length > authPasswordPolicy.maximumLength
  ) {
    return { error: `Use a password between ${authPasswordPolicy.minimumLength} and ${authPasswordPolicy.maximumLength} characters.` };
  }
  if (password !== confirmPassword) {
    return { error: "The passwords do not match." };
  }

  const created = await bootstrapFirstAdmin({ fullName, email, password });
  if (!created) {
    return { error: "Initial setup is already complete. Sign in with an existing account." };
  }
  redirect("/access");
}

function validLoginCredentials(email: string, password: FormDataEntryValue | null): password is string {
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || email.length > 254
    || typeof password !== "string"
    || password.length === 0
    || password.length > authPasswordPolicy.maximumLength
  ) {
    return false;
  }
  return true;
}

async function authenticate(email: string, password: string, tenantIdentifier: string | null): Promise<AuthFormState> {
  const authenticated = await loginUser(email, password, tenantIdentifier);
  if (!authenticated) {
    return { error: "Email or password is incorrect." };
  }
  redirect(tenantIdentifier
    ? `/${authenticated.tenantPublicId}/business-intelligence`
    : "/access");
}

export async function loginAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = formString(formData, "email").toLowerCase();
  const password = formData.get("password");
  if (!validLoginCredentials(email, password)) {
    return { error: "Email or password is incorrect." };
  }
  return authenticate(email, password, null);
}

export async function tenantLoginAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const tenantIdentifier = formString(formData, "tenantIdentifier");
  const email = formString(formData, "email").toLowerCase();
  const password = formData.get("password");
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenantIdentifier)
    || !validLoginCredentials(email, password)
  ) {
    return { error: "Email or password is incorrect." };
  }
  return authenticate(email, password, tenantIdentifier);
}

export async function logoutAction() {
  const user = await getCurrentUser();
  await logoutCurrentSession();
  redirect(user?.systemRole === "none" ? `/${user.tenantPublicId}/login` : "/login");
}

export async function selectWorkspaceAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const tenantPublicId = formString(formData, "tenantPublicId");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenantPublicId)) {
    redirect("/access?error=invalid-workspace");
  }
  const selected = await selectUserWorkspace(user.id, tenantPublicId);
  if (!selected) redirect("/access?error=workspace-unavailable");
  redirect(`/${tenantPublicId}/business-intelligence`);
}

export async function registerOrganizationAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const organizationName = formString(formData, "organizationName");
  const ownerName = formString(formData, "ownerName");
  const email = formString(formData, "email").toLowerCase();
  const passwordValue = formData.get("password");
  const password = typeof passwordValue === "string" && passwordValue.length ? passwordValue : undefined;
  const confirmPassword = formData.get("confirmPassword");

  if (organizationName.length < 2 || organizationName.length > 120) {
    return { error: "Enter an organization name between 2 and 120 characters." };
  }
  if (ownerName.length < 2 || ownerName.length > 120) {
    return { error: "Enter the account owner's full name." };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return { error: "Enter a valid email address." };
  }
  if (password && (password.length < authPasswordPolicy.minimumLength
    || password.length > authPasswordPolicy.maximumLength)) {
    return { error: `Use a password between ${authPasswordPolicy.minimumLength} and ${authPasswordPolicy.maximumLength} characters.` };
  }
  if (password && password !== confirmPassword) {
    return { error: "The passwords do not match." };
  }

  const result = await registerOrganization({ organizationName, ownerName, email, password });
  if (result === "system_not_ready") {
    return { error: "Organization registration is not available until the platform administrator completes setup." };
  }
  if (result === "account_or_organization_already_exists") {
    return { error: "An organization request for this email already exists. Contact Cargo360 support if you need assistance." };
  }
  if (result === "account_suspended") {
    return { error: "This Cargo360 account is suspended. Contact platform support." };
  }
  if (result === "password_required") {
    return { error: "Create a password for this new Cargo360 account. If you already have an account, leave the password fields empty." };
  }
  redirect("/register/received");
}
