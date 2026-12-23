import { randomUUID } from "node:crypto";
import { getMasterDatabase, getTenantDatabase } from "./database";
import { getEmailBaseUrl, sendCargoEmail } from "./email";
import {
  createInvitation,
  revokeTenantInvitation,
  tenantInvitationRoles,
  type TenantInvitationRole,
} from "./invitations";
import { resolveEmployeeStationId } from "./tenant-employees";
import type { AuthenticatedUser } from "./auth";
import { TenantApiError, withTenantTransaction } from "./tenant-api";
import {
  isOrganizationAdministrator,
  normalizeTenantPermissionMap,
} from "./tenant-permissions";

export async function syncEmployeePlatformAccess(input: {
  request: Request;
  user: AuthenticatedUser;
  employeeId: string;
  employeeName: string;
  email: string;
  fields: Record<string, string>;
}): Promise<{ invited: boolean; active?: boolean; pending?: boolean }> {
  const enabled = input.fields.platformAccess === "true";
  const isAdministrator = isOrganizationAdministrator(input.user);
  const master = getMasterDatabase();
  const current = await master.query<{
    id: string;
    role: string;
    station_id: string | null;
    status: string;
    permission_map: Record<string, string[]> | null;
  }>(
    `SELECT membership.user_id AS id, membership.role, membership.station_id,
            membership.status, membership.permission_map
     FROM tenant_memberships membership
     JOIN platform_users user_account ON user_account.id = membership.user_id
     WHERE membership.tenant_id = $1 AND LOWER(user_account.email) = LOWER($2)`,
    [input.user.tenantId, input.email],
  );
  const pending = await master.query<{
    id: string;
    tenant_role: string;
    station_id: string | null;
    permission_map: Record<string, string[]> | null;
  }>(
    `SELECT id, tenant_role, station_id, permission_map
     FROM platform_invitations
     WHERE tenant_id = $1 AND LOWER(email) = LOWER($2)
       AND invitation_type = 'tenant_member' AND accepted_at IS NULL
       AND revoked_at IS NULL AND expires_at > NOW()
     ORDER BY created_at DESC LIMIT 1`,
    [input.user.tenantId, input.email],
  );
  const linkedSeat = await master.query<{ user_id: string | null; email: string; invitation_id: string | null; status: string }>(
    `SELECT user_id, email, invitation_id, status FROM tenant_seats
     WHERE tenant_id = $1 AND employee_id = $2
     ORDER BY created_at DESC LIMIT 1`,
    [input.user.tenantId, input.employeeId],
  );
  if (!isAdministrator && input.fields.accessPermissions !== undefined) {
    const requestedMap = normalizeTenantPermissionMap(JSON.parse(input.fields.accessPermissions));
    const currentMap = normalizeTenantPermissionMap(
      current.rows[0]?.permission_map ?? pending.rows[0]?.permission_map ?? null,
    );
    if (JSON.stringify(requestedMap) !== JSON.stringify(currentMap)) {
      throw new TenantApiError("Organization administrator access is required to change resource permissions.", 403);
    }
  }

  if (!enabled) {
    if (!isAdministrator) {
      if (pending.rows[0] || current.rows[0]?.status === "active"
        || ["active", "invited"].includes(linkedSeat.rows[0]?.status ?? "")) {
        throw new TenantApiError("Workspace administrator access is required to disable this platform account.", 403);
      }
      return { invited: false };
    }
    if (pending.rows[0]) {
      await revokeTenantInvitation(pending.rows[0].id, input.user.tenantId);
    }
    if (linkedSeat.rows[0]?.invitation_id && linkedSeat.rows[0].invitation_id !== pending.rows[0]?.id) {
      await revokeTenantInvitation(linkedSeat.rows[0].invitation_id, input.user.tenantId);
    }
    const linkedUserId = linkedSeat.rows[0]?.user_id ?? current.rows[0]?.id;
    if (linkedUserId) {
      await master.query(
        `UPDATE tenant_memberships SET status = 'suspended'
         WHERE user_id = $1 AND tenant_id = $2`,
        [linkedUserId, input.user.tenantId],
      );
      await master.query(
        `UPDATE auth_sessions SET revoked_at = NOW()
         WHERE user_id = $1 AND tenant_id = $2 AND revoked_at IS NULL`,
        [linkedUserId, input.user.tenantId],
      );
    }
    await master.query(
      `UPDATE tenant_seats SET status = 'disabled', updated_at = NOW()
       WHERE tenant_id = $1
         AND (employee_id = $2 OR ($3::UUID IS NOT NULL AND invitation_id = $3)
              OR ($4::UUID IS NOT NULL AND user_id = $4))`,
      [input.user.tenantId, input.employeeId, pending.rows[0]?.id ?? linkedSeat.rows[0]?.invitation_id ?? null, linkedUserId],
    );
    return { invited: false };
  }

  if (linkedSeat.rows[0] && linkedSeat.rows[0].email.toLowerCase() !== input.email.toLowerCase()) {
    if (linkedSeat.rows[0].invitation_id) {
      await revokeTenantInvitation(linkedSeat.rows[0].invitation_id, input.user.tenantId);
    }
    if (linkedSeat.rows[0].user_id) {
      await master.query(
        "UPDATE tenant_memberships SET status = 'suspended' WHERE user_id = $1 AND tenant_id = $2",
        [linkedSeat.rows[0].user_id, input.user.tenantId],
      );
      await master.query(
        "UPDATE auth_sessions SET revoked_at = NOW() WHERE user_id = $1 AND tenant_id = $2 AND revoked_at IS NULL",
        [linkedSeat.rows[0].user_id, input.user.tenantId],
      );
    }
    await master.query(
      "UPDATE tenant_seats SET status = 'disabled', updated_at = NOW() WHERE tenant_id = $1 AND employee_id = $2",
      [input.user.tenantId, input.employeeId],
    );
  }

  const role = input.fields.accessRole || "viewer";
  if (!tenantInvitationRoles.includes(role as TenantInvitationRole)) {
    throw new TenantApiError("Choose a valid workspace role.");
  }
  const stationId = await resolveEmployeeStationId(
    getTenantDatabase(input.user.tenantSlug),
    input.fields.location || "",
  );
  const submittedPermissionMap = input.fields.accessPermissions === undefined
    ? undefined
    : normalizeTenantPermissionMap(JSON.parse(input.fields.accessPermissions));
  const permissionMap = role === "admin"
    ? null
    : submittedPermissionMap
      ?? normalizeTenantPermissionMap(current.rows[0]?.permission_map ?? pending.rows[0]?.permission_map ?? null);
  if (!isAdministrator) {
    if (pending.rows[0] && pending.rows[0].tenant_role === role
      && pending.rows[0].station_id === stationId
      && JSON.stringify(pending.rows[0].permission_map) === JSON.stringify(permissionMap)) return { invited: false, pending: true };
    if (current.rows[0]?.status === "active" && current.rows[0].role === role
      && current.rows[0].station_id === stationId
      && JSON.stringify(current.rows[0].permission_map) === JSON.stringify(permissionMap)) return { invited: false, active: true };
    throw new TenantApiError("Workspace administrator access is required to change platform access.", 403);
  }

  if (pending.rows[0]
    && pending.rows[0].tenant_role === role
    && pending.rows[0].station_id === stationId
    && JSON.stringify(pending.rows[0].permission_map) === JSON.stringify(permissionMap)) {
    return { invited: false, pending: true };
  }
  if (pending.rows[0]) {
    await revokeTenantInvitation(pending.rows[0].id, input.user.tenantId);
  }

  if (current.rows[0]?.status === "active") {
    await withTenantTransaction(master, async (client) => {
      await client.query(
        `UPDATE tenant_memberships
         SET role = $3, station_id = $4,
             station_scope = CASE WHEN $4::UUID IS NULL THEN 'headquarters' ELSE 'station' END,
             permission_map = $5
         WHERE user_id = $1 AND tenant_id = $2`,
        [current.rows[0].id, input.user.tenantId, role, stationId, permissionMap],
      );
      await client.query(
        `INSERT INTO platform_audit_events
           (id, actor_user_id, tenant_id, event_type, entity_type, entity_id, details)
         VALUES ($1, $2, $3, 'tenant.membership.access_updated', 'platform_user', $4, $5::JSONB)`,
        [
          randomUUID(),
          input.user.id,
          input.user.tenantId,
          current.rows[0].id,
          JSON.stringify({ role, stationId, stationScope: stationId ? "station" : "headquarters", permissionMap }),
        ],
      );
    });
    if (!linkedSeat.rows[0]) {
      await master.query(
        `UPDATE tenant_seats SET employee_id = $3
         WHERE id = (
           SELECT id FROM tenant_seats
           WHERE tenant_id = $1 AND LOWER(email) = LOWER($2)
             AND employee_id IS NULL AND status <> 'disabled'
           ORDER BY created_at DESC LIMIT 1
         )`,
        [input.user.tenantId, input.email, input.employeeId],
      );
    }
    const activeSeat = await master.query<{ id: string }>(
      `INSERT INTO tenant_seats
         (id, tenant_id, employee_id, email, user_id, station_id, seat_rate_kes, status)
       SELECT $1, $2, $3, $4, $5, $6, COALESCE(plan.seat_monthly_rate_kes, 500), 'active'
       FROM tenants tenant
       LEFT JOIN tenant_subscriptions subscription ON subscription.tenant_id = tenant.id
       LEFT JOIN platform_plans plan ON plan.id = subscription.plan_id
       ON CONFLICT (tenant_id, employee_id) DO UPDATE SET
         email = EXCLUDED.email, user_id = EXCLUDED.user_id,
         station_id = EXCLUDED.station_id, status = 'active', updated_at = NOW()
       RETURNING id`,
      [randomUUID(), input.user.tenantId, input.employeeId, input.email, current.rows[0].id, stationId],
    );
    const seat = activeSeat.rows[0];
    if (seat) {
      await master.query(
        `INSERT INTO platform_invoices
           (id, tenant_id, seat_id, invoice_key, description, quantity, unit_amount_kes,
            total_amount_kes, period_start, period_end, due_at)
         SELECT $1, $2, $3, 'seat:' || $3::TEXT || ':first-year',
                'First 12 months of platform access', 12, tenant_seats.seat_rate_kes,
                tenant_seats.seat_rate_kes * 12, CURRENT_DATE,
                (CURRENT_DATE + INTERVAL '12 months')::DATE,
                (CURRENT_DATE + INTERVAL '14 days')::DATE
         FROM tenant_seats WHERE id = $3
         ON CONFLICT (invoice_key) DO NOTHING`,
        [randomUUID(), input.user.tenantId, seat.id],
      );
    }
    return { invited: false, active: true };
  }

  const result = await createInvitation({
    email: input.email,
    fullName: input.employeeName,
    type: "tenant_member",
    tenantId: input.user.tenantId,
    tenantRole: role as TenantInvitationRole,
    invitedByUserId: input.user.id,
    stationId,
    stationScope: stationId ? "station" : "headquarters",
    employeeId: input.employeeId,
    permissionMap,
  });
  if (!result.created) throw new TenantApiError("This organization cannot invite platform users.", 409);
  try {
    const tenantName = input.user.tenantName;
    await sendCargoEmail({
      to: input.email,
      subject: `You're invited to ${tenantName} on Cargo360`,
      heading: `Join ${tenantName}`,
      body: `${input.employeeName}, you have been invited to join ${tenantName} as a ${role}. This invitation expires in seven days.`,
      actionLabel: "Accept invitation",
      actionUrl: new URL(`/invite/${result.token}`, getEmailBaseUrl(input.request)).toString(),
    });
  } catch {
    await revokeTenantInvitation(result.invitationId, input.user.tenantId);
    if (result.firstYearInvoiceIssued) {
      await master.query(
        `UPDATE platform_invoices SET status = 'void', updated_at = NOW()
         WHERE seat_id IN (SELECT id FROM tenant_seats WHERE invitation_id = $1)
           AND status = 'due'`,
        [result.invitationId],
      );
    }
    await master.query(
      `UPDATE tenant_seats SET status = 'disabled', updated_at = NOW()
       WHERE invitation_id = $1`,
      [result.invitationId],
    );
    throw new TenantApiError("Invitation email could not be delivered. Check email configuration and try again.", 503);
  }
  return { invited: true };
}
