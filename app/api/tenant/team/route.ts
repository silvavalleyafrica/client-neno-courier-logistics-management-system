import { randomUUID } from "node:crypto";
import { getMasterDatabase } from "@/app/lib/database";
import { getEmailBaseUrl, sendCargoEmail } from "@/app/lib/email";
import {
  createInvitation,
  listTenantTeam,
  revokeTenantInvitation,
  voidUndeliveredTenantInvitation,
  tenantInvitationRoles,
} from "@/app/lib/invitations";
import {
  apiJson,
  readJsonBody,
  requireTenantApiContext,
  withTenantTransaction,
} from "@/app/lib/tenant-api";
import { isSameOriginRequest } from "@/app/lib/request-security";
import { isOrganizationAdministrator } from "@/app/lib/tenant-permissions";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const context = await requireTenantApiContext(request, "workspace:read");
  if (context instanceof Response) return context;
  if (!isOrganizationAdministrator(context.user)) {
    return apiJson({ error: "Organization administrator access is required to manage team access." }, 403);
  }
  try {
    const team = await listTenantTeam(context.user.tenantId);
    if (context.stationAssignment) {
      const membershipScope = await getMasterDatabase().query<{ user_id: string }>(
        `SELECT user_id FROM tenant_memberships
         WHERE tenant_id = $1 AND station_id = $2 AND status = 'active'`,
        [context.user.tenantId, context.stationAssignment.id],
      );
      const scopedIds = new Set(membershipScope.rows.map((row) => row.user_id));
      const scopedStaff = await context.database.query<{ user_id: string }>(
        `SELECT platform_user_id AS user_id FROM station_staff
         WHERE station_id = $1 AND status = 'active'`,
        [context.stationAssignment.id],
      );
      scopedStaff.rows.forEach((row) => scopedIds.add(row.user_id));
      team.members = team.members.filter((member) => scopedIds.has(member.id));
      team.invitations = team.invitations.filter(
        (invitation) => invitation.station_id === context.stationAssignment?.id,
      );
    }
    const assignments = await context.database.query<{
      user_id: string;
      station_id: string;
      station_name: string;
    }>(
      `SELECT staff.platform_user_id AS user_id, station.id AS station_id, station.name AS station_name
       FROM station_staff staff
       JOIN stations station ON station.id = staff.station_id
       WHERE staff.status = 'active'
         AND staff.platform_user_id = ANY($1::UUID[])`,
      [team.members.map((member) => member.id)],
    );
    const assignmentByUser = new Map(
      assignments.rows.map((assignment) => [assignment.user_id, assignment]),
    );
    const membershipStationIds = [...team.members.map((member) => member.station_id),
      ...team.invitations.map((invitation) => invitation.station_id)]
      .filter((stationId): stationId is string => Boolean(stationId));
    const membershipStations = await context.database.query<{ id: string; name: string }>(
      "SELECT id, name FROM stations WHERE id = ANY($1::UUID[])",
      [membershipStationIds],
    );
    const stationNames = new Map(membershipStations.rows.map((station) => [station.id, station.name]));
    return apiJson({
      ...team,
      members: team.members.map((member) => ({
        ...member,
        station_id: member.station_id ?? assignmentByUser.get(member.id)?.station_id ?? null,
        station_name: (member.station_id ? stationNames.get(member.station_id) : null)
          ?? assignmentByUser.get(member.id)?.station_name
          ?? null,
      })),
      invitations: team.invitations.map((invitation) => ({
        ...invitation,
        station_name: invitation.station_id ? stationNames.get(invitation.station_id) ?? null : null,
      })),
    });
  } catch (error) {
    console.error("Cargo360 tenant team could not be loaded:", error);
    return apiJson({ error: "Workspace members could not be loaded." }, 500);
  }
}

