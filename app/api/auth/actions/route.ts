import {
  authPasswordPolicy,
  bootstrapFirstAdmin,
  getCurrentUser,
  loginUser,
  logoutCurrentSession,
  selectUserWorkspace,
} from "@/app/lib/auth";
import { isSameOriginRequest } from "@/app/lib/request-security";
import { registerOrganization } from "@/app/lib/platform";
import { apiJson, readJsonBody } from "@/app/lib/tenant-api";

function formString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function validEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
}

const tenantIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return apiJson({ error: "A same-origin request is required." }, 403);
  }
  const body = await readJsonBody(request, 20_000);
  if ("error" in body) return body.error;

  const action = body.value.action;
  if (typeof action !== "string") {
    return apiJson({ error: "Choose a valid account action." }, 400);
  }

  if (action === "bootstrap") {
    const fullName = formString(body.value.fullName);
    const email = formString(body.value.email).toLowerCase();
    const password = body.value.password;
    if (fullName.length < 2 || fullName.length > 120) {
      return apiJson({ error: "Enter your full name." }, 400);
    }
    if (!validEmail(email)) return apiJson({ error: "Enter a valid email address." }, 400);
    if (
      typeof password !== "string"
      || password.length < authPasswordPolicy.minimumLength
      || password.length > authPasswordPolicy.maximumLength
    ) {
      return apiJson({
        error: `Use a password between ${authPasswordPolicy.minimumLength} and ${authPasswordPolicy.maximumLength} characters.`,
      }, 400);
    }
    if (password !== body.value.confirmPassword) {
      return apiJson({ error: "The passwords do not match." }, 400);
    }
    const created = await bootstrapFirstAdmin({ fullName, email, password });
    if (!created) {
      return apiJson({ error: "Initial setup is already complete. Sign in with an existing account." }, 409);
    }
    return apiJson({ redirectTo: "/access" });
  }

  if (action === "login") {
    const email = formString(body.value.email).toLowerCase();
    const password = body.value.password;
    const tenantIdentifier = body.value.tenantIdentifier;
    if (
      !validEmail(email)
      || typeof password !== "string"
      || password.length === 0
      || password.length > authPasswordPolicy.maximumLength
      || (tenantIdentifier !== undefined
        && (typeof tenantIdentifier !== "string" || !tenantIdPattern.test(tenantIdentifier)))
    ) {
      return apiJson({ error: "Email or password is incorrect." }, 400);
    }
    const authenticated = await loginUser(
      email,
      password,
      typeof tenantIdentifier === "string" ? tenantIdentifier : null,
    );
    if (!authenticated) return apiJson({ error: "Email or password is incorrect." }, 401);
    return apiJson({
      redirectTo: tenantIdentifier
        ? `/${authenticated.tenantPublicId}/business-intelligence`
        : "/access",
    });
  }

  if (action === "logout") {
    const user = await getCurrentUser();
    await logoutCurrentSession();
    return apiJson({
      redirectTo: user?.systemRole === "none"
        ? `/${user.tenantPublicId}/login`
        : "/login",
    });
  }

  if (action === "select-workspace") {
    const user = await getCurrentUser();
    if (!user) return apiJson({ error: "Authentication required.", redirectTo: "/login" }, 401);
    const tenantPublicId = formString(body.value.tenantPublicId);
    if (!tenantIdPattern.test(tenantPublicId)) {
      return apiJson({ error: "Choose an organization from your access list.", redirectTo: "/access?error=invalid-workspace" }, 400);
    }
    const selected = await selectUserWorkspace(user.id, tenantPublicId);
    if (!selected) {
      return apiJson({ error: "That organization is no longer available to your account.", redirectTo: "/access?error=workspace-unavailable" }, 409);
    }
    return apiJson({ redirectTo: `/${tenantPublicId}/business-intelligence` });
  }

  if (action === "register-organization") {
    const organizationName = formString(body.value.organizationName);
    const ownerName = formString(body.value.ownerName);
    const email = formString(body.value.email).toLowerCase();
    const password = typeof body.value.password === "string" && body.value.password.length
      ? body.value.password
      : undefined;
    if (organizationName.length < 2 || organizationName.length > 120) {
      return apiJson({ error: "Enter an organization name between 2 and 120 characters." }, 400);
    }
    if (ownerName.length < 2 || ownerName.length > 120) {
      return apiJson({ error: "Enter the account owner's full name." }, 400);
    }
    if (!validEmail(email)) return apiJson({ error: "Enter a valid email address." }, 400);
    if (password && (password.length < authPasswordPolicy.minimumLength
      || password.length > authPasswordPolicy.maximumLength)) {
      return apiJson({
        error: `Use a password between ${authPasswordPolicy.minimumLength} and ${authPasswordPolicy.maximumLength} characters.`,
      }, 400);
    }
    if (password && password !== body.value.confirmPassword) {
      return apiJson({ error: "The passwords do not match." }, 400);
    }
    const result = await registerOrganization({ organizationName, ownerName, email, password });
    if (result === "system_not_ready") {
      return apiJson({ error: "Organization registration is not available until the platform administrator completes setup." }, 409);
    }
    if (result === "account_or_organization_already_exists") {
      return apiJson({ error: "An organization request for this email already exists. Contact Cargo360 support if you need assistance." }, 409);
    }
    if (result === "account_suspended") {
      return apiJson({ error: "This Cargo360 account is suspended. Contact platform support." }, 409);
    }
    if (result === "password_required") {
      return apiJson({ error: "Create a password for this new Cargo360 account. If you already have an account, leave the password fields empty." }, 400);
    }
    return apiJson({ redirectTo: "/register/received" });
  }

  return apiJson({ error: "Choose a valid account action." }, 400);
}
