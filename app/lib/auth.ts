import "server-only";
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { PoolClient } from "pg";
import {
  checkTenantDatabaseReadiness,
  getMasterDatabase,
  tenantDatabaseEnvKey,
} from "./database";

export const sessionCookieName = "neno_session";
const sessionLifetimeSeconds = 12 * 60 * 60;
const passwordCost = 16384;
const passwordBlockSize = 8;
const passwordParallelization = 1;
const passwordKeyLength = 64;
const passwordSaltLength = 16;
const minimumPasswordLength = 12;
const maximumPasswordLength = 128;
const dummySalt = "neno-courier-login-dummy-salt";

export type AuthenticatedUser = {
  id: string;
  fullName: string;
  email: string;
  systemRole: "super_admin" | "platform_support" | "none";
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  tenantRole: string;
  tenantStatus: "active" | "suspended" | "provisioning";
  membershipStatus: "active" | "suspended";
  platformAccess: boolean;
};

function derivePassword(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(
      password,
      salt,
      passwordKeyLength,
      {
        N: passwordCost,
        r: passwordBlockSize,
        p: passwordParallelization,
        maxmem: 64 * 1024 * 1024,
      },
      (error, key) => {
        if (error) reject(error);
        else resolve(key);
      },
    );
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(passwordSaltLength).toString("hex");
  const key = await derivePassword(password, salt);
  return `scrypt$${passwordCost}$${passwordBlockSize}$${passwordParallelization}$${salt}$${key.toString("hex")}`;
}

async function verifyPassword(password: string, encoded: string) {
  const [algorithm, cost, blockSize, parallelization, salt, hash, extra] = encoded.split("$");
  if (
    extra !== undefined
    || algorithm !== "scrypt"
    || cost !== String(passwordCost)
    || blockSize !== String(passwordBlockSize)
    || parallelization !== String(passwordParallelization)
    || !salt
    || !/^[a-f0-9]{32}$/i.test(salt)
    || !hash
    || !/^[a-f0-9]{128}$/i.test(hash)
  ) {
    await derivePassword(password, dummySalt);
    return false;
  }

  const expected = Buffer.from(hash, "hex");
  const actual = await derivePassword(password, salt);
  return timingSafeEqual(actual, expected);
}

function makeSessionToken() {
  return randomBytes(32).toString("base64url");
}

function hashSessionToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

async function setSessionCookie(token: string, expiresAt: Date) {
  const cookieStore = await cookies();
  cookieStore.set(sessionCookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
    maxAge: sessionLifetimeSeconds,
  });
}

