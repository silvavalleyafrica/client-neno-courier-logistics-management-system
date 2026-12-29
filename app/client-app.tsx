import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  Building2,
  CheckCircle2,
  Clock3,
  KeyRound,
  LifeBuoy,
  LogOut,
  ShieldCheck,
  ShieldX,
} from "lucide-react";
import type { AuthenticatedUser } from "./lib/auth";
import { modules, moduleByKey } from "./data/module-catalog";
import {
  firstAccessibleTenantModule,
  hasTenantModulePermission,
} from "./lib/tenant-permissions";
import Link from "./lib/navigation";
import { AuthActionForm, LoginForm, OrganizationSignupForm, SetupAdminForm } from "./components/auth-forms";
import {
  InvitationAcceptanceForm,
  PasswordResetForm,
  PasswordResetRequestForm,
} from "./components/auth-security-forms";
import { PlatformAdminAccessBanner } from "./components/platform-admin-access-banner";
import {
  PlatformAuditLogView as AuditLogView,
  PlatformBillingView as BillingView,
  PlatformOverviewView as OverviewView,
  PlatformSettingsView as SettingsView,
  PlatformUserTable as UserTable,
} from "./components/platform-admin-views";
import { PlatformAdminShell } from "./components/platform-admin-shell";
import { PlatformOrganizationRegistry } from "./components/platform-admin-dashboard";
import { PlatformInviteForm } from "./components/platform-invite-form";
import { PlatformSupportDesk } from "./components/platform-support-desk";
import PublicTracking from "./components/public-tracking";
import ConnectedDevicesView from "./components/connected-devices-view";

const NenoApp = lazy(() => import("./components/neno-app"));

type WorkspaceAccess = {
  publicId: string;
  name: string;
  tenantStatus: "active" | "suspended" | "provisioning";
  role: string;
  membershipStatus: string;
};

type SessionSnapshot = {
  user: AuthenticatedUser | null;
  bootstrapAvailable: boolean;
  workspaces: WorkspaceAccess[];
};

type SessionContextValue = {
  session: SessionSnapshot | null;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    cache: "no-store",
    credentials: "same-origin",
    signal,
  });
  const responseText = await response.text();
  let result: unknown;

  if (responseText.trim()) {
    try {
      result = JSON.parse(responseText);
    } catch {
      throw new Error(
        response.ok
          ? "The server returned an invalid response. Please try again."
          : `The request could not be completed (HTTP ${response.status}).`,
      );
    }
  } else if (response.ok) {
    throw new Error(
      `The server returned an empty response (HTTP ${response.status}). Please try again.`,
    );
  } else {
    throw new Error(
      `The request could not be completed (HTTP ${response.status}).`,
    );
  }

  if (!response.ok) {
    const apiError =
      typeof result === "object" && result !== null && "error" in result
        ? result.error
        : undefined;
    throw new Error(
      typeof apiError === "string" && apiError.trim()
        ? apiError
        : `The request could not be completed (HTTP ${response.status}).`,
    );
  }
  return result as T;
}

function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setSession(await getJson<SessionSnapshot>("/api/auth/session"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Account access could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  return (
    <SessionContext.Provider value={{ session, loading, error, refresh }}>
      {children}
    </SessionContext.Provider>
  );
}

function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("SessionProvider is missing.");
  return value;
}

