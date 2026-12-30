-- Prisma-generated cleanup, adjusted to preserve renamed values and database-only constraints.
BEGIN;

-- DropForeignKey
ALTER TABLE "attachment" DROP CONSTRAINT "attachment_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "attachment" DROP CONSTRAINT "attachment_upload_user_id_fkey";

-- DropForeignKey
ALTER TABLE "invoice_delivery" DROP CONSTRAINT "invoice_delivery_user_id_fkey";

-- DropForeignKey
ALTER TABLE "item_tracking" DROP CONSTRAINT "item_tracking_user_id_fkey";

-- DropForeignKey
ALTER TABLE "note" DROP CONSTRAINT "note_model_type_id_fkey";

-- DropForeignKey
ALTER TABLE "note" DROP CONSTRAINT "note_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "note" DROP CONSTRAINT "note_updated_by_id_fkey";

-- DropForeignKey
ALTER TABLE "notes_image" DROP CONSTRAINT "notes_image_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "notes_image" DROP CONSTRAINT "notes_image_organization_id_note_id_fkey";

-- DropForeignKey
ALTER TABLE "notes_image" DROP CONSTRAINT "notes_image_user_id_fkey";

-- DropForeignKey
ALTER TABLE "notification_entry" DROP CONSTRAINT "notification_entry_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "notification_message" DROP CONSTRAINT "notification_message_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "notification_message" DROP CONSTRAINT "notification_message_source_content_type_id_fkey";

-- DropForeignKey
ALTER TABLE "notification_message" DROP CONSTRAINT "notification_message_target_content_type_id_fkey";

-- DropForeignKey
ALTER TABLE "notification_message" DROP CONSTRAINT "notification_message_user_id_fkey";

-- DropForeignKey
ALTER TABLE "owner" DROP CONSTRAINT "owner_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "owner" DROP CONSTRAINT "owner_organization_id_team_id_fkey";

-- DropForeignKey
ALTER TABLE "owner" DROP CONSTRAINT "owner_user_id_fkey";

-- DropForeignKey
ALTER TABLE "parameter" DROP CONSTRAINT "parameter_model_type_id_fkey";

-- DropForeignKey
ALTER TABLE "parameter" DROP CONSTRAINT "parameter_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "parameter" DROP CONSTRAINT "parameter_organization_id_template_id_fkey";

-- DropForeignKey
ALTER TABLE "parameter" DROP CONSTRAINT "parameter_updated_by_id_fkey";

-- DropForeignKey
ALTER TABLE "parameter_template" DROP CONSTRAINT "parameter_template_model_type_id_fkey";

-- DropForeignKey
ALTER TABLE "parameter_template" DROP CONSTRAINT "parameter_template_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "parameter_template" DROP CONSTRAINT "parameter_template_organization_id_selectionlist_id_fkey";

-- DropForeignKey
ALTER TABLE "part" DROP CONSTRAINT "part_creation_user_id_fkey";

-- DropForeignKey
ALTER TABLE "part_category_parameter_template" DROP CONSTRAINT "part_category_parameter_template_organization_id_category__fkey";

-- DropForeignKey
ALTER TABLE "part_category_parameter_template" DROP CONSTRAINT "part_category_parameter_template_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "part_category_parameter_template" DROP CONSTRAINT "part_category_parameter_template_organization_id_template__fkey";

-- DropForeignKey
ALTER TABLE "part_internal_price_break" DROP CONSTRAINT "part_internal_price_break_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "part_internal_price_break" DROP CONSTRAINT "part_internal_price_break_organization_id_part_id_fkey";

-- DropForeignKey
ALTER TABLE "part_sell_price_break" DROP CONSTRAINT "part_sell_price_break_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "part_sell_price_break" DROP CONSTRAINT "part_sell_price_break_organization_id_part_id_fkey";

-- DropForeignKey
ALTER TABLE "part_test_template" DROP CONSTRAINT "part_test_template_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "part_test_template" DROP CONSTRAINT "part_test_template_organization_id_part_id_fkey";

-- DropForeignKey
ALTER TABLE "purchase_order" DROP CONSTRAINT "purchase_order_organization_id_responsible_id_fkey";

