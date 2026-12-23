import { getMasterDatabase } from "@/app/lib/database";
import { getEmailBaseUrl, sendCargoEmail } from "@/app/lib/email";
import { createInvitation, revokeTenantInvitation, voidUndeliveredTenantInvitation } from "@/app/lib/invitations";
import {
  apiJson,
  requireTenantApiContext,
} from "@/app/lib/tenant-api";
import { moduleByTitle } from "@/app/data/module-catalog";
import { resolveEmployeeStationId } from "@/app/lib/tenant-employees";

export async function POST(
  request: Request,
  context: { params: Promise<{ employeeId: string }> },
) {
  const apiContext = await requireTenantApiContext(request, "modules:write");
  if (apiContext instanceof Response) return apiContext;

  const { employeeId } = await context.params;
  const employeeModuleKey = moduleByTitle.get("Employees")?.key;
  if (!employeeModuleKey) {
    return apiJson({ error: "The Employees workspace is not configured." }, 500);
  }

  try {
    const employeeResult = await apiContext.database.query<{
      name: string;
      status: string;
      fields: Record<string, string>;
    }>(
      `SELECT name, status, fields
       FROM module_records
       WHERE id = $1 AND module_key = $2`,
      [employeeId, employeeModuleKey],
    );
    const employee = employeeResult.rows[0];
    if (!employee) return apiJson({ error: "Employee record was not found." }, 404);
    if (employee.status.toLowerCase() !== "active"
      || employee.fields.department?.trim().toLowerCase() !== "driver") {
      return apiJson({ error: "Only active employees in the Driver department can be invited as drivers." }, 409);
    }
    if (employee.fields.platformAccess !== "true" || employee.fields.accessRole !== "driver") {
      return apiJson({ error: "Enable Platform access and assign the Driver workspace role on this employee profile before sending an invitation." }, 409);
    }

    const email = employee.fields.email?.trim().toLowerCase();
    const phone = employee.fields.phone?.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !phone) {
      return apiJson({ error: "Add a valid work email and phone number to the employee record before inviting them." }, 409);
    }

    const existingMember = await getMasterDatabase().query<{ role: string }>(
      `SELECT membership.role
       FROM tenant_memberships membership
       JOIN platform_users user_account ON user_account.id = membership.user_id
       WHERE membership.tenant_id = $1
         AND membership.status = 'active'
         AND LOWER(user_account.email) = $2`,
      [apiContext.user.tenantId, email],
    );
    if (existingMember.rows[0]) {
      return apiJson({
        error: existingMember.rows[0].role === "driver"
          ? "This employee already has active Driver access."
          : "This email already belongs to an active workspace member. Update their access from Team & access.",
      }, 409);
    }

    const stationId = await resolveEmployeeStationId(
      apiContext.database,
      employee.fields.location || "",
    );
    if (apiContext.stationAssignment && stationId !== apiContext.stationAssignment.id) {
      return apiJson({ error: "Station-scoped accounts can only invite employees assigned to their station." }, 403);
    }

    const invitation = await createInvitation({
      email,
      fullName: employee.name,
      type: "tenant_member",
      tenantId: apiContext.user.tenantId,
      tenantRole: "driver",
      invitedByUserId: apiContext.user.id,
      stationId,
      stationScope: stationId ? "station" : "headquarters",
      employeeId,
    });
    if (!invitation.created) {
      return apiJson({ error: "This organization is not active and cannot invite members." }, 409);
    }

    try {
      const tenantName = (await getMasterDatabase().query<{ name: string }>(
        "SELECT name FROM tenants WHERE id = $1",
        [apiContext.user.tenantId],
      )).rows[0]?.name;
      if (!tenantName) throw new Error("Organization name was not found.");
      await sendCargoEmail({
        to: email,
        subject: `You're invited to drive for ${tenantName}`,
        heading: `Join ${tenantName} as a driver`,
        body: `${employee.name}, you have been invited to access the ${tenantName} driver workspace. This invitation expires in seven days.`,
        actionLabel: "Accept driver invitation",
        actionUrl: new URL(`/invite/${invitation.token}`, getEmailBaseUrl(request)).toString(),
      });
    } catch (error) {
      await revokeTenantInvitation(invitation.invitationId, apiContext.user.tenantId);
      if (invitation.firstYearInvoiceIssued) {
        await voidUndeliveredTenantInvitation(invitation.invitationId, apiContext.user.tenantId);
      }
      console.error("Cargo360 driver invitation email could not be delivered:", error instanceof Error ? error.message : "Unknown email error");
      return apiJson({ error: "The driver invitation could not be emailed. Check email configuration and try again." }, 503);
    }

    return apiJson({ message: `Driver invitation sent to ${email}.` }, 201);
  } catch (error) {
    console.error("Cargo360 HR driver invitation could not be created:", error);
    return apiJson({ error: "Driver invitation could not be created." }, 500);
  }
}
