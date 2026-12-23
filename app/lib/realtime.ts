import { randomUUID } from "node:crypto";
import type { Pool } from "pg";

type RealtimeEventBase = {
  eventId: string;
  occurredAt: string;
  stationId: string | null;
};

export type TenantRealtimeEvent =
  | (RealtimeEventBase & {
      type: "notification.created";
      notificationType: "arrival" | "delay" | "delivery";
      title: string;
      detail: string;
      waybill: string;
    })
  | (RealtimeEventBase & {
      type: "payment.updated";
      paymentKind: "customer" | "supplier";
      reference: string;
      amountKes: number;
      status: string;
      invoiceReference: string;
    });

type TenantRealtimePublisher = (
  tenantId: string,
  event: TenantRealtimeEvent,
) => void;

let tenantRealtimePublisher: TenantRealtimePublisher | null = null;

export function configureTenantRealtimePublisher(
  publisher: TenantRealtimePublisher,
) {
  tenantRealtimePublisher = publisher;
}

function safeText(value: unknown, maximum: number) {
  return typeof value === "string"
    ? value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, maximum)
    : "";
}

function safeStationId(value: unknown): string | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  return typeof value === "string"
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    ? value
    : undefined;
}

export function publishTenantNotification(input: {
  tenantId: string;
  stationId: string | null;
  notificationType: "arrival" | "delay" | "delivery";
  title: string;
  detail: string;
  waybill: string;
}) {
  const stationId = safeStationId(input.stationId);
  const title = safeText(input.title, 180);
  const detail = safeText(input.detail, 500);
  const waybill = safeText(input.waybill, 80);
  if (!input.tenantId || stationId === undefined || !title || !detail || !waybill) return;
  tenantRealtimePublisher?.(input.tenantId, {
    type: "notification.created",
    eventId: randomUUID(),
    occurredAt: new Date().toISOString(),
    stationId,
    notificationType: input.notificationType,
    title,
    detail,
    waybill,
  });
}

export async function publishTenantPayment(input: {
  tenantId: string;
  database: Pool;
  stationName: string;
  paymentKind: "customer" | "supplier";
  reference: string;
  amountKes: number;
  status: string;
  invoiceReference?: string;
}) {
  const stationName = safeText(input.stationName, 160);
  let stationId: string | null = null;
  if (stationName && !["hq", "headquarters", "headquarters / hq", "network-wide"].includes(stationName.toLowerCase())) {
    const station = await input.database.query<{ id: string }>(
      `SELECT id FROM stations
       WHERE id::TEXT = $1 OR LOWER(name) = LOWER($1)
       ORDER BY CASE WHEN id::TEXT = $1 THEN 0 ELSE 1 END
       LIMIT 1`,
      [stationName],
    );
    if (!station.rows[0]) return;
    stationId = station.rows[0].id;
  }
  const reference = safeText(input.reference, 120);
  const status = safeText(input.status, 80);
  const invoiceReference = safeText(input.invoiceReference, 120);
  if (!input.tenantId || !reference || !status
    || !Number.isFinite(input.amountKes) || input.amountKes <= 0) return;
  const validStationId = safeStationId(stationId);
  if (validStationId === undefined) return;
  tenantRealtimePublisher?.(input.tenantId, {
    type: "payment.updated",
    eventId: randomUUID(),
    occurredAt: new Date().toISOString(),
    stationId: validStationId,
    paymentKind: input.paymentKind,
    reference,
    amountKes: Math.round(input.amountKes * 100) / 100,
    status,
    invoiceReference,
  });
}
