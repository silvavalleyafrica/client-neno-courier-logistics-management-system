import { createHash, randomBytes, randomUUID } from "node:crypto";
import { authPasswordPolicy, hashPassword } from "./auth";
import { getMasterDatabase } from "./database";

const resetLifetimeMinutes = 30;
const resetRequestLimit = 5;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createPasswordResetToken(email: string, tenantPublicId: string | null) {
  const client = await getMasterDatabase().connect();
  try {
    await client.query("BEGIN");
    const user = await client.query<{
      id: string;
      tenant_id: string | null;
      system_role: string;
    }>(
      `SELECT
         u.id,
         CASE WHEN $2::TEXT = 'platform' THEN NULL ELSE m.tenant_id END AS tenant_id,
         u.system_role
       FROM platform_users u
       LEFT JOIN tenant_memberships m
         ON m.user_id = u.id AND m.status = 'active'
       LEFT JOIN tenants t ON t.id = m.tenant_id AND t.status = 'active'
       WHERE LOWER(u.email) = $1
         AND u.status = 'active'
         AND (
           $2::TEXT = 'platform'
           OR ($2::TEXT <> 'platform' AND u.system_role = 'none' AND t.public_id::TEXT = $2)
         )
       ORDER BY m.created_at
       LIMIT 1
       FOR UPDATE OF u`,
      [email, tenantPublicId ?? "platform"],
    );
    const target = user.rows[0];
    if (!target) {
      await client.query("COMMIT");
      return null;
    }

    const recentRequests = await client.query<{ count: number }>(
      `SELECT COUNT(*)::INT AS count
       FROM auth_password_reset_tokens
       WHERE user_id = $1
         AND created_at > NOW() - INTERVAL '15 minutes'`,
      [target.id],
    );
    if ((recentRequests.rows[0]?.count ?? 0) >= resetRequestLimit) {
      await client.query("COMMIT");
      return null;
    }

    const token = randomBytes(32).toString("base64url");
    await client.query(
      `UPDATE auth_password_reset_tokens
       SET used_at = NOW()
       WHERE user_id = $1 AND used_at IS NULL`,
      [target.id],
    );
    await client.query(
      `INSERT INTO auth_password_reset_tokens
         (token_hash, user_id, tenant_id, expires_at)
       VALUES ($1, $2, $3, NOW() + ($4 * INTERVAL '1 minute'))`,
      [hashToken(token), target.id, target.tenant_id, resetLifetimeMinutes],
    );
    await client.query("COMMIT");
    return { token, userId: target.id, systemRole: target.system_role };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function invalidatePasswordResetToken(token: string) {
  await getMasterDatabase().query(
    `UPDATE auth_password_reset_tokens
     SET used_at = NOW()
     WHERE token_hash = $1 AND used_at IS NULL`,
    [hashToken(token)],
  );
}

export async function completePasswordReset(token: string, password: string) {
  if (
    password.length < authPasswordPolicy.minimumLength
    || password.length > authPasswordPolicy.maximumLength
  ) {
    return null;
  }
  const passwordHash = await hashPassword(password);
  const client = await getMasterDatabase().connect();
  try {
    await client.query("BEGIN");
    const reset = await client.query<{
      user_id: string;
      tenant_id: string | null;
      system_role: string;
      tenant_public_id: string | null;
    }>(
      `SELECT
         reset.user_id,
         reset.tenant_id,
         u.system_role,
         t.public_id::TEXT AS tenant_public_id
       FROM auth_password_reset_tokens reset
       JOIN platform_users u ON u.id = reset.user_id
       LEFT JOIN tenants t ON t.id = reset.tenant_id
       WHERE reset.token_hash = $1
         AND reset.used_at IS NULL
         AND reset.expires_at > NOW()
         AND u.status = 'active'
       FOR UPDATE OF reset`,
      [hashToken(token)],
    );
    const target = reset.rows[0];
    if (!target) {
      await client.query("ROLLBACK");
      return null;
    }

    await client.query(
      `UPDATE platform_users SET password_hash = $2, updated_at = NOW() WHERE id = $1`,
      [target.user_id, passwordHash],
    );
    await client.query(
      `UPDATE auth_sessions SET revoked_at = NOW()
       WHERE user_id = $1 AND revoked_at IS NULL`,
      [target.user_id],
    );
    await client.query(
      `UPDATE mobile_device_sessions SET revoked_at = NOW()
       WHERE user_id = $1 AND revoked_at IS NULL`,
      [target.user_id],
    );
    await client.query(
      `UPDATE mobile_refresh_tokens SET revoked_at = NOW()
       WHERE session_id IN (
         SELECT id FROM mobile_device_sessions WHERE user_id = $1
       ) AND revoked_at IS NULL`,
      [target.user_id],
    );
    await client.query(
      `UPDATE auth_password_reset_tokens SET used_at = NOW() WHERE token_hash = $1`,
      [hashToken(token)],
    );
    await client.query(
      `INSERT INTO platform_audit_events
         (id, actor_user_id, tenant_id, event_type, entity_type, entity_id)
       VALUES ($1, $2, $3, 'auth.password.reset', 'platform_user', $2)`,
      [randomUUID(), target.user_id, target.tenant_id],
    );
    await client.query("COMMIT");
    return {
      redirectTo: target.system_role === "none" && target.tenant_public_id
        ? `/${target.tenant_public_id}/login`
        : "/login",
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
