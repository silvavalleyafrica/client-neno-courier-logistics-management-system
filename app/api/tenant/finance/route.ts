import { randomUUID } from "node:crypto";
import {
  apiJson,
  handleApiError,
  optionalText,
  readJsonBody,
  requireTenantApiContext,
  TenantApiError,
  positiveAmount,
  requiredText,
  withTenantTransaction,
} from "@/app/lib/tenant-api";

function parseDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new TenantApiError("Enter a valid transaction date.");
  }
  const result = new Date(`${value}T12:00:00+03:00`);
  if (Number.isNaN(result.getTime()) || result.toISOString().slice(0, 10) !== value) {
    throw new TenantApiError("Enter a valid transaction date.");
  }
  return result;
}

export async function POST(request: Request) {
  const context = await requireTenantApiContext(request, "finance:write");
  if (context instanceof Response) return context;

  const body = await readJsonBody(request);
  if (body.error) return body.error;
  const input = body.value;

  try {
    const entryType = input.type === "Income" ? "income" : input.type === "Expense" ? "expense" : null;
    if (!entryType) throw new TenantApiError("Choose income or expense.");
    const categoryName = requiredText(input.category, "Finance category", 100);
    const amount = positiveAmount(input.amount, "Amount");
    const stationName = requiredText(input.station, "Station", 120);
    const reference = optionalText(input.reference, 120);
    const description = requiredText(input.description, "Description", 1000);
    const occurredAt = parseDate(input.date);

    const created = await withTenantTransaction(context.database, async (client) => {
      const category = await client.query<{ id: string }>(
        `SELECT id FROM finance_categories
         WHERE category_name = $1 AND entry_type = $2 AND is_active = TRUE`,
        [categoryName, entryType],
      );
      if (!category.rows[0]) {
        throw new TenantApiError("That category is not configured for this transaction type.");
      }

      let stationId: string | null = null;
      if (stationName !== "Network-wide") {
        const station = await client.query<{ id: string }>(
          "SELECT id FROM stations WHERE name = $1 AND status <> 'closed'",
          [stationName],
        );
        if (!station.rows[0]) throw new TenantApiError("Choose an open configured station.");
        stationId = station.rows[0].id;
      }
      if (context.stationAssignment
        && (stationId !== context.stationAssignment.id || stationName !== context.stationAssignment.name)) {
        throw new TenantApiError("Station-assigned accounts can only record finance for their assigned station.", 403);
      }

      const id = randomUUID();
      await client.query(
        `INSERT INTO financial_entries (
           id, entry_type, category_id, amount_kes, station_id,
           reference, description, occurred_at, recorded_by_user_id
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          id,
          entryType,
          category.rows[0].id,
          amount,
          stationId,
          reference,
          description,
          occurredAt,
          context.user.id,
        ],
      );
      return { id };
    });

    return apiJson(created, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
