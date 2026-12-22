import type { PoolClient } from "pg";
import { moduleByTitle } from "../data/module-catalog";
import { requiredText, TenantApiError } from "./tenant-api";

const inventoryModuleTitles = new Set([
  "Stock Receipts",
  "Stock Issuance",
  "Stock Transfers",
  "Stock Adjustments",
  "Stock Counts",
]);

type StockMovement = {
  productId: string;
  warehouseId: string;
  movementType: string;
  quantityDelta: number;
};

type ActiveStockMovement = StockMovement & { id: string };

type StockKey = {
  productId: string;
  warehouseId: string;
};

export function isInventoryMovementModule(title: string | undefined) {
  return title ? inventoryModuleTitles.has(title) : false;
}

function moduleKey(title: string) {
  const key = moduleByTitle.get(title)?.key;
  if (!key) throw new Error(`Missing ${title} module configuration.`);
  return key;
}

function quantity(value: string | undefined, label: string, allowZero = false) {
  const parsed = Number(value);
  if (
    !Number.isFinite(parsed)
    || parsed < 0
    || (!allowZero && parsed === 0)
    || parsed > 99999999999
    || Math.abs(parsed * 1000 - Math.round(parsed * 1000)) > 0.00001
  ) {
    throw new TenantApiError(`${label} must be ${allowZero ? "zero or a positive" : "a positive"} quantity with at most three decimal places.`);
  }
  return Math.round(parsed * 1000) / 1000;
}

function signedQuantity(value: string | undefined, label: string) {
  const parsed = Number(value);
  if (
    !Number.isFinite(parsed)
    || parsed === 0
    || Math.abs(parsed) > 99999999999
    || Math.abs(parsed * 1000 - Math.round(parsed * 1000)) > 0.00001
  ) {
    throw new TenantApiError(`${label} must be a non-zero quantity with at most three decimal places.`);
  }
  return Math.round(parsed * 1000) / 1000;
}

async function validateInventoryRecord(
  client: PoolClient,
  id: string,
  title: "Products & Items" | "Warehouses",
  label: string,
) {
  const result = await client.query<{ id: string; name: string }>(
    `SELECT id, name
     FROM module_records
     WHERE id = $1 AND module_key = $2
     FOR KEY SHARE`,
    [id, moduleKey(title)],
  );
  if (!result.rows[0]) {
    throw new TenantApiError(`Select a valid ${label}.`);
  }
  return result.rows[0];
}

function stockKey(productId: string, warehouseId: string) {
  return `${productId}:${warehouseId}`;
}

function roundQuantity(value: number) {
  return Math.round(value * 1000) / 1000;
}

