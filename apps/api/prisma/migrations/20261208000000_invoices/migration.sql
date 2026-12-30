-- Invoices: additive forward migration after 20261207000000_personnel.
--
-- Creates the three invoice tables and extends the existing finance model
-- without changing any recorded row:
--   * `invoice` is one internal document (purchase, sale, purchase return or
--     sale return). Drafts are editable; posting freezes the supplier legal
--     snapshot and every amount, and a posted invoice is never edited. The
--     number is unique per company.
--   * `invoice_line` stores the exact server-computed line amounts. The item
--     reference is nullable so a deleted catalog row keeps the posted name
--     snapshot and history stays readable.
--   * `invoice_delivery` is one immutable delivery event, inserted in the same
--     transaction as the branch-stock change, unique per company, request key
--     and line so a retried request never moves stock twice.
--
-- Finance extensions:
--   * `ledger` gains the internal `deposit_paid` (asset) and `deposit_held`
--     (liability) kinds. They are created only by invoice posting, so the
--     technical-account uniqueness index now covers them; no existing account
--     changes kind.
--   * `finance_transaction` gains `invoice_id` plus kind 61 purchase invoice,
--     62 sale invoice, 63 purchase return, 64 sale return and 65 deposit
--     offset. The kind/invoice check keeps invoice provenance mandatory for
--     exactly those kinds. Existing kinds and reversal semantics are
--     unchanged.
--   * A partial unique index allows at most one posted purchase invoice per
--     purchase order, so a linked order can never post a second payable.
--
-- Prisma does not wrap a PostgreSQL migration in a transaction, so this file
-- is one explicit BEGIN/COMMIT block. This document does not record the
-- migration as applied to any database; deploy it in a maintenance window with
-- a verified backup and the API writers stopped.

BEGIN;

-- ------------------------------------------------------------------ tables

CREATE TABLE "invoice" (
  "id" SERIAL NOT NULL,
  "uuid" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" TEXT NOT NULL,
  "supplier_id" INTEGER NOT NULL,
  "purchase_order_id" INTEGER,
  "number" VARCHAR(64) NOT NULL,
  "kind" INTEGER NOT NULL,
  "document_type" INTEGER NOT NULL,
  "status" INTEGER NOT NULL DEFAULT 10,
  "date" DATE NOT NULL,
  "due_date" DATE,
  "currency_code" VARCHAR(3) NOT NULL,
  "notes" VARCHAR(500) NOT NULL DEFAULT '',
  "discount_type" INTEGER NOT NULL DEFAULT 0,
  "discount_percent" DECIMAL(5, 2),
  "discount_amount" DECIMAL(19, 6),
  "subtotal" DECIMAL(19, 6) NOT NULL DEFAULT 0,
  "discount_total" DECIMAL(19, 6) NOT NULL DEFAULT 0,
  "vat_total" DECIMAL(19, 6) NOT NULL DEFAULT 0,
  "total" DECIMAL(19, 6) NOT NULL DEFAULT 0,
  "deposit_offset" DECIMAL(19, 6) NOT NULL DEFAULT 0,
  "payable_total" DECIMAL(19, 6) NOT NULL DEFAULT 0,
  "supplier_name" VARCHAR(100) NOT NULL DEFAULT '',
  "supplier_tax_id" VARCHAR(50) NOT NULL DEFAULT '',
  "supplier_line1" VARCHAR(50) NOT NULL DEFAULT '',
  "supplier_line2" VARCHAR(50) NOT NULL DEFAULT '',
  "supplier_postal_code" VARCHAR(10) NOT NULL DEFAULT '',
  "supplier_postal_city" VARCHAR(50) NOT NULL DEFAULT '',
  "supplier_province" VARCHAR(50) NOT NULL DEFAULT '',
  "supplier_country" VARCHAR(50) NOT NULL DEFAULT '',
  "request_key" VARCHAR(100),
  "version" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  "created_by_id" TEXT,

  CONSTRAINT "invoice_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "invoice_kind_check" CHECK ("kind" IN (10, 20, 30, 40)),
  CONSTRAINT "invoice_document_type_check"
    CHECK ("document_type" IN (10, 20, 30)),
  CONSTRAINT "invoice_status_check" CHECK ("status" IN (10, 20, 30)),
  CONSTRAINT "invoice_currency_code_check"
    CHECK ("currency_code" ~ '^[A-Z]{3}$'),
  CONSTRAINT "invoice_version_check" CHECK ("version" >= 0),
  CONSTRAINT "invoice_discount_type_check"
    CHECK ("discount_type" IN (0, 10, 20)),
  CONSTRAINT "invoice_discount_value_check"
    CHECK (
      ("discount_type" = 10) = ("discount_percent" IS NOT NULL)
      AND ("discount_type" = 20) = ("discount_amount" IS NOT NULL)
    ),
  CONSTRAINT "invoice_discount_percent_check"
    CHECK (
      "discount_percent" IS NULL
      OR ("discount_percent" >= 0 AND "discount_percent" <= 100)
    ),
  CONSTRAINT "invoice_amounts_check"
    CHECK (
      "subtotal" >= 0
      AND "discount_total" >= 0
      AND "vat_total" >= 0
      AND "total" >= 0
      AND "deposit_offset" >= 0
      AND "payable_total" >= 0
    ),
  CONSTRAINT "invoice_discount_total_check"
    CHECK ("discount_total" <= "subtotal"),
  CONSTRAINT "invoice_payable_check"
    CHECK ("payable_total" = "total" - "deposit_offset"),
  -- The purchase-order bridge only exists for a purchase invoice.
  CONSTRAINT "invoice_purchase_order_kind_check"
    CHECK ("purchase_order_id" IS NULL OR "kind" = 10)
);