function useResource<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(Boolean(url));
  const [error, setError] = useState("");

  useEffect(() => {
    if (!url) {
      setData(null);
      setLoading(false);
      setError("");
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      void getJson<T>(url, controller.signal)
        .then(setData)
        .catch((cause: unknown) => {
          if (!controller.signal.aborted) {
            setError(cause instanceof Error ? cause.message : "The requested data could not be loaded.");
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [url]);

  return { data, loading, error };
}

function AppLoading({ label = "Loading Cargo360" }: { label?: string }) {
  return (
    <main className="workspace-skeleton" aria-label={label} aria-busy="true">
      <div className="workspace-skeleton-heading">
        <span className="workspace-skeleton-bar skeleton-eyebrow" />
        <span className="workspace-skeleton-bar skeleton-title" />
        <span className="workspace-skeleton-bar skeleton-description" />
      </div>
      <div className="workspace-skeleton-metrics">
        {[1, 2, 3, 4].map((item) => <div className="workspace-skeleton-card" key={item}><span className="workspace-skeleton-bar skeleton-metric-label" /><span className="workspace-skeleton-bar skeleton-metric-value" /></div>)}
      </div>
      <div className="workspace-skeleton-table">
        <span className="workspace-skeleton-bar workspace-skeleton-table-head" />
        {[1, 2, 3, 4].map((item) => <span className="workspace-skeleton-bar workspace-skeleton-row" key={item} />)}
      </div>
    </main>
  );
}

function SessionFailure() {
  const { error, refresh } = useSession();
  return (
    <main className="auth-page session-failure-page">
      <section className="auth-card session-failure-card" aria-labelledby="session-failure-title">
        <Brand />
        <div className="session-failure-heading">
          <span className="session-failure-icon">
            <ShieldX size={20} />
          </span>
          <span className="auth-kicker">CONNECTION ISSUE</span>
          <h1 id="session-failure-title">Cargo360 couldn’t load</h1>
          <p>
            We couldn’t verify your session with the server. Check your
            connection and try again.
          </p>
        </div>
        <p className="session-failure-message" role="alert">
          {error}
        </p>
        <button className="auth-submit" onClick={() => void refresh()}>
          Try again
        </button>
        <p className="session-failure-help">
          If the problem continues, contact your workspace administrator.
        </p>
      </section>
    </main>
  );
}

function useSessionPage() {
  const state = useSession();
  if (state.loading) return { ...state, session: null };
  if (state.error) return { ...state, session: null };
  return state;
}

function HomeRoute() {
  const { session, loading, error } = useSessionPage();
  if (loading) return <AppLoading />;
  if (error) return <SessionFailure />;
  if (session?.user) return <Navigate to="/access" replace />;
  return <Navigate to={session?.bootstrapAvailable ? "/setup" : "/login"} replace />;
}

function AuthCard({ children }: { children: ReactNode }) {
  return (
    <main className="auth-page auth-page-with-footer">
      <div className="auth-page-content">{children}</div>
      <p className="auth-page-footer">Cargo360 · Silva Valley Technologies</p>
    </main>
  );
}

function Brand() {
  return <div className="auth-brand"><img className="auth-brand-mark" src="/cargo360-icon.svg" alt="" /><span>Cargo360<small>BY SILVA VALLEY TECHNOLOGIES</small></span></div>;
}

function LoginRoute() {
  const { session, loading, error } = useSessionPage();
  if (loading) return <AppLoading />;
  if (error) return <SessionFailure />;
  if (session?.user) return <Navigate to="/access" replace />;
  return (
    <AuthCard>
      <section className="auth-card" aria-labelledby="auth-title">
        <Brand />
        <div className="auth-heading">
          <span className="auth-kicker"><KeyRound size={15} /> CARGO360 ACCOUNT ACCESS</span>
          <h1 id="auth-title">Sign in to Cargo360</h1>
          <p>Sign in with your Cargo360 account to see the organizations and platform services available to you.</p>
        </div>
        <LoginForm />
        {session?.bootstrapAvailable
          ? <p className="auth-setup-link">First time here? <Link href="/setup">Set up the system administrator</Link></p>
          : <p className="auth-setup-link">Courier organization? <Link href="/register">Request a workspace</Link></p>}
        <p className="auth-security-note">Protected by a secure, server-managed session.</p>
        <p className="auth-security-note">You can also sign in from an organization-specific URL when you know which workspace you need.</p>
      </section>
    </AuthCard>
  );
}

function SetupRoute() {
  const { session, loading, error } = useSessionPage();
  if (loading) return <AppLoading />;
  if (error) return <SessionFailure />;
  if (session?.user) return <Navigate to="/access" replace />;
  if (!session?.bootstrapAvailable) return <Navigate to="/login" replace />;
  return (
    <AuthCard>
      <section className="auth-card" aria-labelledby="auth-title">
        <Brand />
        <div className="auth-heading">
          <span className="auth-kicker"><ShieldCheck size={15} /> FIRST-TIME SECURE SETUP</span>
          <h1 id="auth-title">Create your system admin</h1>
          <p>This one-time account will manage Cargo360 and its courier organization workspaces.</p>
        </div>
        <SetupAdminForm />
        <p className="auth-security-note">Your password is securely hashed. This setup closes automatically after the first account is created.</p>
      </section>
    </AuthCard>
  );
}

function RegisterRoute() {
  const { session, loading, error } = useSessionPage();
  if (loading) return <AppLoading />;
  if (error) return <SessionFailure />;
  if (session?.user) return <Navigate to="/access" replace />;
  if (session?.bootstrapAvailable) return <Navigate to="/setup" replace />;
  return (
    <AuthCard>
      <section className="auth-card" aria-labelledby="auth-title">
        <Brand />
        <div className="auth-heading">
          <span className="auth-kicker"><Building2 size={15} /> ORGANIZATION ONBOARDING</span>
          <h1 id="auth-title">Request a workspace</h1>
          <p>Register your courier organization. A platform administrator will review your request and enable access when it is ready.</p>
        </div>
        <OrganizationSignupForm />
        <p className="auth-setup-link">Platform administrator? <Link href="/login">Sign in to Cargo360</Link></p>
        <p className="auth-security-note">Your account is shared across Cargo360 organizations. Existing users keep their current password when requesting access to another organization.</p>
      </section>
    </AuthCard>
  );
}

function AccessRoute() {
  const { session, loading, error } = useSessionPage();
  const [searchParams] = useSearchParams();
  if (loading) return <AppLoading />;
  if (error) return <SessionFailure />;
  const user = session?.user;
  if (!user) return <Navigate to="/login" replace />;
  if (user.platformAccess) return <Navigate to="/platform-admin" replace />;

  const accessError = searchParams.get("error") === "workspace-unavailable"
    ? "That organization is no longer available to your account."
    : searchParams.get("error") === "invalid-workspace"
      ? "Choose an organization from your access list."
      : "";

  return (
    <main className="access-page">
      <header className="access-header">
        <Link className="access-brand" href="/access"><img className="access-brand-mark" src="/cargo360-icon.svg" alt="" /><span><strong>Cargo360</strong><small>BY SILVA VALLEY TECHNOLOGIES</small></span></Link>
        <div className="access-header-actions">
          <span className="access-user"><strong>{user.fullName}</strong><small>{user.email}</small></span>
          <AuthActionForm action="logout"><button className="access-signout" type="submit"><LogOut size={15} /> Sign out</button></AuthActionForm>
        </div>
      </header>
      <section className="access-content">
        <span className="access-eyebrow"><ShieldCheck size={15} /> YOUR CARGO360 ACCOUNT</span>
        <h1>Choose where to continue</h1>
        <p className="access-intro">Your email gives you one secure account. Select an organization or platform service assigned to you.</p>
        {accessError && <p className="access-error" role="alert">{accessError}</p>}
        {(user.systemRole === "super_admin" || user.systemRole === "platform_support") && (
          <section className="access-section" aria-label="Platform services">
            <h2 className="mb-2">Platform services</h2>
            <div className="access-grid">
              {user.systemRole === "super_admin" && <Link className="access-card access-platform-card" href="/platform-admin">
                <span className="access-card-icon"><ShieldCheck size={19} /></span>
                <span className="access-card-copy"><strong>Platform administration</strong><small>Manage organizations, users, onboarding, billing, and audit history.</small></span>
                <span className="access-card-arrow">Open</span>
              </Link>}
              {user.systemRole === "platform_support" && <Link className="access-card access-platform-card" href="/support-desk">
                <span className="access-card-icon"><LifeBuoy size={19} /></span>
                <span className="access-card-copy"><strong>Customer support</strong><small>Review and respond to organization support requests.</small></span>
                <span className="access-card-arrow">Open</span>
              </Link>}
            </div>
          </section>
        )}
        <section className="access-section" aria-label="Organization workspaces">
          <div className="access-section-heading"><div><h2>Organization workspaces</h2><p>Only organizations connected to your account are listed.</p></div><span>{session?.workspaces.length ?? 0}</span></div>
          <div className="access-grid">
            {session?.workspaces.map((workspace) => {
              const active = workspace.tenantStatus === "active" && workspace.membershipStatus === "active";
              const pending = workspace.tenantStatus === "provisioning";
              const statusLabel = active ? "Active access" : pending ? "Registration pending" : "Access suspended";
              return (
                <article className={`access-card ${active ? "" : "access-card-disabled"}`} key={workspace.publicId}>
                  <span className="access-card-icon"><Building2 size={19} /></span>
                  <span className="access-card-copy"><strong>{workspace.name}</strong><small>{workspace.role.replaceAll("_", " ")} · {statusLabel}</small></span>
                  {active
                    ? <AuthActionForm action="select-workspace"><input type="hidden" name="tenantPublicId" value={workspace.publicId} /><button className="access-card-action" type="submit">Continue</button></AuthActionForm>
                    : <span className={`access-card-status ${pending ? "pending" : "suspended"}`}>{statusLabel}</span>}
                </article>
              );
            })}
            {session?.workspaces.length === 0 && <div className="access-empty"><Building2 size={21} /><strong>No organization access yet</strong><span>When an organization invites or approves you, it will appear here.</span></div>}
          </div>
        </section>
        <p className="access-footer">Signed in as {user.email} · Access is based on your organization memberships and platform role.</p>
      </section>
    </main>
  );
}

type TenantInfo = { publicId: string; name: string; status: "active" | "suspended" | "provisioning" };
const tenantNotFoundMessage = "Organization workspace not found.";

function tenantApiPath(organization: string) {
  return `/api/public/organizations/${encodeURIComponent(organization)}`;
}

function OrganizationLoginRoute() {
  const { organization = "" } = useParams();
  const { session, loading: sessionLoading, error: sessionError } = useSessionPage();
  const { data: tenant, loading, error } = useResource<TenantInfo>(organization ? tenantApiPath(organization) : null);
  if (sessionLoading || loading) return <AppLoading />;
  if (sessionError) return <SessionFailure />;
  if (error) {
    return error === tenantNotFoundMessage
      ? <NotFoundPage />
      : <DataError message={error} />;
  }
  if (!tenant) return <NotFoundPage />;
  if (organization !== tenant.publicId) return <Navigate to={`/${tenant.publicId}/login`} replace />;
  const user = session?.user;
  if (user?.tenantPublicId === tenant.publicId && user.tenantStatus === "active" && user.membershipStatus === "active") {
    return <Navigate to={`/${tenant.publicId}`} replace />;
  }
  if (user) return <Navigate to="/access" replace />;
  const pending = tenant.status === "provisioning";
  const suspended = tenant.status === "suspended";

  return (
    <AuthCard>
      <section className="auth-card" aria-labelledby="auth-title">
        <Brand />
        <div className="organization-login-context">
          <span className="organization-login-icon"><Building2 size={18} /></span>
          <span><small>ORGANIZATION WORKSPACE</small><strong>{tenant.name}</strong></span>
        </div>
        {pending || suspended ? (
          <>
            <div className="auth-heading organization-status-heading">
              <span className="auth-kicker">{pending ? <Clock3 size={15} /> : <ShieldX size={15} />}{pending ? "REGISTRATION PENDING" : "WORKSPACE SUSPENDED"}</span>
              <h1 id="auth-title">{pending ? "Registration is being processed" : "Access is paused"}</h1>
              <p>{pending
                ? "Your organization registration is being processed. Check back later for updates."
                : "This organization workspace is currently suspended. Please contact your Cargo360 platform administrator."}</p>
            </div>
            <p className="auth-setup-link"><Link href="/login">Cargo360 account sign in</Link></p>
          </>
        ) : (
          <>
            <div className="auth-heading">
              <span className="auth-kicker"><KeyRound size={15} /> SECURE ORGANIZATION SIGN IN</span>
              <h1 id="auth-title">Sign in to {tenant.name}</h1>
              <p>Sign in with your organization account to continue.</p>
            </div>
            <LoginForm tenantIdentifier={tenant.publicId} />
            <p className="auth-security-note">Access is isolated to {tenant.name}. Use your organization&apos;s workspace URL when signing in.</p>
            <p className="auth-setup-link"><Link href="/login">Other Cargo360 account sign in</Link></p>
          </>
        )}
      </section>
    </AuthCard>
  );
}

function OrganizationRoute() {
  const { organization = "" } = useParams();
  const { session, loading: sessionLoading, error: sessionError } = useSessionPage();
  const { data: tenant, loading, error } = useResource<TenantInfo>(organization ? tenantApiPath(organization) : null);
  if (sessionLoading || loading) return <AppLoading />;
  if (sessionError) return <SessionFailure />;
  if (error) {
    if (error === tenantNotFoundMessage && rootWorkspaceSlugs.has(organization)) {
      return <Navigate to={session?.user ? "/access" : "/login"} replace />;
    }
    return error === tenantNotFoundMessage
      ? <NotFoundPage />
      : <DataError message={error} />;
  }
  if (!tenant) return <NotFoundPage />;
  if (organization !== tenant.publicId) return <Navigate to={`/${tenant.publicId}`} replace />;
  if (session?.user?.tenantPublicId === tenant.publicId && tenant.status === "active") {
    const primaryPage = session.user.tenantRole === "driver" ? "driver-portal" : "business-intelligence";
    const primaryModule = moduleByKey.get(primaryPage);
    const landingPage = primaryModule
      && hasTenantModulePermission(session.user, primaryModule.key, "view")
      ? primaryPage
      : firstAccessibleTenantModule(session.user)?.key ?? primaryPage;
    return <Navigate to={`/${tenant.publicId}/${landingPage}`} replace />;
  }
  if (session?.user) return <Navigate to="/access" replace />;
  return <Navigate to={`/${tenant.publicId}/login`} replace />;
}

const workspaceSlugs = new Set([
  ...modules.map((module) => module.key),
  "notifications",
  "settings",
  "support-tickets",
]);
const rootWorkspaceSlugs = new Set([
  ...modules.map((module) => module.key),
  "notifications",
  "settings",
]);

function WorkspaceRoute() {
  const { organization = "", workspace = "" } = useParams();
  const { session, loading: sessionLoading, error: sessionError } = useSessionPage();
  const { data: tenant, loading, error } = useResource<TenantInfo>(organization ? tenantApiPath(organization) : null);
  if (sessionLoading || loading) return <AppLoading />;
  if (sessionError) return <SessionFailure />;
  if (error) {
    return error === tenantNotFoundMessage
      ? <NotFoundPage />
      : <DataError message={error} />;
  }
  if (!tenant || !workspaceSlugs.has(workspace)) return <NotFoundPage />;
  if (organization !== tenant.publicId) return <Navigate to={`/${tenant.publicId}/${workspace}`} replace />;
  const user = session?.user;
  if (!user) return <Navigate to={`/${tenant.publicId}/login`} replace />;
  if (user.tenantPublicId !== tenant.publicId || tenant.status !== "active"
    || user.tenantStatus !== "active" || user.membershipStatus !== "active") {
    return <Navigate to="/access" replace />;
  }

  const entry = moduleByKey.get(workspace);
  const initialPage = entry?.title
    ?? (workspace === "settings" ? "Settings" : workspace === "support-tickets" ? "Support tickets" : "Notifications");
  return (
    <>
      {user.systemRole === "super_admin" && user.platformAccess && (
        <PlatformAdminAccessBanner tenantName={tenant.name} />
      )}
      <NenoApp
        key={`${tenant.publicId}:${workspace}`}
        user={user}
        initialPage={initialPage}
        initialModuleKey={entry?.key}
        initialGroupKey={entry?.groupKey}
      />
    </>
  );
}

function PublicTrackingRoute({ legacy = false }: { legacy?: boolean }) {
  const { organization = "", waybill } = useParams();
  const identifier = legacy ? "neno-courier" : organization;
  const { data: tenant, loading, error } = useResource<TenantInfo>(identifier ? tenantApiPath(identifier) : null);
  if (loading) return <AppLoading />;
  if (error) {
    return error === tenantNotFoundMessage
      ? <NotFoundPage />
      : <DataError message={error} />;
  }
  if (!tenant || tenant.status !== "active") return <NotFoundPage />;
  if (!legacy && organization !== tenant.publicId) {
    return <Navigate to={`/${tenant.publicId}/track${waybill ? `/${encodeURIComponent(waybill)}` : ""}`} replace />;
  }
  if (legacy && !organization) {
    return <Navigate to={`/${tenant.publicId}/track${waybill ? `/${encodeURIComponent(waybill)}` : ""}`} replace />;
  }
  return <PublicTracking initialWaybill={waybill} tenantPublicId={tenant.publicId} tenantName={tenant.name} />;
}

function LegacyTrackingRoute() {
  const { waybill } = useParams();
  const { data: tenant, loading, error } = useResource<TenantInfo>(tenantApiPath("neno-courier"));
  if (loading) return <AppLoading />;
  if (error) {
    return error === tenantNotFoundMessage
      ? <NotFoundPage />
      : <DataError message={error} />;
  }
  if (!tenant) return <NotFoundPage />;
  return <Navigate to={`/${tenant.publicId}/track${waybill ? `/${encodeURIComponent(waybill)}` : ""}`} replace />;
}

function ForgotPasswordRoute() {
  const [searchParams] = useSearchParams();
  const tenant = searchParams.get("tenant") ?? "";
  const tenantPublicId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenant)
    ? tenant
    : undefined;
  return (
    <AuthCard>
      <section className="auth-card" aria-labelledby="auth-title">
        <Brand />
        <div className="auth-heading">
          <span className="auth-kicker"><span aria-hidden="true">@</span> ACCOUNT SECURITY</span>
          <h1 id="auth-title">Reset your password</h1>
          <p>Enter your account email and we&apos;ll send a one-time reset link if the account is eligible.</p>
        </div>
        <PasswordResetRequestForm tenantPublicId={tenantPublicId} />
        <p className="auth-setup-link"><Link href={tenantPublicId ? `/${tenantPublicId}/login` : "/login"}>Return to sign in</Link></p>
      </section>
    </AuthCard>
  );
}

function ResetPasswordRoute() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const validToken = /^[A-Za-z0-9_-]{43}$/.test(token);
  return (
    <AuthCard>
      <section className="auth-card" aria-labelledby="auth-title">
        <Brand />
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
    </AuthCard>
  );
}

type Invitation = {
  email: string;
  full_name: string;
  invitation_type: string;
  tenant_role: string | null;
  tenant_name: string | null;
  existing_user: boolean;
};

function InvitationRoute() {
  const { token = "" } = useParams();
  const validToken = /^[A-Za-z0-9_-]{43}$/.test(token);
  const { data: invitation, loading, error } = useResource<Invitation>(
    validToken ? `/api/auth/invitations/${encodeURIComponent(token)}` : null,
  );
  if (!validToken || error === "Invitation is invalid or expired.") return <NotFoundPage />;
  if (error) return <DataError message={error} />;
  if (loading || !invitation) return <AppLoading />;
  const accessLabel = invitation.invitation_type === "platform_support"
    ? "Cargo360 support team"
    : `${invitation.tenant_name ?? "organization"} workspace · ${invitation.tenant_role?.replaceAll("_", " ")}`;
  return (
    <AuthCard>
      <section className="auth-card" aria-labelledby="auth-title">
        <Brand />
        <div className="auth-heading">
          <span className="auth-kicker"><span aria-hidden="true">↗</span> SECURE INVITATION</span>
          <h1 id="auth-title">You&apos;re invited, {invitation.full_name}</h1>
          <p><strong>{invitation.email}</strong> has been invited to join {accessLabel}. The invitation expires in seven days.</p>
        </div>
        <InvitationAcceptanceForm token={token} existingUser={invitation.existing_user} />
        <p className="auth-setup-link"><Link href="/login">Already have access? Sign in</Link></p>
      </section>
    </AuthCard>
  );
}

function SignupReceivedRoute() {
  return (
    <AuthCard>
      <section className="auth-card" aria-labelledby="signup-received-title">
        <Brand />
        <div className="auth-heading">
          <span className="auth-kicker"><CheckCircle2 size={15} /> REQUEST RECEIVED</span>
          <h1 id="signup-received-title">Registration is being processed</h1>
          <p>Your organization registration has been received and is being processed. Check back later for updates.</p>
        </div>
        <p className="auth-setup-link"><Link href="/register">Return to registration</Link></p>
      </section>
    </AuthCard>
  );
}

function PlatformAdminRoute() {
  const { session, loading, error } = useSessionPage();
  const { pathname } = useLocation();
  if (loading) return <AppLoading />;
  if (error) return <SessionFailure />;
  const user = session?.user;
  if (!user) return <Navigate to="/login" replace />;
  if (user.systemRole !== "super_admin") {
    return <Navigate to={user.systemRole === "platform_support" ? "/support-desk" : "/access"} replace />;
  }

  let content: ReactNode;
  if (pathname === "/platform-admin") {
    content = <PlatformDataView view="overview" />;
  } else if (pathname === "/platform-admin/organizations") {
    content = <PlatformOrganizationRegistry />;
  } else if (pathname === "/platform-admin/onboarding") {
    content = <PlatformOrganizationRegistry view="onboarding" />;
  } else if (pathname === "/platform-admin/billing") {
    content = <PlatformDataView view="billing" />;
  } else if (pathname === "/platform-admin/devices") {
    content = <ConnectedDevicesView />;
  } else if (pathname === "/platform-admin/users") {
    content = <PlatformDataView view="users" />;
  } else if (pathname === "/platform-admin/settings") {
    content = <PlatformDataView view="settings" />;
  } else if (pathname === "/platform-admin/audit-log") {
    content = <PlatformDataView view="audit-log" />;
  } else if (pathname === "/platform-admin/support") {
    content = <SupportAgentsView />;
  } else {
    return <NotFoundPage />;
  }
  return <PlatformAdminShell userName={user.fullName} userEmail={user.email}>{content}</PlatformAdminShell>;
}

function PlatformDataView({ view }: { view: "overview" | "billing" | "users" | "settings" | "audit-log" }) {
  const { session } = useSession();
  const { data, loading, error } = useResource<{
    users?: Parameters<typeof UserTable>[0]["users"];
    currentUserId?: string;
    plans?: Parameters<typeof BillingView>[0]["plans"];
    subscriptions?: Parameters<typeof BillingView>[0]["subscriptions"];
    invoices?: Parameters<typeof BillingView>[0]["invoices"];
  } & Record<string, unknown>>(`/api/platform/admin-data/${view}`);
  if (loading) return <AppLoading label="Loading platform workspace" />;
  if (error || !data) return <DataError message={error || "Platform data could not be loaded."} />;
  if (view === "overview") {
    return <OverviewView summary={data as Parameters<typeof OverviewView>[0]["summary"]} />;
  }
  if (view === "billing") {
    return <BillingView plans={data.plans ?? []} subscriptions={data.subscriptions ?? []} invoices={data.invoices ?? []} />;
  }
  if (view === "users") {
    return (
      <div className="platform-admin-content">
        <nav className="platform-breadcrumb" aria-label="Breadcrumb"><span>Platform</span><span>/</span><strong>Platform users</strong></nav>
        <section className="platform-welcome"><div><span className="platform-eyebrow"><ShieldCheck size={15} /> ACCESS GOVERNANCE</span><h1>Platform users</h1><p>Review platform administrators, support operators, and organization accounts with access to Cargo360.</p></div></section>
        <PlatformInviteForm />
        <UserTable users={data.users ?? []} currentUserId={data.currentUserId ?? session?.user?.id ?? ""} />
      </div>
    );
  }
  if (view === "settings") {
    return <SettingsView settings={data as unknown as Parameters<typeof SettingsView>[0]["settings"]} />;
  }
  return <AuditLogView events={data as unknown as Parameters<typeof AuditLogView>[0]["events"]} />;
}

function SupportAgentsView() {
  const { data, loading, error } = useResource<Parameters<typeof PlatformSupportDesk>[0]["agents"]>(
    "/api/platform/admin-data/support-agents",
  );
  if (loading) return <AppLoading label="Loading support desk" />;
  if (error || !data) return <DataError message={error || "Support agents could not be loaded."} />;
  return <PlatformSupportDesk agents={data} />;
}

function SupportDeskRoute() {
  const { session, loading, error } = useSessionPage();
  const { data, loading: agentsLoading, error: agentsError } = useResource<Parameters<typeof PlatformSupportDesk>[0]["agents"]>(
    session?.user && ["super_admin", "platform_support"].includes(session.user.systemRole)
      ? "/api/platform/admin-data/support-agents"
      : null,
  );
  if (loading || agentsLoading) return <AppLoading label="Loading support desk" />;
  if (error) return <SessionFailure />;
  const user = session?.user;
  if (!user) return <Navigate to="/login" replace />;
  if (!["super_admin", "platform_support"].includes(user.systemRole)) return <Navigate to="/access" replace />;
  if (agentsError || !data) return <DataError message={agentsError || "Support agents could not be loaded."} />;
  return (
    <div className="platform-admin-page">
      <header className="platform-admin-header">
        <Link className="platform-brand" href="/support-desk"><span className="platform-brand-mark"><img src="/cargo360-icon.svg" alt="" /></span><span><strong>Cargo360</strong><small>SUPPORT OPERATIONS</small></span></Link>
        <div className="platform-admin-header-actions">
          <span className="platform-header-label"><LifeBuoy size={15} /> Support desk</span>
          <div className="platform-admin-identity"><span className="platform-avatar">{user.fullName.slice(0, 1).toUpperCase()}</span><span><strong>{user.fullName}</strong><small>{user.email}</small></span></div>
          {user.systemRole === "super_admin" && <Link className="platform-button platform-button-secondary" href="/platform-admin">Platform admin</Link>}
          <AuthActionForm action="logout"><button className="platform-icon-button" type="submit" aria-label="Sign out"><LogOut size={17} /></button></AuthActionForm>
        </div>
      </header>
      <main className="platform-admin-main support-agent-main">
        <PlatformSupportDesk agents={data} />
        <footer className="platform-footer"><span>© {new Date().getFullYear()} Cargo360 · Silva Valley Technologies</span><span><ShieldCheck size={13} /> Support operations</span></footer>
      </main>
    </div>
  );
}

function NotFoundPage() {
  return (
    <main className="auth-page">
      <section className="auth-card">
        <Brand />
        <div className="auth-heading"><span className="auth-kicker">CARGO360</span><h1>Page not found</h1><p>The page or organization you requested could not be found.</p></div>
        <p className="auth-setup-link"><Link href="/">Return to Cargo360</Link></p>
      </section>
    </main>
  );
}

function DataError({ message }: { message: string }) {
  return <main className="auth-page"><section className="auth-card"><Brand /><p className="auth-form-error" role="alert">{message}</p></section></main>;
}

export default function ClientApp() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <Suspense fallback={<AppLoading />}>
          <Routes>
            <Route path="/" element={<HomeRoute />} />
            <Route path="/login" element={<LoginRoute />} />
            <Route path="/setup" element={<SetupRoute />} />
            <Route path="/register" element={<RegisterRoute />} />
            <Route path="/register/received" element={<SignupReceivedRoute />} />
            <Route path="/access" element={<AccessRoute />} />
            <Route path="/forgot-password" element={<ForgotPasswordRoute />} />
            <Route path="/reset-password" element={<ResetPasswordRoute />} />
            <Route path="/invite/:token" element={<InvitationRoute />} />
            <Route path="/track" element={<LegacyTrackingRoute />} />
            <Route path="/track/:waybill" element={<LegacyTrackingRoute />} />
            <Route path="/platform-admin/*" element={<PlatformAdminRoute />} />
            <Route path="/support-desk" element={<SupportDeskRoute />} />
            <Route path="/:organization/login" element={<OrganizationLoginRoute />} />
            <Route path="/:organization/track" element={<PublicTrackingRoute />} />
            <Route path="/:organization/track/:waybill" element={<PublicTrackingRoute />} />
            <Route path="/:organization/:workspace" element={<WorkspaceRoute />} />
            <Route path="/:organization" element={<OrganizationRoute />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </SessionProvider>
    </BrowserRouter>
  );
}
