import "server-only";
import { randomUUID } from "node:crypto";
import { getMasterDatabase } from "./database";
import type {
  SupportCategory,
  SupportPriority,
  SupportStatus,
} from "../data/support";

export { supportCategories, supportPriorities, supportStatuses } from "../data/support";
export type { SupportCategory, SupportPriority, SupportStatus } from "../data/support";

export async function createSupportTicket(input: {
  tenantId: string;
  userId: string;
  subject: string;
  category: SupportCategory;
  message: string;
}) {
  const client = await getMasterDatabase().connect();
  const ticketId = randomUUID();
  try {
    await client.query("BEGIN");
    const tenant = await client.query<{ status: string }>(
      `SELECT status FROM tenants WHERE id = $1 FOR SHARE`,
      [input.tenantId],
    );
    if (tenant.rows[0]?.status !== "active") {
      await client.query("ROLLBACK");
      return null;
    }
    await client.query(
      `INSERT INTO platform_support_tickets
         (id, tenant_id, requester_user_id, subject, category)
       VALUES ($1, $2, $3, $4, $5)`,
      [ticketId, input.tenantId, input.userId, input.subject, input.category],
    );
    await client.query(
      `INSERT INTO platform_support_messages (id, ticket_id, author_user_id, message)
       VALUES ($1, $2, $3, $4)`,
      [randomUUID(), ticketId, input.userId, input.message],
    );
    await client.query(
      `INSERT INTO platform_audit_events
         (id, actor_user_id, tenant_id, event_type, entity_type, entity_id)
       VALUES ($1, $2, $3, 'support.ticket.created', 'support_ticket', $4)`,
      [randomUUID(), input.userId, input.tenantId, ticketId],
    );
    await client.query("COMMIT");
    return { id: ticketId, ...input };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function listTenantSupportTickets(tenantId: string) {
  const result = await getMasterDatabase().query(
    `SELECT
       ticket.id,
       ticket.subject,
       ticket.category,
       ticket.priority,
       ticket.status,
       ticket.created_at,
       ticket.updated_at,
       (SELECT message FROM platform_support_messages
        WHERE ticket_id = ticket.id AND is_internal = FALSE
        ORDER BY created_at DESC LIMIT 1) AS latest_message
     FROM platform_support_tickets ticket
     WHERE ticket.tenant_id = $1
     ORDER BY ticket.updated_at DESC
     LIMIT 100`,
    [tenantId],
  );
  return result.rows;
}

export async function getTenantSupportTicket(ticketId: string, tenantId: string) {
  const result = await getMasterDatabase().query(
    `SELECT
       ticket.id, ticket.subject, ticket.category, ticket.priority, ticket.status,
       ticket.created_at, ticket.updated_at
     FROM platform_support_tickets ticket
     WHERE ticket.id = $1 AND ticket.tenant_id = $2`,
    [ticketId, tenantId],
  );
  if (!result.rows[0]) return null;
  const messages = await getMasterDatabase().query(
    `SELECT message.id, message.message, message.created_at,
            author.full_name AS author_name, author.system_role
     FROM platform_support_messages message
     JOIN platform_users author ON author.id = message.author_user_id
     WHERE message.ticket_id = $1 AND message.is_internal = FALSE
     ORDER BY message.created_at`,
    [ticketId],
  );
  return { ...result.rows[0], messages: messages.rows };
}

export async function addTenantSupportReply(input: {
  ticketId: string;
  tenantId: string;
  userId: string;
  message: string;
}) {
  const client = await getMasterDatabase().connect();
  try {
    await client.query("BEGIN");
    const ticket = await client.query<{ status: SupportStatus }>(
      `SELECT status FROM platform_support_tickets
       WHERE id = $1 AND tenant_id = $2
       FOR UPDATE`,
      [input.ticketId, input.tenantId],
    );
    if (!ticket.rows[0]) {
      await client.query("ROLLBACK");
      return false;
    }
    if (ticket.rows[0].status === "closed") {
      await client.query("ROLLBACK");
      return "closed" as const;
    }
    await client.query(
      `INSERT INTO platform_support_messages (id, ticket_id, author_user_id, message)
       VALUES ($1, $2, $3, $4)`,
      [randomUUID(), input.ticketId, input.userId, input.message],
    );
    await client.query(
      `UPDATE platform_support_tickets
       SET status = CASE WHEN status IN ('resolved', 'awaiting_customer') THEN 'open' ELSE status END,
           updated_at = NOW()
       WHERE id = $1`,
      [input.ticketId],
    );
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function listPlatformSupportTickets(status?: SupportStatus) {
  const result = await getMasterDatabase().query(
    `SELECT
       ticket.id,
       ticket.subject,
       ticket.category,
       ticket.priority,
       ticket.status,
       ticket.created_at,
       ticket.updated_at,
       tenant.id AS tenant_id,
       tenant.name AS tenant_name,
       tenant.public_id::TEXT AS tenant_public_id,
       requester.id AS requester_id,
       requester.full_name AS requester_name,
       requester.email AS requester_email,
       assignee.full_name AS assignee_name,
       (SELECT LEFT(message, 180) FROM platform_support_messages
        WHERE ticket_id = ticket.id AND is_internal = FALSE
        ORDER BY created_at DESC LIMIT 1) AS latest_message
     FROM platform_support_tickets ticket
     JOIN tenants tenant ON tenant.id = ticket.tenant_id
     JOIN platform_users requester ON requester.id = ticket.requester_user_id
     LEFT JOIN platform_users assignee ON assignee.id = ticket.assigned_to_user_id
     WHERE ($1::TEXT IS NULL OR ticket.status = $1)
     ORDER BY
       CASE ticket.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
       ticket.updated_at DESC
     LIMIT 250`,
    [status ?? null],
  );
  return result.rows;
}

export async function getPlatformSupportTicket(ticketId: string) {
  const result = await getMasterDatabase().query(
    `SELECT
       ticket.id,
       ticket.subject,
       ticket.category,
       ticket.priority,
       ticket.status,
       ticket.created_at,
       ticket.updated_at,
       ticket.assigned_to_user_id,
       tenant.name AS tenant_name,
       tenant.public_id::TEXT AS tenant_public_id,
       requester.full_name AS requester_name,
       requester.email AS requester_email,
       assignee.full_name AS assignee_name
     FROM platform_support_tickets ticket
     JOIN tenants tenant ON tenant.id = ticket.tenant_id
     JOIN platform_users requester ON requester.id = ticket.requester_user_id
     LEFT JOIN platform_users assignee ON assignee.id = ticket.assigned_to_user_id
     WHERE ticket.id = $1`,
    [ticketId],
  );
  if (!result.rows[0]) return null;
  const messages = await getMasterDatabase().query(
    `SELECT message.id, message.message, message.is_internal, message.created_at,
            author.full_name AS author_name, author.system_role
     FROM platform_support_messages message
     JOIN platform_users author ON author.id = message.author_user_id
     WHERE message.ticket_id = $1
     ORDER BY message.created_at`,
    [ticketId],
  );
  return { ...result.rows[0], messages: messages.rows };
}

export async function listSupportAgents() {
  const result = await getMasterDatabase().query(
    `SELECT id, full_name, email, system_role
     FROM platform_users
     WHERE status = 'active' AND system_role IN ('super_admin', 'platform_support')
     ORDER BY CASE system_role WHEN 'super_admin' THEN 0 ELSE 1 END, full_name`,
  );
  return result.rows;
}

export async function updatePlatformSupportTicket(input: {
  ticketId: string;
  actorId: string;
  status?: SupportStatus;
  priority?: SupportPriority;
  assigneeId?: string | null;
  message?: string;
  internal?: boolean;
}) {
  const client = await getMasterDatabase().connect();
  try {
    await client.query("BEGIN");
    const ticketResult = await client.query<{
      tenant_id: string;
      requester_user_id: string;
      subject: string;
      requester_email: string;
      tenant_name: string;
      tenant_public_id: string;
    }>(
      `SELECT ticket.tenant_id, ticket.requester_user_id, ticket.subject,
              requester.email AS requester_email, tenant.name AS tenant_name,
              tenant.public_id::TEXT AS tenant_public_id
       FROM platform_support_tickets ticket
       JOIN platform_users requester ON requester.id = ticket.requester_user_id
       JOIN tenants tenant ON tenant.id = ticket.tenant_id
       WHERE ticket.id = $1
       FOR UPDATE OF ticket`,
      [input.ticketId],
    );
    const ticket = ticketResult.rows[0];
    if (!ticket) {
      await client.query("ROLLBACK");
      return null;
    }

    if (input.assigneeId) {
      const assignee = await client.query(
        `SELECT 1 FROM platform_users
         WHERE id = $1 AND status = 'active'
           AND system_role IN ('super_admin', 'platform_support')`,
        [input.assigneeId],
      );
      if (!assignee.rowCount) {
        await client.query("ROLLBACK");
        return "invalid_assignee" as const;
      }
    }
    const status = input.status ?? (input.message && !input.internal ? "awaiting_customer" : null);
    await client.query(
      `UPDATE platform_support_tickets
       SET status = COALESCE($2, status),
           priority = COALESCE($3, priority),
           assigned_to_user_id = CASE WHEN $4::BOOLEAN THEN $5::UUID ELSE assigned_to_user_id END,
           updated_at = NOW()
       WHERE id = $1`,
      [input.ticketId, status, input.priority ?? null, input.assigneeId !== undefined, input.assigneeId ?? null],
    );
    if (input.message) {
      await client.query(
        `INSERT INTO platform_support_messages
           (id, ticket_id, author_user_id, message, is_internal)
         VALUES ($1, $2, $3, $4, $5)`,
        [randomUUID(), input.ticketId, input.actorId, input.message, input.internal ?? false],
      );
    }
    await client.query(
      `INSERT INTO platform_audit_events
         (id, actor_user_id, tenant_id, event_type, entity_type, entity_id, details)
       VALUES ($1, $2, $3, 'support.ticket.updated', 'support_ticket', $4, $5::JSONB)`,
      [
        randomUUID(),
        input.actorId,
        ticket.tenant_id,
        input.ticketId,
        JSON.stringify({ status: input.status, priority: input.priority, assignedTo: input.assigneeId, replied: Boolean(input.message) }),
      ],
    );
    await client.query("COMMIT");
    return {
      ticketId: input.ticketId,
      requesterId: ticket.requester_user_id,
      requesterEmail: ticket.requester_email,
      subject: ticket.subject,
      tenantName: ticket.tenant_name,
      tenantPublicId: ticket.tenant_public_id,
      publicReply: Boolean(input.message && !input.internal),
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