-- DropForeignKey
ALTER TABLE "purchase_receipt" DROP CONSTRAINT "purchase_receipt_user_id_fkey";

-- DropForeignKey
ALTER TABLE "selection_list" DROP CONSTRAINT "selection_list_default_id_fkey";

-- DropForeignKey
ALTER TABLE "selection_list" DROP CONSTRAINT "selection_list_default_id_same_org_fkey";

-- DropForeignKey
ALTER TABLE "selection_list" DROP CONSTRAINT "selection_list_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "selection_list_entry" DROP CONSTRAINT "selection_list_entry_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "selection_list_entry" DROP CONSTRAINT "selection_list_entry_organization_id_list_id_fkey";

-- DropForeignKey
ALTER TABLE "stock_item_test_result" DROP CONSTRAINT "stock_item_test_result_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "stock_item_test_result" DROP CONSTRAINT "stock_item_test_result_organization_id_template_id_fkey";

-- DropForeignKey
ALTER TABLE "stock_item_test_result" DROP CONSTRAINT "stock_item_test_result_user_id_fkey";

-- DropForeignKey
ALTER TABLE "tag" DROP CONSTRAINT "tag_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "tagged_item" DROP CONSTRAINT "tagged_item_content_type_id_fkey";

-- DropForeignKey
ALTER TABLE "tagged_item" DROP CONSTRAINT "tagged_item_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "tagged_item" DROP CONSTRAINT "tagged_item_organization_id_tag_id_fkey";

-- DropForeignKey
ALTER TABLE "user_profile" DROP CONSTRAINT "user_profile_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "user_profile" DROP CONSTRAINT "user_profile_primary_team_id_fkey";

-- DropForeignKey
ALTER TABLE "user_profile" DROP CONSTRAINT "user_profile_primary_team_id_same_org_fkey";

-- DropForeignKey
ALTER TABLE "user_profile" DROP CONSTRAINT "user_profile_primary_team_id_user_id_fkey";

-- DropForeignKey
ALTER TABLE "user_profile" DROP CONSTRAINT "user_profile_user_id_fkey";

-- DropForeignKey
ALTER TABLE "webhook_endpoint" DROP CONSTRAINT "webhook_endpoint_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "webhook_endpoint" DROP CONSTRAINT "webhook_endpoint_user_id_fkey";

-- DropForeignKey
ALTER TABLE "webhook_message" DROP CONSTRAINT "webhook_message_endpoint_id_fkey";

-- DropForeignKey
ALTER TABLE "webhook_message" DROP CONSTRAINT "webhook_message_endpoint_id_same_org_fkey";

-- DropForeignKey
ALTER TABLE "webhook_message" DROP CONSTRAINT "webhook_message_organization_id_fkey";

-- DropIndex
DROP INDEX "invoice_delivery_user_id_idx";

-- DropIndex
DROP INDEX "item_tracking_organization_id_branch_id_item_id_date_idx";

-- DropIndex
DROP INDEX "item_tracking_organization_id_item_id_date_idx";

-- DropIndex
DROP INDEX "ledger_owner_contact_id_currency_code_idx";

-- DropIndex
DROP INDEX "part_creation_user_id_idx";

-- DropIndex
DROP INDEX "purchase_order_responsible_id_idx";

-- DropIndex
DROP INDEX "purchase_receipt_user_id_idx";

-- AlterTable
ALTER TABLE "build" DROP COLUMN "currency_code";
ALTER TABLE "build" ADD CONSTRAINT "build_price_snapshot_check"
  CHECK (("unit_price" IS NULL) = ("total_price" IS NULL));

-- AlterTable
ALTER TABLE "finance_transaction" DROP COLUMN "currency_code";

-- AlterTable
ALTER TABLE "invoice" DROP COLUMN "currency_code";

-- AlterTable
ALTER TABLE "invoice_delivery" RENAME COLUMN "user_id" TO "created_by_id";

-- AlterTable
ALTER TABLE "item_tracking" RENAME COLUMN "date" TO "created_at";
ALTER TABLE "item_tracking" RENAME COLUMN "user_id" TO "created_by_id";

