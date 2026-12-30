BEGIN;

LOCK TABLE "purchase_receipt", "finance_transaction", "item_tracking" IN ACCESS EXCLUSIVE MODE;

-- A database with this history must be reconciled or reset deliberately;
-- deleting only the old events would silently change balances and provenance.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "purchase_receipt" WHERE "reversal_of_id" IS NOT NULL)
     OR EXISTS (SELECT 1 FROM "finance_transaction" WHERE "kind" = 90)
     OR EXISTS (
       SELECT 1 FROM "item_tracking"
       WHERE "tracking_type" = 71 OR "deltas"->>'kind' = 'sale-batch-reversal'
     ) THEN
    RAISE EXCEPTION 'Existing reversal history requires reconciliation or a development database reset';
  END IF;
END;
$$;

DROP TRIGGER "purchase_receipt_reversal_closed" ON "purchase_receipt";
DROP FUNCTION "reject_new_purchase_receipt_reversal"();

ALTER TABLE "purchase_receipt"
  DROP CONSTRAINT "purchase_receipt_reversal_of_id_fkey",
  DROP CONSTRAINT "purchase_receipt_direction_check",
  DROP CONSTRAINT "purchase_receipt_legacy_check";
DROP INDEX "purchase_receipt_reversal_of_id_key";
ALTER TABLE "purchase_receipt"
  DROP COLUMN "reversal_of_id",
  ADD CONSTRAINT "purchase_receipt_direction_check"
    CHECK ("quantity" > 0 AND ("stock_quantity" IS NULL OR "stock_quantity" > 0)),
  ADD CONSTRAINT "purchase_receipt_legacy_check" CHECK (
    ("legacy_baseline" AND "stock_quantity" IS NULL)
    OR (NOT "legacy_baseline" AND "stock_quantity" IS NOT NULL
        AND "discount" IS NOT NULL AND "occurred_at" IS NOT NULL AND "request_key" IS NOT NULL)
  );

CREATE OR REPLACE FUNCTION "purchase_receipt_guard"() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'purchase receipts are immutable and cannot be deleted';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Only FK maintenance from item/user deletion may clear the live links.
    IF (
        (NEW."item_id" IS NOT DISTINCT FROM OLD."item_id"
          OR (OLD."item_id" IS NOT NULL AND NEW."item_id" IS NULL))
        AND (NEW."created_by_id" IS NOT DISTINCT FROM OLD."created_by_id"
          OR (OLD."created_by_id" IS NOT NULL AND NEW."created_by_id" IS NULL))
        AND NEW."organization_id" = OLD."organization_id"
        AND NEW."id" = OLD."id"
        AND NEW."uuid" = OLD."uuid"
        AND NEW."order_id" = OLD."order_id"
        AND NEW."line_id" = OLD."line_id"
        AND NEW."branch_id" = OLD."branch_id"
        AND NEW."item_uuid" IS NOT DISTINCT FROM OLD."item_uuid"
        AND NEW."quantity" = OLD."quantity"
        AND NEW."stock_quantity" IS NOT DISTINCT FROM OLD."stock_quantity"
        AND NEW."unit_code" IS NOT DISTINCT FROM OLD."unit_code"
        AND NEW."pack_quantity_native" IS NOT DISTINCT FROM OLD."pack_quantity_native"
        AND NEW."purchase_price" IS NOT DISTINCT FROM OLD."purchase_price"
        AND NEW."discount" IS NOT DISTINCT FROM OLD."discount"
        AND NEW."notes" IS NOT DISTINCT FROM OLD."notes"
        AND NEW."occurred_at" IS NOT DISTINCT FROM OLD."occurred_at"
        AND NEW."request_key" IS NOT DISTINCT FROM OLD."request_key"
        AND NEW."legacy_baseline" = OLD."legacy_baseline"
        AND NEW."created_at" = OLD."created_at"
      ) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'purchase receipts are immutable';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM "purchase_order_line_item" l
    WHERE l."organization_id" = NEW."organization_id"
      AND l."id" = NEW."line_id"
      AND l."order_id" = NEW."order_id"
  ) THEN
    RAISE EXCEPTION 'a receipt line must belong to its purchase order';
  END IF;
  IF NEW."item_id" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "part" p
    WHERE p."id" = NEW."item_id" AND p."organization_id" = NEW."organization_id"
  ) THEN
    RAISE EXCEPTION 'a receipt item must belong to the same company';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

ALTER TABLE "finance_transaction"
  DROP CONSTRAINT "finance_transaction_reversal_of_id_fkey",
  DROP CONSTRAINT "finance_transaction_reversal_check",
  DROP CONSTRAINT "finance_transaction_reversal_self_check",
  DROP CONSTRAINT "finance_transaction_kind_check";
DROP INDEX "finance_transaction_reversal_of_id_key";
ALTER TABLE "finance_transaction"
  DROP COLUMN "reversal_of_id",
  ADD CONSTRAINT "finance_transaction_kind_check"
    CHECK ("kind" IN (20, 30, 40, 50, 60, 61, 62, 63, 64, 65, 70));

COMMIT;