async function insertSession(
  client: PoolClient,
  userId: string,
  tenantId: string,
  platformAccess = false,
) {
  const token = makeSessionToken();
  const expiresAt = new Date(Date.now() + sessionLifetimeSeconds * 1000);
  await client.query(
    `INSERT INTO auth_sessions (token_hash, user_id, tenant_id, platform_access, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [hashSessionToken(token), userId, tenantId, platformAccess, expiresAt],
  );
  return { token, expiresAt };
}

export async function isBootstrapAvailable() {
  const result = await getMasterDatabase().query<{
    user_count: string;
    tenant_exists: boolean;
  }>(
    `SELECT
       (SELECT COUNT(*) FROM platform_users) AS user_count,
       EXISTS (
         SELECT 1 FROM tenants
         WHERE slug = 'neno-courier' AND status = 'active'
       ) AS tenant_exists`,
  );

  if (!result.rows[0]?.tenant_exists) {
    throw new Error("The Neno Courier tenant is not initialized in the platform database.");
  }
  return Number(result.rows[0].user_count) === 0;
}

export async function bootstrapFirstAdmin(input: {
  fullName: string;
  email: string;
  password: string;
}) {
  const passwordHash = await hashPassword(input.password);
  const pool = getMasterDatabase();
  const client = await pool.connect();
  let created = false;

  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [73420203]);

    const userCount = await client.query<{ count: string }>(
      "SELECT COUNT(*) AS count FROM platform_users",
    );
    if (Number(userCount.rows[0]?.count) > 0) {
      await client.query("ROLLBACK");
      return false;
    }

    const tenant = await client.query<{ id: string }>(
      `SELECT id FROM tenants
       WHERE slug = 'neno-courier' AND status = 'active'
       FOR SHARE`,
    );
    if (!tenant.rows[0]) {
      throw new Error("The active Neno Courier tenant is missing from the platform database.");
    }

    const userId = randomUUID();
    const tenantId = tenant.rows[0].id;
    await client.query(
      `INSERT INTO platform_users
         (id, email, full_name, password_hash, system_role)
       VALUES ($1, $2, $3, $4, 'super_admin')`,
      [userId, input.email, input.fullName, passwordHash],
    );
    await client.query(
      `INSERT INTO tenant_memberships (id, user_id, tenant_id, role)
       VALUES ($1, $2, $3, 'tenant_owner')`,
      [randomUUID(), userId, tenantId],
    );

    const session = await insertSession(client, userId, tenantId);
    await client.query(
      `INSERT INTO platform_audit_events
         (id, actor_user_id, tenant_id, event_type, entity_type, entity_id)
       VALUES ($1, $2, $3, 'platform.super_admin.created', 'platform_user', $4)`,
      [randomUUID(), userId, tenantId, userId],
    );
    await client.query("COMMIT");
    await setSessionCookie(session.token, session.expiresAt);
    created = true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  return created;
}

async function isLoginLocked(email: string) {
  const result = await getMasterDatabase().query<{ locked: boolean }>(
    `SELECT COALESCE(locked_until > NOW(), FALSE) AS locked
     FROM auth_login_attempts
     WHERE email = $1`,
    [email],
  );
  return result.rows[0]?.locked ?? false;
}

async function recordFailedLogin(email: string) {
  await getMasterDatabase().query(
    `INSERT INTO auth_login_attempts
       (email, attempts, window_started_at, locked_until, updated_at)
     VALUES ($1, 1, NOW(), NULL, NOW())
     ON CONFLICT (email) DO UPDATE SET
       attempts = CASE
         WHEN auth_login_attempts.window_started_at < NOW() - INTERVAL '15 minutes' THEN 1
         ELSE auth_login_attempts.attempts + 1
       END,
       window_started_at = CASE
         WHEN auth_login_attempts.window_started_at < NOW() - INTERVAL '15 minutes' THEN NOW()
         ELSE auth_login_attempts.window_started_at
       END,
       locked_until = CASE
         WHEN auth_login_attempts.window_started_at < NOW() - INTERVAL '15 minutes' THEN NULL
         WHEN auth_login_attempts.attempts + 1 >= 5 THEN NOW() + INTERVAL '15 minutes'
         ELSE auth_login_attempts.locked_until
       END,
       updated_at = NOW()`,
    [email],
  );
}

export async function loginUser(email: string, password: string, tenantSlug: string | null = null) {
  if (await isLoginLocked(email)) return false;

  const result = await getMasterDatabase().query<{
    id: string;
    full_name: string;
    email: string;
    password_hash: string;
    system_role: AuthenticatedUser["systemRole"];
    user_status: string;
    tenant_id: string;
    tenant_slug: string;
    tenant_status: string;
    membership_role: string;
    membership_status: string;
  }>(
    `SELECT
       u.id,
       u.full_name,
       u.email,
       u.password_hash,
       u.system_role,
       u.status AS user_status,
       t.id AS tenant_id,
       t.slug AS tenant_slug,
       t.status AS tenant_status,
       m.role AS membership_role,
       m.status AS membership_status
     FROM platform_users u
     JOIN tenant_memberships m ON m.user_id = u.id
     JOIN tenants t ON t.id = m.tenant_id
     WHERE LOWER(u.email) = $1
       AND (
         ($2::text IS NULL AND u.system_role = 'super_admin' AND t.slug = 'neno-courier')
         OR ($2::text IS NOT NULL AND t.slug = $2 AND u.system_role = 'none')
       )
     LIMIT 1`,
    [email, tenantSlug],
  );
  const user = result.rows[0];
  const validPassword = user
    ? await verifyPassword(password, user.password_hash)
    : (await derivePassword(password, dummySalt), false);

  if (
    !user
    || !validPassword
    || user.user_status !== "active"
    || (user.system_role !== "super_admin"
      && (user.tenant_status !== "active" || user.membership_status !== "active"))
  ) {
    await recordFailedLogin(email);
    return false;
  }

  const pool = getMasterDatabase();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const session = await insertSession(client, user.id, user.tenant_id);
    await client.query("DELETE FROM auth_login_attempts WHERE email = $1", [email]);
    await client.query(
      `INSERT INTO platform_audit_events
         (id, actor_user_id, tenant_id, event_type, entity_type, entity_id)
       VALUES ($1, $2, $3, 'auth.login.succeeded', 'platform_user', $4)`,
      [randomUUID(), user.id, user.tenant_id, user.id],
    );
    await client.query("COMMIT");
    await setSessionCookie(session.token, session.expiresAt);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  return { systemRole: user.system_role, tenantSlug: user.tenant_slug };
}

export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;
  if (!token) return null;

  const result = await getMasterDatabase().query<AuthenticatedUser>(
    `SELECT
       u.id,
       u.full_name AS "fullName",
       u.email,
       u.system_role AS "systemRole",
       t.id AS "tenantId",
       t.name AS "tenantName",
       t.slug AS "tenantSlug",
       CASE
         WHEN m.role IS NOT NULL THEN m.role
         WHEN s.platform_access THEN 'tenant_owner'
         ELSE 'viewer'
       END AS "tenantRole",
       t.status AS "tenantStatus",
       CASE
         WHEN m.status IS NOT NULL THEN m.status
         WHEN s.platform_access THEN 'active'
         ELSE 'suspended'
       END AS "membershipStatus",
       s.platform_access AS "platformAccess"
     FROM auth_sessions s
     JOIN platform_users u ON u.id = s.user_id
     LEFT JOIN tenant_memberships m
       ON m.user_id = s.user_id AND m.tenant_id = s.tenant_id
     JOIN tenants t ON t.id = s.tenant_id
     WHERE s.token_hash = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > NOW()
       AND u.status = 'active'
       AND (
         u.system_role = 'super_admin'
         OR (m.status = 'active' AND t.status = 'active')
       )`,
    [hashSessionToken(token)],
  );
  const user = result.rows[0];
  return user ?? null;
}

export type PlatformTenantAccessResult =
  | { ok: true; tenantSlug: string }
  | { ok: false; status: 400 | 401 | 403 | 404 | 409; error: string };

async function replacePlatformAdminSession(
  userId: string,
  tenantId: string,
  platformAccess: boolean,
  eventType: "platform.organization.access.started" | "platform.organization.access.ended",
) {
  const cookieStore = await cookies();
  const currentToken = cookieStore.get(sessionCookieName)?.value;
  if (!currentToken) return null;

  const currentHash = hashSessionToken(currentToken);
  const pool = getMasterDatabase();
  const client = await pool.connect();
  let newSession: Awaited<ReturnType<typeof insertSession>> | null = null;
  let tenantSlug = "";

  try {
    await client.query("BEGIN");
    const currentSession = await client.query<{ tenant_id: string }>(
      `SELECT s.tenant_id
       FROM auth_sessions s
       JOIN platform_users u ON u.id = s.user_id
       WHERE s.token_hash = $1
         AND s.user_id = $2
         AND s.revoked_at IS NULL
         AND s.expires_at > NOW()
         AND u.system_role = 'super_admin'
         AND u.status = 'active'
       FOR UPDATE OF s`,
      [currentHash, userId],
    );
    if (!currentSession.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }

    const tenant = await client.query<{ slug: string; status: string }>(
      "SELECT slug, status FROM tenants WHERE id = $1",
      [tenantId],
    );
    if (!tenant.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }
    tenantSlug = tenant.rows[0].slug;

    await client.query(
      "UPDATE auth_sessions SET revoked_at = NOW() WHERE token_hash = $1",
      [currentHash],
    );
    newSession = await insertSession(client, userId, tenantId, platformAccess);
    await client.query(
      `INSERT INTO platform_audit_events
         (id, actor_user_id, tenant_id, event_type, entity_type, entity_id, details)
       VALUES ($1, $2, $3, $4, 'tenant', $6, $5::jsonb)`,
      [
        randomUUID(),
        userId,
        tenantId,
        eventType,
        JSON.stringify({
          fromTenantId: currentSession.rows[0].tenant_id,
          toTenantId: tenantId,
          platformAccess,
        }),
        tenantId,
      ],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  if (!newSession) return null;
  await setSessionCookie(newSession.token, newSession.expiresAt);
  return tenantSlug;
}

export async function switchPlatformAdminToTenant(
  tenantSlug: string,
): Promise<PlatformTenantAccessResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, status: 401, error: "Authentication required." };
  if (user.systemRole !== "super_admin") {
    return { ok: false, status: 403, error: "Platform administrator access is required." };
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tenantSlug)) {
    return { ok: false, status: 400, error: "A valid organization is required." };
  }

  const database = getMasterDatabase();
  const tenantResult = await database.query<{
    id: string;
    database_env_key: string;
    status: string;
  }>("SELECT id, database_env_key, status FROM tenants WHERE slug = $1", [tenantSlug]);
  const tenant = tenantResult.rows[0];
  if (!tenant) return { ok: false, status: 404, error: "Organization not found." };
  if (tenant.status !== "active") {
    return { ok: false, status: 409, error: "Only active organizations can be opened." };
  }

  const expectedEnvKey = tenantDatabaseEnvKey(tenantSlug);
  if (tenant.database_env_key !== expectedEnvKey) {
    return {
      ok: false,
      status: 409,
      error: `Organization database configuration must use ${expectedEnvKey}.`,
    };
  }
  const readiness = await checkTenantDatabaseReadiness(tenantSlug);
  if (!readiness.ready) {
    return {
      ok: false,
      status: 409,
      error: `This organization workspace is unavailable (${readiness.reason ?? "database not ready"}).`,
    };
  }

  const switchedTenant = await replacePlatformAdminSession(
    user.id,
    tenant.id,
    true,
    "platform.organization.access.started",
  );
  if (!switchedTenant) {
    return { ok: false, status: 401, error: "Your platform session has expired. Sign in again." };
  }
  return { ok: true, tenantSlug: switchedTenant };
}

export async function returnToPlatformAdminSession(): Promise<PlatformTenantAccessResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, status: 401, error: "Authentication required." };
  if (user.systemRole !== "super_admin" || !user.platformAccess) {
    return { ok: false, status: 403, error: "No active organization admin-access session was found." };
  }

  const home = await getMasterDatabase().query<{
    id: string;
    has_active_membership: boolean;
  }>(
    `SELECT
       t.id,
       COALESCE(m.status = 'active', FALSE) AS has_active_membership
     FROM tenants t
     LEFT JOIN tenant_memberships m
       ON m.tenant_id = t.id AND m.user_id = $1
     WHERE t.slug = 'neno-courier'
     LIMIT 1`,
    [user.id],
  );
  if (!home.rows[0]) {
    return { ok: false, status: 409, error: "The platform administration workspace is unavailable." };
  }

  const returnedTenant = await replacePlatformAdminSession(
    user.id,
    home.rows[0].id,
    !home.rows[0].has_active_membership,
    "platform.organization.access.ended",
  );
  if (!returnedTenant) {
    return { ok: false, status: 401, error: "Your platform session has expired. Sign in again." };
  }
  return { ok: true, tenantSlug: returnedTenant };
}

export async function logoutCurrentSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;
  if (token) {
    await getMasterDatabase().query(
      `UPDATE auth_sessions
       SET revoked_at = NOW()
       WHERE token_hash = $1 AND revoked_at IS NULL`,
      [hashSessionToken(token)],
    );
  }
  cookieStore.delete(sessionCookieName);
}

export const authPasswordPolicy = {
  minimumLength: minimumPasswordLength,
  maximumLength: maximumPasswordLength,
};
