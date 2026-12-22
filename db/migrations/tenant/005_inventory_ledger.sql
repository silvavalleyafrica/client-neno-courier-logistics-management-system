CREATE TABLE IF NOT EXISTS inventory_movements (
  id UUID PRIMARY KEY,
  source_record_id TEXT NOT NULL REFERENCES module_records(id) ON DELETE RESTRICT,
  product_id TEXT NOT NULL REFERENCES module_records(id) ON DELETE RESTRICT,
  warehouse_id TEXT NOT NULL REFERENCES module_records(id) ON DELETE RESTRICT,
  movement_type TEXT NOT NULL
    CHECK (movement_type IN ('receipt', 'issuance', 'transfer_out', 'transfer_in', 'adjustment', 'count_adjustment', 'reversal')),
  quantity_delta NUMERIC(14, 3) NOT NULL CHECK (quantity_delta <> 0),
  reverses_movement_id UUID UNIQUE REFERENCES inventory_movements(id) ON DELETE RESTRICT,
  created_by_user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((movement_type = 'reversal') = (reverses_movement_id IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS inventory_movements_source_idx
  ON inventory_movements (source_record_id, created_at);

CREATE INDEX IF NOT EXISTS inventory_movements_stock_idx
  ON inventory_movements (product_id, warehouse_id, created_at);

CREATE TABLE IF NOT EXISTS inventory_stock_balances (
  product_id TEXT NOT NULL REFERENCES module_records(id) ON DELETE RESTRICT,
  warehouse_id TEXT NOT NULL REFERENCES module_records(id) ON DELETE RESTRICT,
  quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (product_id, warehouse_id)
);

WITH receipt_movements AS (
  SELECT
    id AS source_record_id,
    fields->>'productId' AS product_id,
    fields->>'location' AS warehouse_id,
    'receipt'::TEXT AS movement_type,
    CASE
      WHEN fields->>'quantity' ~ '^[0-9]+([.][0-9]{1,3})?$'
      THEN (fields->>'quantity')::NUMERIC
      ELSE 0
    END AS quantity_delta,
    created_by_user_id,
    created_at,
    id || ':receipt:' || (fields->>'location') AS movement_key
  FROM module_records
  WHERE module_key = 'stock-receipts' AND status = 'Received'
),
issuance_movements AS (
  SELECT
    id AS source_record_id,
    fields->>'productId' AS product_id,
    fields->>'location' AS warehouse_id,
    'issuance'::TEXT AS movement_type,
    -CASE
      WHEN fields->>'quantity' ~ '^[0-9]+([.][0-9]{1,3})?$'
      THEN (fields->>'quantity')::NUMERIC
      ELSE 0
    END AS quantity_delta,
    created_by_user_id,
    created_at,
    id || ':issuance:' || (fields->>'location') AS movement_key
  FROM module_records
  WHERE module_key = 'stock-issuance' AND status = 'Issued'
),
transfer_movements AS (
  SELECT
    id AS source_record_id,
    fields->>'productId' AS product_id,
    fields->>'fromWarehouseId' AS warehouse_id,
    'transfer_out'::TEXT AS movement_type,
    -CASE
      WHEN fields->>'quantity' ~ '^[0-9]+([.][0-9]{1,3})?$'
      THEN (fields->>'quantity')::NUMERIC
      ELSE 0
    END AS quantity_delta,
    created_by_user_id,
    created_at,
    id || ':transfer_out:' || (fields->>'fromWarehouseId') AS movement_key
  FROM module_records
  WHERE module_key = 'stock-transfers' AND status IN ('In transit', 'Received')
  UNION ALL
  SELECT
    id AS source_record_id,
    fields->>'productId' AS product_id,
    fields->>'toWarehouseId' AS warehouse_id,
    'transfer_in'::TEXT AS movement_type,
    CASE
      WHEN fields->>'quantity' ~ '^[0-9]+([.][0-9]{1,3})?$'
      THEN (fields->>'quantity')::NUMERIC
      ELSE 0
    END AS quantity_delta,
    created_by_user_id,
    created_at,
    id || ':transfer_in:' || (fields->>'toWarehouseId') AS movement_key
  FROM module_records
  WHERE module_key = 'stock-transfers' AND status = 'Received'
),
adjustment_movements AS (
  SELECT
    id AS source_record_id,
    fields->>'productId' AS product_id,
    fields->>'location' AS warehouse_id,
    'adjustment'::TEXT AS movement_type,
    CASE
      WHEN fields->>'quantity' ~ '^[+-]?[0-9]+([.][0-9]{1,3})?$'
      THEN (fields->>'quantity')::NUMERIC
      ELSE 0
    END AS quantity_delta,
    created_by_user_id,
    created_at,
    id || ':adjustment:' || (fields->>'location') AS movement_key
  FROM module_records
  WHERE module_key = 'stock-adjustments' AND status = 'Posted'
),
backfill AS (
  SELECT * FROM receipt_movements
  UNION ALL
  SELECT * FROM issuance_movements
  UNION ALL
  SELECT * FROM transfer_movements
  UNION ALL
  SELECT * FROM adjustment_movements
)
INSERT INTO inventory_movements (
  id,
  source_record_id,
  product_id,
  warehouse_id,
  movement_type,
  quantity_delta,
  created_by_user_id,
  created_at
)
SELECT
  md5(backfill.movement_key)::UUID,
  backfill.source_record_id,
  backfill.product_id,
  backfill.warehouse_id,
  backfill.movement_type,
  backfill.quantity_delta,
  backfill.created_by_user_id,
  backfill.created_at
FROM backfill
JOIN module_records product
  ON product.id = backfill.product_id AND product.module_key = 'products-and-items'
JOIN module_records warehouse
  ON warehouse.id = backfill.warehouse_id AND warehouse.module_key = 'warehouses'
WHERE backfill.quantity_delta <> 0
  AND backfill.product_id IS NOT NULL
  AND backfill.warehouse_id IS NOT NULL;

INSERT INTO inventory_stock_balances (product_id, warehouse_id, quantity)
SELECT product_id, warehouse_id, SUM(quantity_delta)
FROM inventory_movements
GROUP BY product_id, warehouse_id;