CREATE TABLE "invoice_line" (
  "id" SERIAL NOT NULL,
  "uuid" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" TEXT NOT NULL,
  "invoice_id" INTEGER NOT NULL,
  "position" INTEGER NOT NULL,
  "kind" INTEGER NOT NULL,
  "item_id" INTEGER,
  "item_name" VARCHAR(100),
  "description" VARCHAR(500) NOT NULL DEFAULT '',
  "quantity" DECIMAL(15, 5) NOT NULL,
  "unit_price" DECIMAL(19, 6) NOT NULL,
  "vat_rate" DECIMAL(5, 2) NOT NULL,
  "subtotal" DECIMAL(19, 6) NOT NULL,
  "discount_total" DECIMAL(19, 6) NOT NULL,
  "vat_total" DECIMAL(19, 6) NOT NULL,
  "total" DECIMAL(19, 6) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "invoice_line_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "invoice_line_kind_check" CHECK ("kind" IN (10, 20)),
  CONSTRAINT "invoice_line_position_check" CHECK ("position" > 0),
  CONSTRAINT "invoice_line_quantity_check" CHECK ("quantity" > 0),
  CONSTRAINT "invoice_line_vat_rate_check"
    CHECK ("vat_rate" >= 0 AND "vat_rate" <= 100),
  CONSTRAINT "invoice_line_amounts_check"
    CHECK (
      "unit_price" >= 0
      AND "subtotal" >= 0
      AND "discount_total" >= 0
      AND "vat_total" >= 0
      AND "total" >= 0
    ),
  CONSTRAINT "invoice_line_discount_total_check"
    CHECK ("discount_total" <= "subtotal")
);

CREATE TABLE "invoice_delivery" (
  "id" SERIAL NOT NULL,
  "uuid" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" TEXT NOT NULL,
  "invoice_id" INTEGER NOT NULL,
  "line_id" INTEGER NOT NULL,
  "branch_id" INTEGER NOT NULL,
  "item_id" INTEGER,
  "item_uuid" UUID,
  "quantity" DECIMAL(15, 5) NOT NULL,
  "unit_code" VARCHAR(20),
  "user_id" TEXT,
  "request_key" VARCHAR(100) NOT NULL,
  "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "invoice_delivery_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "invoice_delivery_quantity_check" CHECK ("quantity" > 0)
);

-- --------------------------------------------------------------- indexes

CREATE UNIQUE INDEX "invoice_uuid_key" ON "invoice"("uuid");
CREATE UNIQUE INDEX "invoice_organization_id_id_key"
  ON "invoice"("organization_id", "id");
CREATE UNIQUE INDEX "invoice_organization_id_number_key"
  ON "invoice"("organization_id", "number");
CREATE UNIQUE INDEX "invoice_organization_id_request_key_key"
  ON "invoice"("organization_id", "request_key");
CREATE INDEX "invoice_organization_id_status_date_id_idx"
  ON "invoice"("organization_id", "status", "date", "id");
CREATE INDEX "invoice_organization_id_kind_status_id_idx"
  ON "invoice"("organization_id", "kind", "status", "id");
CREATE INDEX "invoice_supplier_id_idx" ON "invoice"("supplier_id");
CREATE INDEX "invoice_purchase_order_id_idx"
  ON "invoice"("purchase_order_id");
CREATE INDEX "invoice_created_by_id_idx" ON "invoice"("created_by_id");

-- One posted purchase invoice per purchase order.
CREATE UNIQUE INDEX "invoice_posted_purchase_order_key"
  ON "invoice"("organization_id", "purchase_order_id")
  WHERE "status" = 20 AND "kind" = 10 AND "purchase_order_id" IS NOT NULL;

CREATE UNIQUE INDEX "invoice_line_uuid_key" ON "invoice_line"("uuid");
CREATE UNIQUE INDEX "invoice_line_organization_id_id_key"
  ON "invoice_line"("organization_id", "id");
CREATE INDEX "invoice_line_invoice_id_position_idx"
  ON "invoice_line"("invoice_id", "position");
CREATE INDEX "invoice_line_item_id_idx" ON "invoice_line"("item_id");

