"use server";

import { redirect } from "next/navigation";
import {
  authPasswordPolicy,
  bootstrapFirstAdmin,
  getCurrentUser,
  loginUser,
  logoutCurrentSession,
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
  redirect("/platform-admin");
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

async function authenticate(email: string, password: string, tenantSlug: string | null): Promise<AuthFormState> {
  const authenticated = await loginUser(email, password, tenantSlug);
  if (!authenticated) {
    return { error: "Email or password is incorrect." };
  }
  redirect(tenantSlug
    ? `/${authenticated.tenantSlug}/business-intelligence`
    : "/platform-admin");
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
  const tenantSlug = formString(formData, "tenantSlug");
  const email = formString(formData, "email").toLowerCase();
  const password = formData.get("password");
  if (
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tenantSlug)
    || !validLoginCredentials(email, password)
  ) {
    return { error: "Email or password is incorrect." };
  }
  return authenticate(email, password, tenantSlug);
}

export async function logoutAction() {
  const user = await getCurrentUser();
  await logoutCurrentSession();
  redirect(user && user.systemRole !== "super_admin" ? `/${user.tenantSlug}/login` : "/login");
}

export async function registerOrganizationAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const organizationName = formString(formData, "organizationName");
  const slugInput = formString(formData, "slug");
  const ownerName = formString(formData, "ownerName");
  const email = formString(formData, "email").toLowerCase();
  const password = formData.get("password");
  const confirmPassword = formData.get("confirmPassword");
  const slug = slugInput.toLowerCase().replace(/\s+/g, "-");
  const reservedSlugs = new Set(["login", "platform-admin", "register", "setup", "track"]);

  if (organizationName.length < 2 || organizationName.length > 120) {
    return { error: "Enter an organization name between 2 and 120 characters." };
  }
  if (
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
    || slug.length > 50
    || slug === "neno-courier"
    || reservedSlugs.has(slug)
  ) {
    return { error: "Choose an available workspace URL using lowercase letters, numbers, and hyphens." };
  }
  if (ownerName.length < 2 || ownerName.length > 120) {
    return { error: "Enter the account owner's full name." };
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

  const result = await registerOrganization({ organizationName, slug, ownerName, email, password });
  if (result === "system_not_ready") {
    return { error: "Organization registration is not available until the platform administrator completes setup." };
  }
  if (result === "already_exists") {
    return { error: "That workspace URL or owner email is already in use." };
  }
  redirect(`/${slug}/login`);
}