export async function synchronizeInventoryStock(
  client: PoolClient,
  record: {
    id: string;
    moduleTitle: string;
    status: string;
    fields: Record<string, string>;
    actorUserId: string;
  },
) {
  if (!isInventoryMovementModule(record.moduleTitle)) return;
  const lockedRecord = await client.query(
    "SELECT id FROM module_records WHERE id = $1 FOR UPDATE",
    [record.id],
  );
  if (!lockedRecord.rows[0]) {
    throw new TenantApiError("Inventory record was not found.", 404);
  }

  const fields = record.fields;
  const product = await validateInventoryRecord(
    client,
    requiredText(fields.productId, "Product / item", 100),
    "Products & Items",
    "product / item",
  );
  const quantityValue = fields.quantity;
  const desired: StockMovement[] = [];
  let countWarehouse: { id: string; name: string } | null = null;
  let countedQuantity: number | null = null;
  const warehouseById = new Map<string, string>();

  async function addMovement(
    warehouseId: string,
    movementType: string,
    quantityDelta: number,
  ) {
    const warehouse = await validateInventoryRecord(
      client,
      warehouseId,
      "Warehouses",
      "warehouse",
    );
    warehouseById.set(warehouse.id, warehouse.name);
    desired.push({
      productId: product.id,
      warehouseId: warehouse.id,
      movementType,
      quantityDelta: roundQuantity(quantityDelta),
    });
  }

  const statusOptions: Record<string, string[]> = {
    "Stock Receipts": ["Received", "Inspection required", "Rejected"],
    "Stock Issuance": ["Requested", "Approved", "Issued", "Cancelled"],
    "Stock Transfers": ["Draft", "In transit", "Received", "Cancelled"],
    "Stock Adjustments": ["Pending approval", "Approved", "Rejected", "Posted"],
    "Stock Counts": ["Scheduled", "In progress", "Submitted", "Reconciled"],
  };
  if (!statusOptions[record.moduleTitle]?.includes(record.status)) {
    throw new TenantApiError(`Choose a valid ${record.moduleTitle.toLowerCase()} status.`);
  }

  if (record.moduleTitle === "Stock Counts") {
    const warehouseId = requiredText(fields.location, "Warehouse", 100);
    countWarehouse = await validateInventoryRecord(
      client,
      warehouseId,
      "Warehouses",
      "warehouse",
    );
    warehouseById.set(countWarehouse.id, countWarehouse.name);
    countedQuantity = quantity(fields.countedQuantity, "Quantity counted", true);
  } else if (record.moduleTitle === "Stock Transfers") {
    const transferQuantity = quantity(quantityValue, "Quantity transferred");
    const fromWarehouseId = requiredText(fields.fromWarehouseId, "From warehouse", 100);
    const toWarehouseId = requiredText(fields.toWarehouseId, "To warehouse", 100);
    if (fromWarehouseId === toWarehouseId) {
      throw new TenantApiError("Choose different source and destination warehouses.");
    }
    if (record.status === "In transit" || record.status === "Received") {
      await addMovement(fromWarehouseId, "transfer_out", -transferQuantity);
    }
    if (record.status === "Received") {
      await addMovement(toWarehouseId, "transfer_in", transferQuantity);
    } else {
      await validateInventoryRecord(
        client,
        toWarehouseId,
        "Warehouses",
        "destination warehouse",
      );
    }
  } else {
    const warehouseId = requiredText(fields.location, "Warehouse", 100);
    if (record.moduleTitle === "Stock Receipts") {
      const received = quantity(quantityValue, "Quantity received");
      if (record.status === "Received") await addMovement(warehouseId, "receipt", received);
      else await validateInventoryRecord(client, warehouseId, "Warehouses", "warehouse");
    } else if (record.moduleTitle === "Stock Issuance") {
      const issued = quantity(quantityValue, "Quantity issued");
      if (record.status === "Issued") await addMovement(warehouseId, "issuance", -issued);
      else await validateInventoryRecord(client, warehouseId, "Warehouses", "warehouse");
    } else if (record.moduleTitle === "Stock Adjustments") {
      const adjustment = signedQuantity(quantityValue, "Quantity adjustment");
      if (record.status === "Posted") await addMovement(warehouseId, "adjustment", adjustment);
      else await validateInventoryRecord(client, warehouseId, "Warehouses", "warehouse");
    }
  }

  const activeResult = await client.query<{
    id: string;
    product_id: string;
    warehouse_id: string;
    movement_type: string;
    quantity_delta: string;
  }>(
    `SELECT movement.id,
            movement.product_id,
            movement.warehouse_id,
            movement.movement_type,
            movement.quantity_delta
     FROM inventory_movements movement
     WHERE movement.source_record_id = $1
       AND NOT EXISTS (
         SELECT 1
         FROM inventory_movements reversal
         WHERE reversal.reverses_movement_id = movement.id
       )
     ORDER BY movement.created_at, movement.id
     FOR UPDATE OF movement`,
    [record.id],
  );
  const active: ActiveStockMovement[] = activeResult.rows.map((movement) => ({
    id: movement.id,
    productId: movement.product_id,
    warehouseId: movement.warehouse_id,
    movementType: movement.movement_type,
    quantityDelta: Number(movement.quantity_delta),
  }));
  const keys = new Map<string, StockKey>();
  for (const movement of [...active, ...desired]) {
    keys.set(stockKey(movement.productId, movement.warehouseId), {
      productId: movement.productId,
      warehouseId: movement.warehouseId,
    });
  }
  if (countWarehouse) {
    keys.set(stockKey(product.id, countWarehouse.id), {
      productId: product.id,
      warehouseId: countWarehouse.id,
    });
  }

  const balances = new Map<string, number>();
  for (const [key, stock] of Array.from(keys.entries()).sort(([left], [right]) => left.localeCompare(right))) {
    await client.query(
      `INSERT INTO inventory_stock_balances (product_id, warehouse_id, quantity)
       VALUES ($1, $2, 0)
       ON CONFLICT (product_id, warehouse_id) DO NOTHING`,
      [stock.productId, stock.warehouseId],
    );
    const balance = await client.query<{ quantity: string }>(
      `SELECT quantity
       FROM inventory_stock_balances
       WHERE product_id = $1 AND warehouse_id = $2
       FOR UPDATE`,
      [stock.productId, stock.warehouseId],
    );
    balances.set(key, Number(balance.rows[0].quantity));
  }

  const oldTotals = new Map<string, number>();
  for (const movement of active) {
    const key = stockKey(movement.productId, movement.warehouseId);
    oldTotals.set(key, (oldTotals.get(key) ?? 0) + movement.quantityDelta);
  }

  if (record.moduleTitle === "Stock Counts" && record.status === "Reconciled") {
    const warehouseId = countWarehouse?.id;
    if (!warehouseId || countedQuantity === null) {
      throw new TenantApiError("A product, warehouse and counted quantity are required to reconcile a count.");
    }
    const key = stockKey(product.id, warehouseId);
    const bookQuantity = roundQuantity((balances.get(key) ?? 0) - (oldTotals.get(key) ?? 0));
    const variance = roundQuantity(countedQuantity - bookQuantity);
    if (variance !== 0) {
      desired.push({
        productId: product.id,
        warehouseId,
        movementType: "count_adjustment",
        quantityDelta: variance,
      });
    }
  }

  const remainingDesired = [...desired];
  const unmatchedActive: ActiveStockMovement[] = [];
  for (const movement of active) {
    const matchIndex = remainingDesired.findIndex((candidate) =>
      candidate.productId === movement.productId
      && candidate.warehouseId === movement.warehouseId
      && candidate.movementType === movement.movementType
      && roundQuantity(candidate.quantityDelta) === roundQuantity(movement.quantityDelta),
    );
    if (matchIndex >= 0) remainingDesired.splice(matchIndex, 1);
    else unmatchedActive.push(movement);
  }

  const finalDeltas = new Map<string, number>();
  for (const movement of unmatchedActive) {
    const key = stockKey(movement.productId, movement.warehouseId);
    finalDeltas.set(key, (finalDeltas.get(key) ?? 0) - movement.quantityDelta);
  }
  for (const movement of remainingDesired) {
    const key = stockKey(movement.productId, movement.warehouseId);
    finalDeltas.set(key, (finalDeltas.get(key) ?? 0) + movement.quantityDelta);
  }

  const finalBalances = new Map<string, number>();
  for (const [key, stock] of keys) {
    const result = roundQuantity((balances.get(key) ?? 0) + (finalDeltas.get(key) ?? 0));
    if (result < 0) {
      const warehouseName = warehouseById.get(stock.warehouseId) ?? "the selected warehouse";
      throw new TenantApiError(
        `${product.name} would have ${result} units in ${warehouseName}. Stock cannot be negative.`,
        409,
      );
    }
    finalBalances.set(key, result);
  }

  for (const movement of unmatchedActive) {
    await client.query(
      `INSERT INTO inventory_movements (
         id, source_record_id, product_id, warehouse_id, movement_type,
         quantity_delta, reverses_movement_id, created_by_user_id
       ) VALUES (gen_random_uuid(), $1, $2, $3, 'reversal', $4, $5, $6)`,
      [
        record.id,
        movement.productId,
        movement.warehouseId,
        -movement.quantityDelta,
        movement.id,
        record.actorUserId,
      ],
    );
  }

  for (const movement of remainingDesired) {
    await client.query(
      `INSERT INTO inventory_movements (
         id, source_record_id, product_id, warehouse_id, movement_type,
         quantity_delta, created_by_user_id
       ) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6)`,
      [
        record.id,
        movement.productId,
        movement.warehouseId,
        movement.movementType,
        movement.quantityDelta,
        record.actorUserId,
      ],
    );
  }

  for (const [key, stock] of keys) {
    await client.query(
      `UPDATE inventory_stock_balances
       SET quantity = $3, updated_at = NOW()
       WHERE product_id = $1 AND warehouse_id = $2`,
      [stock.productId, stock.warehouseId, finalBalances.get(key)],
    );
  }
}

