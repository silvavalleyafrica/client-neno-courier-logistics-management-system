import { randomUUID } from "node:crypto";
import { getMasterDatabase } from "@/app/lib/database";
import { apiJson, readJsonBody } from "@/app/lib/tenant-api";
import { getCurrentUser } from "@/app/lib/auth";
import { isSameOriginRequest } from "@/app/lib/request-security";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return apiJson({ error: "Authentication required." }, 401);
  if (user.systemRole !== "super_admin") return apiJson({ error: "Platform administrator access is required." }, 403);
  if (!isSameOriginRequest(request)) return apiJson({ error: "A same-origin request is required." }, 403);
  try {
    const result = await getMasterDatabase().query(
      `SELECT invoice.id, invoice.tenant_id, tenant.name AS tenant_name,
              invoice.invoice_key, invoice.description, invoice.quantity,
              invoice.unit_amount_kes, invoice.total_amount_kes, invoice.period_start,
              invoice.period_end, invoice.due_at, invoice.status, invoice.created_at,
              COALESCE(SUM(payment.amount_kes), 0)::TEXT AS paid_amount_kes,
              STRING_AGG(payment.reference, ', ' ORDER BY payment.recorded_at) AS payment_references
       FROM platform_invoices invoice
       JOIN tenants tenant ON tenant.id = invoice.tenant_id
       LEFT JOIN platform_invoice_payments payment ON payment.invoice_id = invoice.id
       GROUP BY invoice.id, tenant.name
       ORDER BY invoice.due_at DESC LIMIT 500`,
    );
    return apiJson({ invoices: result.rows });
  } catch (error) {
    console.error("Platform invoices could not be loaded:", error instanceof Error ? error.name : "Unknown error");
    return apiJson({ error: "Invoices could not be loaded." }, 500);
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return apiJson({ error: "A same-origin request is required." }, 403);
  const user = await getCurrentUser();
  if (!user) return apiJson({ error: "Authentication required." }, 401);
  if (user.systemRole !== "super_admin") return apiJson({ error: "Platform administrator access is required." }, 403);
  const body = await readJsonBody(request, 20_000);
  if ("error" in body) return body.error;
  const input = body.value;
  const database = getMasterDatabase();

  try {
    if (input.action === "save_plan") {
      const key = typeof input.planKey === "string" ? input.planKey.trim().toLowerCase() : "";
      const name = typeof input.name === "string" ? input.name.trim() : "";
      const monthly = Number(input.monthlyPriceKes);
      const seatRate = Number(input.seatMonthlyRateKes ?? 500);
      const limits = input.limits && typeof input.limits === "object" && !Array.isArray(input.limits)
        ? input.limits
        : {};
      if (!/^[a-z0-9][a-z0-9_-]{1,39}$/.test(key) || !name || name.length > 100
        || !Number.isFinite(monthly) || monthly < 0
        || !Number.isFinite(seatRate) || seatRate < 0
        || JSON.stringify(limits).length > 5000
        || (input.active !== undefined && typeof input.active !== "boolean")) {
        return apiJson({ error: "Enter a valid plan name, key, monthly price, seat rate and limits." }, 400);
      }
      const planId = typeof input.id === "string" && /^[0-9a-f-]{36}$/i.test(input.id) ? input.id : randomUUID();
      const result = await database.query(
        `INSERT INTO platform_plans
           (id, plan_key, name, monthly_price_kes, seat_monthly_rate_kes, limits, is_active)
         VALUES ($1, $2, $3, $4, $5, $6::JSONB, $7)
         ON CONFLICT (plan_key) DO UPDATE SET
           name = EXCLUDED.name, monthly_price_kes = EXCLUDED.monthly_price_kes,
           seat_monthly_rate_kes = EXCLUDED.seat_monthly_rate_kes,
           limits = EXCLUDED.limits, is_active = EXCLUDED.is_active
         RETURNING id, plan_key`,
        [planId, key, name, monthly, seatRate, JSON.stringify(limits), input.active !== false],
      );
      await database.query(
        `INSERT INTO platform_audit_events
           (id, actor_user_id, event_type, entity_type, entity_id, details)
         VALUES ($1, $2, 'billing.plan.saved', 'platform_plan', $3, $4::JSONB)`,
        [randomUUID(), user.id, result.rows[0].id, JSON.stringify({ planKey: key, monthlyPriceKes: monthly, seatMonthlyRateKes: seatRate })],
      );
      return apiJson({ success: true, plan: result.rows[0] });
    }

    if (input.action === "record_payment") {
      const invoiceId = typeof input.invoiceId === "string" ? input.invoiceId : "";
      const amount = Number(input.amountKes);
      const reference = typeof input.reference === "string" ? input.reference.trim() : "";
      const notes = typeof input.notes === "string" ? input.notes.trim().slice(0, 1000) : "";
      if (!/^[0-9a-f-]{36}$/i.test(invoiceId) || !Number.isFinite(amount) || amount <= 0
        || !reference || reference.length > 120) {
        return apiJson({ error: "Enter a valid payment amount and reference." }, 400);
      }
      const client = await database.connect();
      try {
        await client.query("BEGIN");
        const invoice = await client.query<{ total_amount_kes: string; status: string; tenant_id: string }>(
          `SELECT total_amount_kes, status, tenant_id
           FROM platform_invoices WHERE id = $1 FOR UPDATE`,
          [invoiceId],
        );
        const row = invoice.rows[0];
        const paid = row ? await client.query<{ amount: string }>(
          "SELECT COALESCE(SUM(amount_kes), 0)::TEXT AS amount FROM platform_invoice_payments WHERE invoice_id = $1",
          [invoiceId],
        ) : { rows: [{ amount: "0" }] };
        const remaining = row ? Number(row.total_amount_kes) - Number(paid.rows[0]?.amount ?? 0) : 0;
        if (!row || row.status !== "due" || amount > remaining + 0.0001) {
          await client.query("ROLLBACK");
          return apiJson({ error: "Payment exceeds the outstanding invoice balance or the invoice is no longer due." }, 409);
        }
        await client.query(
          `INSERT INTO platform_invoice_payments
             (id, invoice_id, amount_kes, reference, notes, recorded_by_user_id)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [randomUUID(), invoiceId, amount, reference, notes, user.id],
        );
        const fullyPaid = amount >= remaining - 0.0001;
        if (fullyPaid) {
          await client.query(
            "UPDATE platform_invoices SET status = 'paid', updated_at = NOW() WHERE id = $1",
            [invoiceId],
          );
        }
        await client.query(
          `INSERT INTO platform_audit_events
             (id, actor_user_id, tenant_id, event_type, entity_type, entity_id, details)
           VALUES ($1, $2, $3, 'billing.payment.recorded', 'platform_invoice', $4, $5::JSONB)`,
          [randomUUID(), user.id, row.tenant_id, invoiceId, JSON.stringify({ amountKes: amount, reference, fullyPaid })],
        );
        await client.query("COMMIT");
        return apiJson({ success: true, paid: fullyPaid });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }

    if (input.action === "generate_monthly") {
      const periods = await database.query<{
        tenant_id: string;
        seat_id: string;
        seat_rate_kes: string;
        period_start: Date;
      }>(
        `SELECT seat.tenant_id, seat.id AS seat_id, seat.seat_rate_kes,
                period.period_start::DATE AS period_start
         FROM tenant_seats seat
         CROSS JOIN LATERAL generate_series(
           seat.first_year_ends_at::DATE, CURRENT_DATE, INTERVAL '1 month'
         ) AS period(period_start)
         WHERE seat.status IN ('active', 'invited')
           AND period.period_start <= CURRENT_DATE
         ORDER BY seat.id, period.period_start`,
      );
      let generatedCount = 0;
      for (const period of periods.rows) {
        const start = new Date(period.period_start).toISOString().slice(0, 10);
        const inserted = await database.query(
          `INSERT INTO platform_invoices
             (id, tenant_id, seat_id, invoice_key, description, quantity, unit_amount_kes,
              total_amount_kes, period_start, period_end, due_at)
           VALUES ($1, $2, $3, $4, 'Monthly platform access seat', 1, $5, $5,
                   $6::DATE, ($6::DATE + INTERVAL '1 month')::DATE,
                   ($6::DATE + INTERVAL '14 days')::DATE)
           ON CONFLICT (invoice_key) DO NOTHING`,
          [randomUUID(), period.tenant_id, period.seat_id, `seat:${period.seat_id}:monthly:${start}`, period.seat_rate_kes, start],
        );
        generatedCount += inserted.rowCount ?? 0;
      }
      await database.query(
        `INSERT INTO platform_audit_events
           (id, actor_user_id, event_type, entity_type, details)
         VALUES ($1, $2, 'billing.monthly_invoices.generated', 'platform_invoice', $3::JSONB)`,
        [randomUUID(), user.id, JSON.stringify({ count: generatedCount })],
      );
      return apiJson({ success: true, generated: generatedCount });
    }
    return apiJson({ error: "Unknown billing action." }, 400);
  } catch (error) {
    console.error("Platform billing action failed:", error instanceof Error ? error.name : "Unknown error");
    return apiJson({ error: "Billing changes could not be saved." }, 500);
  }
}