export async function PATCH(request: Request) {
  if (!isSameOriginRequest(request)) {
    return apiJson({ error: "A same-origin request is required." }, 403);
  }
  const context = await requireTenantApiContext(request, "workspace:read");
  if (context instanceof Response) return context;
  if (!isOrganizationAdministrator(context.user)) {
    return apiJson({ error: "Organization administrator access is required to assign station staff." }, 403);
  }

  const body = await readJsonBody(request, 5_000);
  if ("error" in body) return body.error;
  const userId = body.value.userId;
  const stationId = body.value.stationId;
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (typeof userId !== "string" || !uuidPattern.test(userId)
    || (stationId !== null && (typeof stationId !== "string" || !uuidPattern.test(stationId)))) {
    return apiJson({ error: "Choose a valid team member and station." }, 400);
  }

  try {
    const member = await getMasterDatabase().query<{ role: string }>(
      `SELECT role
       FROM tenant_memberships
       WHERE user_id = $1 AND tenant_id = $2 AND status = 'active'`,
      [userId, context.user.tenantId],
    );
    if (member.rows[0]?.role !== "station_agent") {
      return apiJson({ error: "Only active station-agent accounts can be assigned to a station." }, 409);
    }

    let stationName: string | null = null;
    if (typeof stationId === "string") {
      const station = await context.database.query<{ name: string }>(
        "SELECT name FROM stations WHERE id = $1 AND status <> 'closed'",
        [stationId],
      );
      stationName = station.rows[0]?.name ?? null;
      if (!stationName) {
        return apiJson({ error: "Choose an open station in this workspace." }, 400);
      }
    }

    const master = getMasterDatabase();
    await withTenantTransaction(master, async (client) => {
      await client.query(
        `UPDATE tenant_memberships
         SET station_id = $3,
             station_scope = CASE WHEN $3::UUID IS NULL THEN NULL ELSE 'station' END
         WHERE user_id = $1 AND tenant_id = $2`,
        [userId, context.user.tenantId, stationId],
      );
      await client.query(
        `INSERT INTO platform_audit_events
           (id, actor_user_id, tenant_id, event_type, entity_type, entity_id, details)
         VALUES ($1, $2, $3, 'tenant.membership.station_assigned', 'platform_user', $4, $5::JSONB)`,
        [
          randomUUID(),
          context.user.id,
          context.user.tenantId,
          userId,
          JSON.stringify({ stationId, stationScope: stationId ? "station" : null }),
        ],
      );
    });
    await withTenantTransaction(context.database, async (client) => {
      await client.query(
        "DELETE FROM station_staff WHERE platform_user_id = $1",
        [userId],
      );
      if (typeof stationId === "string") {
        await client.query(
          `INSERT INTO station_staff (id, station_id, platform_user_id, job_title, status)
           VALUES ($1, $2, $3, 'Station agent', 'active')`,
          [randomUUID(), stationId, userId],
        );
      }
    });

    return apiJson({ success: true, stationId, stationName });
  } catch (error) {
    console.error("Cargo360 station staff assignment could not be saved:", error);
    return apiJson({ error: "Station assignment could not be saved." }, 500);
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return apiJson({ error: "A same-origin request is required." }, 403);
  }
  const context = await requireTenantApiContext(request, "workspace:read");
  if (context instanceof Response) return context;
  if (!isOrganizationAdministrator(context.user)) {
    return apiJson({ error: "Organization administrator access is required to invite team members." }, 403);
  }

  const body = await readJsonBody(request, 10_000);
  if ("error" in body) return body.error;
  const email = body.value.email;
  const fullName = body.value.fullName;
  const tenantRole = body.value.tenantRole;
  if (
    typeof email !== "string"
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    || email.trim().length > 254
    || typeof fullName !== "string"
    || fullName.trim().length < 2
    || fullName.trim().length > 120
    || typeof tenantRole !== "string"
    || !tenantInvitationRoles.includes(tenantRole as (typeof tenantInvitationRoles)[number])
  ) {
    return apiJson({ error: "Enter a valid name, email, and workspace role." }, 400);
  }

  const result = await createInvitation({
    email: email.trim().toLowerCase(),
    fullName: fullName.trim(),
    type: "tenant_member",
    tenantId: context.user.tenantId,
    tenantRole: tenantRole as (typeof tenantInvitationRoles)[number],
    invitedByUserId: context.user.id,
    stationScope: tenantRole === "admin" ? "headquarters" : null,
  });
  if (!result.created) {
    return apiJson({ error: "This organization is not active and cannot invite members." }, 409);
  }

  try {
    const tenantName = (await getMasterDatabase().query<{ name: string }>(
      "SELECT name FROM tenants WHERE id = $1",
      [context.user.tenantId],
    )).rows[0]?.name ?? "your organization";
    await sendCargoEmail({
      to: email.trim().toLowerCase(),
      subject: `You're invited to ${tenantName} on Cargo360`,
      heading: `Join ${tenantName}`,
      body: `${fullName.trim()}, you have been invited to join ${tenantName} as a ${tenantRole}. This invitation expires in seven days.`,
      actionLabel: "Accept invitation",
      actionUrl: new URL(`/invite/${result.token}`, getEmailBaseUrl(request)).toString(),
    });
    return apiJson({ success: true, message: `Invitation sent to ${email.trim()}.` }, 201);
  } catch (error) {
    await revokeTenantInvitation(result.invitationId, context.user.tenantId);
    if (result.firstYearInvoiceIssued) {
      await voidUndeliveredTenantInvitation(result.invitationId, context.user.tenantId);
    }
    console.error("Cargo360 workspace invitation email could not be delivered:", error instanceof Error ? error.message : "Unknown email error");
    return apiJson({ error: "The invitation could not be emailed. Check Resend configuration and try again." }, 503);
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) {
    return apiJson({ error: "A same-origin request is required." }, 403);
  }
  const context = await requireTenantApiContext(request, "workspace:read");
  if (context instanceof Response) return context;
  if (!isOrganizationAdministrator(context.user)) {
    return apiJson({ error: "Organization administrator access is required to revoke invitations." }, 403);
  }
  const body = await readJsonBody(request, 5_000);
  if ("error" in body) return body.error;
  const invitationId = body.value.invitationId;
  if (typeof invitationId !== "string"
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(invitationId)) {
    return apiJson({ error: "Invitation ID is invalid." }, 400);
  }
  try {
    const revoked = await revokeTenantInvitation(invitationId, context.user.tenantId);
    return revoked
      ? apiJson({ success: true })
      : apiJson({ error: "This pending invitation could not be found." }, 404);
  } catch (error) {
    console.error("Cargo360 workspace invitation could not be revoked:", error);
    return apiJson({ error: "Invitation could not be revoked." }, 500);
  }
}