-- AlterTable
ALTER TABLE "ledger" DROP COLUMN "currency_code";
CREATE UNIQUE INDEX "ledger_current_owner_key"
  ON "ledger"("owner_contact_id") WHERE "kind" = 'current';
CREATE UNIQUE INDEX "ledger_technical_owner_key"
  ON "ledger"("owner_organization_id", "kind")
  WHERE "kind" IN ('income', 'expense', 'purchase', 'deposit_paid', 'deposit_held', 'legacy');

-- AlterTable
ALTER TABLE "part" DROP COLUMN "default_expiry";
ALTER TABLE "part" RENAME COLUMN "creation_date" TO "created_at";
ALTER TABLE "part" RENAME COLUMN "creation_user_id" TO "created_by_id";
-- Legacy date-only values are UTC midnight; missing dates use the cutover time.
ALTER TABLE "part"
  ALTER COLUMN "created_at" TYPE TIMESTAMPTZ(6)
    USING COALESCE("created_at"::timestamp AT TIME ZONE 'UTC', CURRENT_TIMESTAMP),
  ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP,
  ALTER COLUMN "created_at" SET NOT NULL;

-- AlterTable
ALTER TABLE "part_category" DROP COLUMN "default_keywords",
DROP COLUMN "icon",
DROP COLUMN "structural";

-- AlterTable
ALTER TABLE "pos_device_z_report" DROP COLUMN "currency_code";

-- AlterTable
ALTER TABLE "purchase_order" DROP COLUMN "responsible_id";
ALTER TABLE "purchase_order" RENAME COLUMN "creation_date" TO "created_at";
ALTER TABLE "purchase_order"
  ALTER COLUMN "created_at" TYPE TIMESTAMPTZ(6)
    USING COALESCE("created_at"::timestamp AT TIME ZONE 'UTC', CURRENT_TIMESTAMP),
  ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP,
  ALTER COLUMN "created_at" SET NOT NULL;

-- AlterTable
ALTER TABLE "purchase_order_extra_line" DROP COLUMN "currency_code";

-- AlterTable
ALTER TABLE "purchase_order_line_item" DROP COLUMN "currency_code";

-- AlterTable
ALTER TABLE "purchase_receipt" DROP COLUMN "currency_code";
ALTER TABLE "purchase_receipt" RENAME COLUMN "user_id" TO "created_by_id";

CREATE OR REPLACE FUNCTION "purchase_receipt_guard"() RETURNS TRIGGER AS $$
DECLARE origin "purchase_receipt"%ROWTYPE;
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
        AND NEW."reversal_of_id" IS NOT DISTINCT FROM OLD."reversal_of_id"
        AND NEW."created_at" = OLD."created_at"
      ) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'purchase receipts are immutable';
  END IF;

  IF NEW."reversal_of_id" IS NOT NULL THEN
    SELECT * INTO origin FROM "purchase_receipt" WHERE "id" = NEW."reversal_of_id";
    IF NOT FOUND THEN
      RAISE EXCEPTION 'receipt reversal target does not exist';
    END IF;
    IF origin."legacy_baseline" THEN
      RAISE EXCEPTION 'a legacy receipt baseline cannot be reversed';
    END IF;
    IF origin."reversal_of_id" IS NOT NULL THEN
      RAISE EXCEPTION 'a receipt reversal cannot itself be reversed';
    END IF;
    IF origin."organization_id" <> NEW."organization_id"
      OR origin."order_id" <> NEW."order_id"
      OR origin."line_id" <> NEW."line_id"
      OR origin."branch_id" <> NEW."branch_id" THEN
      RAISE EXCEPTION 'a receipt reversal must target the same order line and branch';
    END IF;
    IF NEW."quantity" <> -origin."quantity"
      OR NEW."stock_quantity" IS DISTINCT FROM -origin."stock_quantity" THEN
      RAISE EXCEPTION 'a receipt reversal must negate the original quantity';
    END IF;
    IF NEW."unit_code" IS DISTINCT FROM origin."unit_code"
      OR NEW."pack_quantity_native" IS DISTINCT FROM origin."pack_quantity_native"
      OR NEW."purchase_price" IS DISTINCT FROM origin."purchase_price"
      OR NEW."discount" IS DISTINCT FROM origin."discount"
      OR NEW."item_id" IS DISTINCT FROM origin."item_id"
      OR NEW."item_uuid" IS DISTINCT FROM origin."item_uuid"
      OR NEW."legacy_baseline" THEN
      RAISE EXCEPTION 'a receipt reversal must repeat the original snapshots';
    END IF;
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

