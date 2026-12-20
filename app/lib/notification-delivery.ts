import "server-only";
import type { Pool } from "pg";
import { sendCargoEmail } from "./email";

type PendingEmailNotification = {
  id: string;
  recipient: string;
  template_key: string;
  payload: Record<string, unknown>;
  attempts: number;
};

function payloadText(payload: Record<string, unknown>, key: string, fallback: string) {
  const value = payload[key];
  return typeof value === "string" ? value : fallback;
}

export async function processTenantEmailNotifications(database: Pool, batchSize = 10) {
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) {
    return { sent: 0, queued: true, reason: "email_not_configured" as const };
  }

  const client = await database.connect();
  let notifications: PendingEmailNotification[];
  try {
    await client.query("BEGIN");
    const result = await client.query<PendingEmailNotification>(
      `SELECT id, recipient, template_key, payload, attempts
       FROM notification_outbox
       WHERE channel = 'email'
         AND attempts < 3
         AND (
           (status = 'pending' AND available_at <= NOW())
           OR (status = 'processing' AND available_at <= NOW())
         )
       ORDER BY created_at
       FOR UPDATE SKIP LOCKED
       LIMIT $1`,
      [batchSize],
    );
    notifications = result.rows;
    if (notifications.length) {
      await client.query(
        `UPDATE notification_outbox
         SET status = 'processing', attempts = attempts + 1,
             available_at = NOW() + INTERVAL '10 minutes'
         WHERE id = ANY($1::UUID[])`,
        [notifications.map((notification) => notification.id)],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  let sent = 0;
  for (const notification of notifications) {
    const attempt = notification.attempts + 1;
    try {
      if (notification.template_key !== "shipment-arrived") {
        throw new Error("Unsupported queued email template.");
      }
      const waybill = payloadText(notification.payload, "waybill", "your shipment");
      const destination = payloadText(notification.payload, "destination", "the destination station");
      const recipientName = payloadText(notification.payload, "recipientName", "there");
      await sendCargoEmail({
        to: notification.recipient,
        subject: `Cargo360: shipment ${waybill} is ready for pickup`,
        heading: "Your shipment has arrived",
        body: `${recipientName}, shipment ${waybill} is ready for collection at ${destination}. Please bring your waybill number when collecting it.`,
      });
      await database.query(
        `UPDATE notification_outbox
         SET status = 'sent', sent_at = NOW(), last_error = NULL
         WHERE id = $1 AND status = 'processing'`,
        [notification.id],
      );
      sent += 1;
    } catch (error) {
      const delayMinutes = attempt === 1 ? 1 : attempt === 2 ? 5 : 0;
      const status = attempt >= 3 ? "failed" : "pending";
      const message = error instanceof Error ? error.message.slice(0, 500) : "Unknown email delivery error.";
      await database.query(
        `UPDATE notification_outbox
         SET status = $2,
             available_at = NOW() + ($3 * INTERVAL '1 minute'),
             last_error = $4
         WHERE id = $1 AND status = 'processing'`,
        [notification.id, status, delayMinutes, message],
      );
      console.error(`Cargo360 shipment email ${notification.id} was not delivered (attempt ${attempt}/3):`, message);
    }
  }
  return { sent, queued: false, reason: null };
}