CREATE UNIQUE INDEX "invoice_delivery_uuid_key" ON "invoice_delivery"("uuid");
CREATE UNIQUE INDEX "invoice_delivery_organization_id_id_key"
  ON "invoice_delivery"("organization_id", "id");
CREATE UNIQUE INDEX "invoice_delivery_organization_id_request_key_line_id_key"
  ON "invoice_delivery"("organization_id", "request_key", "line_id");
CREATE INDEX "invoice_delivery_organization_id_invoice_id_id_idx"
  ON "invoice_delivery"("organization_id", "invoice_id", "id");
CREATE INDEX "invoice_delivery_line_id_idx" ON "invoice_delivery"("line_id");
CREATE INDEX "invoice_delivery_item_id_idx" ON "invoice_delivery"("item_id");
CREATE INDEX "invoice_delivery_branch_id_idx"
  ON "invoice_delivery"("branch_id");
CREATE INDEX "invoice_delivery_user_id_idx" ON "invoice_delivery"("user_id");

-- ---------------------------------------------------------- foreign keys

ALTER TABLE "invoice"
  ADD CONSTRAINT "invoice_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organization"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "invoice_organization_id_supplier_id_fkey"
    FOREIGN KEY ("organization_id", "supplier_id")
    REFERENCES "supplier"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "invoice_organization_id_purchase_order_id_fkey"
    FOREIGN KEY ("organization_id", "purchase_order_id")
    REFERENCES "purchase_order"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "invoice_created_by_id_fkey"
    FOREIGN KEY ("created_by_id") REFERENCES "user"("id")
    ON DELETE SET NULL ON UPDATE NO ACTION;

ALTER TABLE "invoice_line"
  ADD CONSTRAINT "invoice_line_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organization"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "invoice_line_organization_id_invoice_id_fkey"
    FOREIGN KEY ("organization_id", "invoice_id")
    REFERENCES "invoice"("organization_id", "id")
    ON DELETE CASCADE ON UPDATE NO ACTION,
  ADD CONSTRAINT "invoice_line_item_id_fkey"
    FOREIGN KEY ("item_id") REFERENCES "part"("id")
    ON DELETE SET NULL ON UPDATE NO ACTION;

ALTER TABLE "invoice_delivery"
  ADD CONSTRAINT "invoice_delivery_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organization"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "invoice_delivery_organization_id_invoice_id_fkey"
    FOREIGN KEY ("organization_id", "invoice_id")
    REFERENCES "invoice"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "invoice_delivery_organization_id_line_id_fkey"
    FOREIGN KEY ("organization_id", "line_id")
    REFERENCES "invoice_line"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "invoice_delivery_organization_id_branch_id_fkey"
    FOREIGN KEY ("organization_id", "branch_id")
    REFERENCES "branch"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "invoice_delivery_item_id_fkey"
    FOREIGN KEY ("item_id") REFERENCES "part"("id")
    ON DELETE SET NULL ON UPDATE NO ACTION,
  ADD CONSTRAINT "invoice_delivery_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "user"("id")
    ON DELETE SET NULL ON UPDATE NO ACTION;

-- --------------------------------------------------- finance: deposit kinds

ALTER TABLE "ledger"
  DROP CONSTRAINT "ledger_kind_check",
  ADD CONSTRAINT "ledger_kind_check"
    CHECK ("kind" IN (
      'current', 'cash', 'bank', 'income', 'expense', 'purchase',
      'deposit_paid', 'deposit_held', 'legacy'
    ));

-- The deposit accounts are internal technical accounts like income, expense
-- and purchase: one per company, kind and currency.
DROP INDEX "ledger_technical_owner_key";
CREATE UNIQUE INDEX "ledger_technical_owner_key"
  ON "ledger"("owner_organization_id", "kind", "currency_code")
  WHERE "kind" IN (
    'income', 'expense', 'purchase', 'deposit_paid', 'deposit_held', 'legacy'
  );

-- ------------------------------------------------ finance: invoice entries

ALTER TABLE "finance_transaction"
  ADD COLUMN "invoice_id" INTEGER;

ALTER TABLE "finance_transaction"
  DROP CONSTRAINT "finance_transaction_kind_check",
  ADD CONSTRAINT "finance_transaction_kind_check"
    CHECK ("kind" IN (20, 30, 40, 50, 60, 61, 62, 63, 64, 65, 70, 90)),
  ADD CONSTRAINT "finance_transaction_invoice_check"
    CHECK (
      "kind" NOT IN (61, 62, 63, 64, 65)
      OR "invoice_id" IS NOT NULL
    );

ALTER TABLE "finance_transaction"
  ADD CONSTRAINT "finance_transaction_organization_id_invoice_id_fkey"
    FOREIGN KEY ("organization_id", "invoice_id")
    REFERENCES "invoice"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE NO ACTION;

CREATE INDEX "finance_transaction_invoice_id_idx"
  ON "finance_transaction"("invoice_id");

COMMIT;