-- AlterTable
ALTER TABLE "purchase_reservation" DROP COLUMN "currency_code";

-- AlterTable
ALTER TABLE "recipe" DROP COLUMN "price_currency_code";
ALTER TABLE "recipe" RENAME COLUMN "selling_price" TO "price";
ALTER TABLE "recipe" RENAME CONSTRAINT "recipe_selling_price_check" TO "recipe_price_check";
ALTER TABLE "recipe" ADD CONSTRAINT "recipe_sellable_price_check"
  CHECK (NOT "sellable" OR "price" IS NOT NULL);

-- DropTable
DROP TABLE "attachment";

-- DropTable
DROP TABLE "model_type";

-- DropTable
DROP TABLE "note";

-- DropTable
DROP TABLE "notes_image";

-- DropTable
DROP TABLE "notification_entry";

-- DropTable
DROP TABLE "notification_message";

-- DropTable
DROP TABLE "owner";

-- DropTable
DROP TABLE "parameter";

-- DropTable
DROP TABLE "parameter_template";

-- DropTable
DROP TABLE "part_category_parameter_template";

-- DropTable
DROP TABLE "part_internal_price_break";

-- DropTable
DROP TABLE "part_sell_price_break";

-- DropTable
DROP TABLE "part_test_template";

-- DropTable
DROP TABLE "selection_list";

-- DropTable
DROP TABLE "selection_list_entry";

-- DropTable
DROP TABLE "stock_item_test_result";

-- DropTable
DROP TABLE "system_preference";

-- DropTable
DROP TABLE "tag";

-- DropTable
DROP TABLE "tagged_item";

-- DropTable
DROP TABLE "user_profile";

-- DropTable
DROP TABLE "webhook_endpoint";

-- DropTable
DROP TABLE "webhook_message";

-- CreateIndex
CREATE INDEX "invoice_delivery_created_by_id_idx" ON "invoice_delivery"("created_by_id");

-- CreateIndex
CREATE INDEX "item_tracking_organization_id_item_id_created_at_idx" ON "item_tracking"("organization_id", "item_id", "created_at");

-- CreateIndex
CREATE INDEX "item_tracking_organization_id_branch_id_item_id_created_at_idx" ON "item_tracking"("organization_id", "branch_id", "item_id", "created_at");

-- CreateIndex
CREATE INDEX "ledger_owner_contact_id_idx" ON "ledger"("owner_contact_id");

-- CreateIndex
CREATE INDEX "part_created_by_id_idx" ON "part"("created_by_id");

-- CreateIndex
CREATE INDEX "purchase_receipt_created_by_id_idx" ON "purchase_receipt"("created_by_id");

-- CreateIndex
CREATE INDEX "supplier_contact_id_idx" ON "supplier"("contact_id");

-- CreateIndex
CREATE INDEX "supplier_current_ledger_id_idx" ON "supplier"("current_ledger_id");

-- RenameForeignKey
ALTER TABLE "purchase_reservation" RENAME CONSTRAINT "purchase_reservation_organization_id_purchase_order_fkey" TO "purchase_reservation_organization_id_purchase_order_id_fkey";

-- AddForeignKey
ALTER TABLE "part" ADD CONSTRAINT "part_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "item_tracking" ADD CONSTRAINT "item_tracking_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "purchase_receipt" ADD CONSTRAINT "purchase_receipt_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "invoice_delivery" ADD CONSTRAINT "invoice_delivery_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- RenameIndex
ALTER INDEX "finance_transaction_organization_request_key_key" RENAME TO "finance_transaction_organization_id_request_key_key";

COMMIT;
