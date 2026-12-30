-- Double-entry ledger cutover: contacts, ledgers, transactions and purchase
-- reservations replace organization_finance / money_movement /
-- supplier_ledger_entry.
--
-- Contract mapping and preserved meaning:
--   * Every existing supplier becomes one global Contact. Its legal kind is
--     NULL because the old supplier row never recorded individual vs business;
--     nothing is invented. The supplier keeps its UUID and gains contact_id,
--     current_ledger_id (set below) and its existing scalar identity fields.
--   * Every recorded (organization, currency) pair in money_movement gets a
--     clearly labelled 'legacy' cash ledger named "Legacy cash": the old cash
--     rows never recorded a bank or branch, so no bank/branch is fabricated.
--     Internal 'income', 'expense' and 'purchase' counterpart accounts are
--     created only where a recorded row needs them, in the recorded currency.
--   * Every supplier with supplier_ledger_entry history gets one contact
--     'current' ledger per recorded currency, shared with each company that has
--     that supplier through _LedgerOrganizations.
--   * money_movement rows become finance_transaction rows using the recorded
--     amount sign as direction:
--       - income      : debit cash / credit income      (+amount rows)
--       - expense     : debit expense / credit cash     (-amount rows)
--       - payment     : debit supplier / credit cash    (-amount rows)
--       - sale receipt: debit cash / credit income      (+amount rows)
--       - purchase    : debit supplier / credit cash    (-amount rows)
--     A row whose stored sign contradicts its kind simply swaps the two lines,
--     so the exact recorded cash sum is preserved for every company and
--     currency: cash balance = debits into cash minus credits out of cash.
--   * One old completed purchase already had THREE recorded facts: a cash
--     outflow row, a supplier purchase (debt) entry and a supplier payment
--     (settlement) entry. It becomes a debt transaction (debit purchase /
--     credit supplier, kind 60) plus a payment transaction (debit supplier /
--     credit cash, kind 40). Together they preserve the old cash outflow and
--     the old per-supplier payable exactly: debt +A and payment -A net to the
--     old settled balance while cash is only reduced once. New purchases stop
--     at the debt transaction and create no payment.
--   * Reversals keep their UUID, negated direction (lines swapped), source
--     references and unique reversal_of_id; a reversal of an old auto-paid
--     purchase therefore reverses its payment side, exactly like the old code
--     left the purchase debit untouched.
--   * Old on-hold and cancelled purchase reservations become
--     purchase_reservation rows (never posted transactions) with the reserved
--     amount stored positive. Posted purchase cash rows become transactions.
--   * request_key uniqueness is preserved per company; if two source tables
--     ever carried the same key, the later row gets an honest "#duplicate-N"
--     suffix instead of failing or silently dropping history.
--   * Zero-amount rows carry no money and cannot satisfy the positive-amount
--     transaction check, so they produce no transaction (a zero purchase also
--     posted no debt in the old code). Their order/sale links still exist on
--     the source documents.
--   * The old tables are dropped after the copy; there is no dormant duplicate
--     model. Historical migration files above stay untouched.
--
-- Deployment: stop every API writer, apply this migration, then start the code
-- that reads ledger/finance_transaction. Prisma does not wrap a PostgreSQL
-- migration in a transaction, so this file is one explicit BEGIN/COMMIT block.

BEGIN;

SELECT pg_advisory_xact_lock(814207::bigint);

LOCK TABLE "money_movement", "supplier_ledger_entry",
  "organization_finance", "supplier", "purchase_order", "build"
  IN ACCESS EXCLUSIVE MODE;

-- ------------------------------------------------------------------ tables

CREATE TABLE "contact" (
  "id" SERIAL NOT NULL,
  "uuid" UUID NOT NULL DEFAULT gen_random_uuid(),
  "kind" VARCHAR(20),
  "display_name" VARCHAR(200) NOT NULL,
  "legal_name" VARCHAR(200) NOT NULL DEFAULT '',
  "tax_id" VARCHAR(50) NOT NULL DEFAULT '',
  "phone" VARCHAR(50) NOT NULL DEFAULT '',
  "email" VARCHAR(254) NOT NULL DEFAULT '',
  "active" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "contact_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "contact_kind_check"
    CHECK ("kind" IS NULL OR "kind" IN ('individual', 'business'))
);

CREATE TABLE "ledger" (
  "id" SERIAL NOT NULL,
  "uuid" UUID NOT NULL DEFAULT gen_random_uuid(),
  "name" VARCHAR(100) NOT NULL,
  "kind" VARCHAR(20) NOT NULL,
  "currency_code" VARCHAR(3) NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 0,
  "owner_contact_id" INTEGER,
  "owner_organization_id" TEXT,
  "owner_branch_id" INTEGER,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "ledger_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ledger_kind_check"
    CHECK ("kind" IN (
      'current', 'cash', 'bank', 'income', 'expense', 'purchase', 'legacy'
    )),
  CONSTRAINT "ledger_currency_code_check"
    CHECK ("currency_code" ~ '^[A-Z]{3}$'),
  CONSTRAINT "ledger_owner_check"
    CHECK (
      (CASE WHEN "owner_contact_id" IS NOT NULL THEN 1 ELSE 0 END)
      + (CASE WHEN "owner_organization_id" IS NOT NULL THEN 1 ELSE 0 END)
      + (CASE WHEN "owner_branch_id" IS NOT NULL THEN 1 ELSE 0 END)
      = 1
    )
);

CREATE TABLE "finance_transaction" (
  "id" SERIAL NOT NULL,
  "uuid" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" TEXT NOT NULL,
  "branch_id" INTEGER,
  "debit_ledger_id" INTEGER NOT NULL,
  "credit_ledger_id" INTEGER NOT NULL,
  "amount" DECIMAL(19,6) NOT NULL,
  "currency_code" VARCHAR(3) NOT NULL,
  "status" INTEGER NOT NULL DEFAULT 20,
  "kind" INTEGER NOT NULL,
  "occurred_at" DATE NOT NULL,
  "note" VARCHAR(500) NOT NULL DEFAULT '',
  "request_key" VARCHAR(100),
  "reversal_of_id" INTEGER,
  "build_id" INTEGER,
  "supplier_id" INTEGER,
  "purchase_order_id" INTEGER,
  "version" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_by_id" TEXT,

  CONSTRAINT "finance_transaction_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "finance_transaction_amount_check" CHECK ("amount" > 0),
  CONSTRAINT "finance_transaction_accounts_check"
    CHECK ("debit_ledger_id" <> "credit_ledger_id"),
  CONSTRAINT "finance_transaction_currency_code_check"
    CHECK ("currency_code" ~ '^[A-Z]{3}$'),
  CONSTRAINT "finance_transaction_status_check"
    CHECK ("status" IN (10, 20, 30)),
  CONSTRAINT "finance_transaction_kind_check"
    CHECK ("kind" IN (20, 30, 40, 50, 60, 70, 90)),
  CONSTRAINT "finance_transaction_reversal_check"
    CHECK (("kind" = 90) = ("reversal_of_id" IS NOT NULL)),
  CONSTRAINT "finance_transaction_reversal_self_check"
    CHECK ("reversal_of_id" IS NULL OR "reversal_of_id" <> "id"),
  -- Only a manual transfer may be a draft or a cancelled draft; convenience
  -- entries are posted immediately and posted rows are never mutated.
  CONSTRAINT "finance_transaction_draft_check"
    CHECK ("status" = 20 OR "kind" = 70),
  CONSTRAINT "finance_transaction_source_check"
    CHECK (
      ("kind" <> 40 OR "supplier_id" IS NOT NULL)
      AND ("kind" <> 50 OR "build_id" IS NOT NULL)
      AND ("kind" <> 60 OR "purchase_order_id" IS NOT NULL)
    ),
  CONSTRAINT "finance_transaction_manual_source_check"
    CHECK (
      "kind" <> 70
      OR ("build_id" IS NULL AND "supplier_id" IS NULL AND "purchase_order_id" IS NULL)
    ),
  CONSTRAINT "finance_transaction_version_check" CHECK ("version" >= 0)
);

CREATE TABLE "purchase_reservation" (
  "id" SERIAL NOT NULL,
  "uuid" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" TEXT NOT NULL,
  "purchase_order_id" INTEGER NOT NULL,
  "supplier_id" INTEGER,
  "currency_code" VARCHAR(3) NOT NULL,
  "amount" DECIMAL(19,6) NOT NULL,
  "status" INTEGER NOT NULL DEFAULT 10,
  "pricing_incomplete" BOOLEAN NOT NULL DEFAULT false,
  "pricing_issue_count" INTEGER NOT NULL DEFAULT 0,
  "note" VARCHAR(500) NOT NULL DEFAULT '',
  "occurred_at" DATE NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_by_id" TEXT,

  CONSTRAINT "purchase_reservation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "purchase_reservation_currency_code_check"
    CHECK ("currency_code" ~ '^[A-Z]{3}$'),
  CONSTRAINT "purchase_reservation_amount_check" CHECK ("amount" >= 0),
  CONSTRAINT "purchase_reservation_status_check"
    CHECK ("status" IN (10, 30)),
  CONSTRAINT "purchase_reservation_pricing_issue_count_check"
    CHECK ("pricing_issue_count" >= 0)
);

CREATE TABLE "_LedgerOrganizations" (
  "A" INTEGER NOT NULL,
  "B" TEXT NOT NULL,

  CONSTRAINT "_LedgerOrganizations_AB_pkey" PRIMARY KEY ("A", "B")
);

-- -------------------------------------------------------- contacts & links

ALTER TABLE "supplier"
  ADD COLUMN "contact_id" INTEGER,
  ADD COLUMN "current_ledger_id" INTEGER;

-- Reuse the supplier id as the migrated contact id so the mapping stays exact
-- and needs no fuzzy name matching; the sequence is advanced afterwards.
INSERT INTO "contact" (
  "id", "uuid", "kind", "display_name", "legal_name", "tax_id", "phone",
  "email", "active", "version", "created_at", "updated_at"
)
SELECT
  supplier."id",
  gen_random_uuid(),
  NULL,
  supplier."name",
  '',
  supplier."tax_id",
  supplier."phone",
  '',
  supplier."active",
  0,
  now(),
  now()
FROM "supplier" AS supplier
ORDER BY supplier."id";

SELECT setval(
  pg_get_serial_sequence('contact', 'id'),
  COALESCE((SELECT MAX("id") FROM "contact"), 1),
  (SELECT COUNT(*) FROM "contact") > 0
);

UPDATE "supplier" AS supplier
SET "contact_id" = supplier."id";

-- ------------------------------------------------------------------ ledgers

-- Contact current accounts: one per supplier and recorded currency.
INSERT INTO "ledger" (
  "uuid", "name", "kind", "currency_code", "active", "version",
  "owner_contact_id", "owner_organization_id", "owner_branch_id",
  "created_at", "updated_at"
)
SELECT
  gen_random_uuid(),
  left('Supplier ' || supplier."name", 100),
  'current',
  entry."currency_code",
  true,
  0,
  supplier."id",
  NULL,
  NULL,
  now(),
  now()
FROM "supplier" AS supplier
JOIN (
  SELECT DISTINCT "supplier_id", "currency_code"
  FROM "supplier_ledger_entry"
) AS entry ON entry."supplier_id" = supplier."id";

UPDATE "supplier" AS supplier
SET "current_ledger_id" = (
  SELECT ledger."id"
  FROM "ledger" AS ledger
  LEFT JOIN "organization_finance" AS finance
    ON finance."organization_id" = supplier."organization_id"
  WHERE ledger."owner_contact_id" = supplier."id"
    AND ledger."kind" = 'current'
  ORDER BY
    (ledger."currency_code" = finance."currency_code") DESC NULLS LAST,
    ledger."id"
  LIMIT 1
);

-- Legacy cash: the old rows recorded no bank or branch, so the account is
-- labelled as legacy cash instead of inventing a destination.
INSERT INTO "ledger" (
  "uuid", "name", "kind", "currency_code", "active", "version",
  "owner_contact_id", "owner_organization_id", "owner_branch_id",
  "created_at", "updated_at"
)
SELECT
  gen_random_uuid(),
  'Legacy cash',
  'legacy',
  movement."currency_code",
  true,
  0,
  NULL,
  movement."organization_id",
  NULL,
  now(),
  now()
FROM (
  SELECT DISTINCT "organization_id", "currency_code"
  FROM "money_movement"
) AS movement;

-- Internal counterpart accounts, created only where history needs them.
INSERT INTO "ledger" (
  "uuid", "name", "kind", "currency_code", "active", "version",
  "owner_contact_id", "owner_organization_id", "owner_branch_id",
  "created_at", "updated_at"
)
SELECT
  gen_random_uuid(),
  'Income',
  'income',
  pair."currency_code",
  true,
  0,
  NULL,
  pair."organization_id",
  NULL,
  now(),
  now()
FROM (
  SELECT DISTINCT "organization_id", "currency_code"
  FROM "money_movement"
  WHERE "entry_kind" IN (20, 50)
) AS pair;

INSERT INTO "ledger" (
  "uuid", "name", "kind", "currency_code", "active", "version",
  "owner_contact_id", "owner_organization_id", "owner_branch_id",
  "created_at", "updated_at"
)
SELECT
  gen_random_uuid(),
  'Expenses',
  'expense',
  pair."currency_code",
  true,
  0,
  NULL,
  pair."organization_id",
  NULL,
  now(),
  now()
FROM (
  SELECT DISTINCT "organization_id", "currency_code"
  FROM "money_movement"
  WHERE "entry_kind" = 30
) AS pair;

INSERT INTO "ledger" (
  "uuid", "name", "kind", "currency_code", "active", "version",
  "owner_contact_id", "owner_organization_id", "owner_branch_id",
  "created_at", "updated_at"
)
SELECT
  gen_random_uuid(),
  'Purchases',
  'purchase',
  pair."currency_code",
  true,
  0,
  NULL,
  pair."organization_id",
  NULL,
  now(),
  now()
FROM (
  SELECT "organization_id", "currency_code"
  FROM "supplier_ledger_entry"
  WHERE "entry_kind" = 20
  UNION
  SELECT "organization_id", "currency_code"
  FROM "money_movement"
  WHERE "entry_kind" = 60
) AS pair;

-- Share every contact current account with the companies that had that
-- supplier, so each company keeps reading its own history.
INSERT INTO "_LedgerOrganizations" ("A", "B")
SELECT DISTINCT ledger."id", supplier."organization_id"
FROM "ledger" AS ledger
JOIN "supplier" AS supplier ON supplier."id" = ledger."owner_contact_id"
WHERE ledger."kind" = 'current'
ON CONFLICT DO NOTHING;

-- ------------------------------------------------------------- transactions

CREATE TEMP TABLE "movement_transaction" (
  "movement_id" INTEGER PRIMARY KEY,
  "transaction_id" INTEGER NOT NULL
) ON COMMIT DROP;

CREATE TEMP TABLE "supplier_transaction" (
  "entry_id" INTEGER PRIMARY KEY,
  "transaction_id" INTEGER NOT NULL
) ON COMMIT DROP;

-- Posted cash movements (originals; reversals are linked in the second pass).
INSERT INTO "finance_transaction" (
  "uuid", "organization_id", "branch_id", "debit_ledger_id",
  "credit_ledger_id", "amount", "currency_code", "status", "kind",
  "occurred_at", "note", "request_key", "build_id", "supplier_id",
  "purchase_order_id", "version", "created_at", "created_by_id"
)
SELECT
  movement."uuid",
  movement."organization_id",
  CASE
    WHEN movement."build_id" IS NOT NULL
      THEN (SELECT build."branch_id" FROM "build" WHERE build."id" = movement."build_id")
    ELSE (SELECT orders."branch_id" FROM "purchase_order" AS orders WHERE orders."id" = movement."purchase_order_id")
  END,
  CASE movement."entry_kind"
    WHEN 20 THEN CASE WHEN movement."amount" > 0 THEN cash."id" ELSE income."id" END
    WHEN 30 THEN CASE WHEN movement."amount" < 0 THEN expense."id" ELSE cash."id" END
    WHEN 40 THEN CASE WHEN movement."amount" < 0 THEN COALESCE(supplier_ledger."id", purchase."id") ELSE cash."id" END
    WHEN 50 THEN CASE WHEN movement."amount" > 0 THEN cash."id" ELSE income."id" END
    WHEN 60 THEN CASE WHEN movement."amount" < 0 THEN COALESCE(supplier_ledger."id", purchase."id") ELSE cash."id" END
  END,
  CASE movement."entry_kind"
    WHEN 20 THEN CASE WHEN movement."amount" > 0 THEN income."id" ELSE cash."id" END
    WHEN 30 THEN CASE WHEN movement."amount" < 0 THEN cash."id" ELSE expense."id" END
    WHEN 40 THEN CASE WHEN movement."amount" < 0 THEN cash."id" ELSE COALESCE(supplier_ledger."id", purchase."id") END
    WHEN 50 THEN CASE WHEN movement."amount" > 0 THEN income."id" ELSE cash."id" END
    WHEN 60 THEN CASE WHEN movement."amount" < 0 THEN cash."id" ELSE COALESCE(supplier_ledger."id", purchase."id") END
  END,
  abs(movement."amount"),
  movement."currency_code",
  20,
  CASE
    WHEN movement."entry_kind" = 60 AND movement."supplier_id" IS NOT NULL THEN 40
    ELSE movement."entry_kind"
  END,
  movement."occurred_at",
  movement."note",
  COALESCE(
    movement."request_key",
    (
      SELECT entry."request_key"
      FROM "supplier_ledger_entry" AS entry
      WHERE entry."money_movement_id" = movement."id"
        AND entry."entry_kind" = 30
    )
  ),
  CASE WHEN movement."entry_kind" = 50 THEN movement."build_id" END,
  CASE WHEN movement."entry_kind" IN (40, 60) THEN movement."supplier_id" END,
  movement."purchase_order_id",
  0,
  movement."created_at",
  movement."created_by_id"
FROM "money_movement" AS movement
JOIN "ledger" AS cash
  ON cash."owner_organization_id" = movement."organization_id"
 AND cash."kind" = 'legacy'
 AND cash."currency_code" = movement."currency_code"
LEFT JOIN "ledger" AS income
  ON income."owner_organization_id" = movement."organization_id"
 AND income."kind" = 'income'
 AND income."currency_code" = movement."currency_code"
LEFT JOIN "ledger" AS expense
  ON expense."owner_organization_id" = movement."organization_id"
 AND expense."kind" = 'expense'
 AND expense."currency_code" = movement."currency_code"
LEFT JOIN "ledger" AS purchase
  ON purchase."owner_organization_id" = movement."organization_id"
 AND purchase."kind" = 'purchase'
 AND purchase."currency_code" = movement."currency_code"
LEFT JOIN "supplier" AS supplier
  ON supplier."id" = movement."supplier_id"
LEFT JOIN "ledger" AS supplier_ledger
  ON supplier_ledger."owner_contact_id" = supplier."contact_id"
 AND supplier_ledger."kind" = 'current'
 AND supplier_ledger."currency_code" = movement."currency_code"
WHERE movement."entry_kind" <> 90
  AND movement."status" = 20
  AND movement."amount" <> 0;

INSERT INTO "movement_transaction" ("movement_id", "transaction_id")
SELECT movement."id", transaction."id"
FROM "money_movement" AS movement
JOIN "finance_transaction" AS transaction ON transaction."uuid" = movement."uuid";

-- Supplier purchase debt (each old purchase entry is the payable side of one
-- completed order; the cash side came from the movement above).
INSERT INTO "finance_transaction" (
  "uuid", "organization_id", "branch_id", "debit_ledger_id",
  "credit_ledger_id", "amount", "currency_code", "status", "kind",
  "occurred_at", "note", "request_key", "build_id", "supplier_id",
  "purchase_order_id", "version", "created_at", "created_by_id"
)
SELECT
  entry."uuid",
  entry."organization_id",
  (SELECT orders."branch_id" FROM "purchase_order" AS orders WHERE orders."id" = entry."purchase_order_id"),
  CASE WHEN entry."amount" > 0 THEN purchase."id" ELSE supplier_ledger."id" END,
  CASE WHEN entry."amount" > 0 THEN supplier_ledger."id" ELSE purchase."id" END,
  abs(entry."amount"),
  entry."currency_code",
  20,
  60,
  entry."occurred_at",
  entry."note",
  entry."request_key",
  NULL,
  entry."supplier_id",
  entry."purchase_order_id",
  0,
  entry."created_at",
  entry."created_by_id"
FROM "supplier_ledger_entry" AS entry
JOIN "supplier" AS supplier ON supplier."id" = entry."supplier_id"
JOIN "ledger" AS supplier_ledger
  ON supplier_ledger."owner_contact_id" = supplier."contact_id"
 AND supplier_ledger."kind" = 'current'
 AND supplier_ledger."currency_code" = entry."currency_code"
JOIN "ledger" AS purchase
  ON purchase."owner_organization_id" = entry."organization_id"
 AND purchase."kind" = 'purchase'
 AND purchase."currency_code" = entry."currency_code"
WHERE entry."entry_kind" = 20
  AND entry."amount" <> 0;

INSERT INTO "supplier_transaction" ("entry_id", "transaction_id")
SELECT entry."id", transaction."id"
FROM "supplier_ledger_entry" AS entry
JOIN "finance_transaction" AS transaction ON transaction."uuid" = entry."uuid"
WHERE entry."entry_kind" = 20;

-- Cash-movement reversals swap the lines of their original transaction.
INSERT INTO "finance_transaction" (
  "uuid", "organization_id", "branch_id", "debit_ledger_id",
  "credit_ledger_id", "amount", "currency_code", "status", "kind",
  "occurred_at", "note", "request_key", "build_id", "supplier_id",
  "purchase_order_id", "version", "created_at", "created_by_id",
  "reversal_of_id"
)
SELECT
  reversal."uuid",
  reversal."organization_id",
  original."branch_id",
  original."credit_ledger_id",
  original."debit_ledger_id",
  abs(reversal."amount"),
  reversal."currency_code",
  20,
  90,
  reversal."occurred_at",
  reversal."note",
  reversal."request_key",
  original."build_id",
  original."supplier_id",
  original."purchase_order_id",
  0,
  reversal."created_at",
  reversal."created_by_id",
  original."id"
FROM "money_movement" AS reversal
JOIN "movement_transaction" AS link
  ON link."movement_id" = reversal."reversal_of_id"
JOIN "finance_transaction" AS original ON original."id" = link."transaction_id"
WHERE reversal."entry_kind" = 90
  AND reversal."status" = 20
  AND reversal."amount" <> 0;

INSERT INTO "movement_transaction" ("movement_id", "transaction_id")
SELECT movement."id", transaction."id"
FROM "money_movement" AS movement
JOIN "finance_transaction" AS transaction ON transaction."uuid" = movement."uuid"
WHERE movement."entry_kind" = 90;

-- Supplier debt reversals (the old code only reversed settlement credits, but a
-- debt reversal row is still migrated faithfully when present).
INSERT INTO "finance_transaction" (
  "uuid", "organization_id", "branch_id", "debit_ledger_id",
  "credit_ledger_id", "amount", "currency_code", "status", "kind",
  "occurred_at", "note", "request_key", "build_id", "supplier_id",
  "purchase_order_id", "version", "created_at", "created_by_id",
  "reversal_of_id"
)
SELECT
  reversal."uuid",
  reversal."organization_id",
  original."branch_id",
  original."credit_ledger_id",
  original."debit_ledger_id",
  abs(reversal."amount"),
  reversal."currency_code",
  20,
  90,
  reversal."occurred_at",
  reversal."note",
  reversal."request_key",
  NULL,
  reversal."supplier_id",
  reversal."purchase_order_id",
  0,
  reversal."created_at",
  reversal."created_by_id",
  original."id"
FROM "supplier_ledger_entry" AS reversal
JOIN "supplier_ledger_entry" AS reversed_entry
  ON reversed_entry."id" = reversal."reversal_of_id"
 AND reversed_entry."entry_kind" = 20
JOIN "supplier_transaction" AS link ON link."entry_id" = reversed_entry."id"
JOIN "finance_transaction" AS original ON original."id" = link."transaction_id"
WHERE reversal."entry_kind" = 90
  AND reversal."amount" <> 0;

-- --------------------------------------------------------- purchase holds

INSERT INTO "purchase_reservation" (
  "uuid", "organization_id", "purchase_order_id", "supplier_id",
  "currency_code", "amount", "status", "pricing_incomplete",
  "pricing_issue_count", "note", "occurred_at", "created_at", "created_by_id"
)
SELECT
  movement."uuid",
  movement."organization_id",
  movement."purchase_order_id",
  movement."supplier_id",
  movement."currency_code",
  abs(movement."amount"),
  movement."status",
  movement."pricing_incomplete",
  movement."pricing_issue_count",
  movement."note",
  movement."occurred_at",
  movement."created_at",
  movement."created_by_id"
FROM "money_movement" AS movement
WHERE movement."entry_kind" = 60
  AND movement."status" IN (10, 30)
  AND movement."purchase_order_id" IS NOT NULL;

-- ------------------------------------------------------ request-key replay

-- Old uniqueness was per table; the new table is shared. Keep the first key and
-- label later collisions honestly instead of dropping history.
WITH duplicate AS (
  SELECT
    "id",
    row_number() OVER (
      PARTITION BY "organization_id", "request_key" ORDER BY "id"
    ) AS "rank"
  FROM "finance_transaction"
  WHERE "request_key" IS NOT NULL
)
UPDATE "finance_transaction" AS finance_row
SET "request_key" = left(finance_row."request_key", 90) || '#duplicate-' || duplicate."rank"
FROM "duplicate"
WHERE finance_row."id" = duplicate."id"
  AND duplicate."rank" > 1;

-- --------------------------------------------------------------- indexes

CREATE UNIQUE INDEX "contact_uuid_key" ON "contact"("uuid");

CREATE UNIQUE INDEX "ledger_uuid_key" ON "ledger"("uuid");
CREATE INDEX "ledger_owner_organization_id_kind_idx"
  ON "ledger"("owner_organization_id", "kind");
CREATE INDEX "ledger_owner_contact_id_currency_code_idx"
  ON "ledger"("owner_contact_id", "currency_code");
CREATE INDEX "ledger_owner_branch_id_idx" ON "ledger"("owner_branch_id");
-- One contact current account per currency, and one internal counterpart
-- account per company, kind and currency; cash/bank accounts may be many.
CREATE UNIQUE INDEX "ledger_current_owner_key"
  ON "ledger"("owner_contact_id", "currency_code")
  WHERE "kind" = 'current';
CREATE UNIQUE INDEX "ledger_technical_owner_key"
  ON "ledger"("owner_organization_id", "kind", "currency_code")
  WHERE "kind" IN ('income', 'expense', 'purchase', 'legacy');

CREATE UNIQUE INDEX "finance_transaction_uuid_key"
  ON "finance_transaction"("uuid");
CREATE UNIQUE INDEX "finance_transaction_reversal_of_id_key"
  ON "finance_transaction"("reversal_of_id");
CREATE UNIQUE INDEX "finance_transaction_organization_id_id_key"
  ON "finance_transaction"("organization_id", "id");
CREATE UNIQUE INDEX "finance_transaction_organization_request_key_key"
  ON "finance_transaction"("organization_id", "request_key")
  WHERE "request_key" IS NOT NULL;
CREATE INDEX "finance_transaction_organization_id_occurred_at_id_idx"
  ON "finance_transaction"("organization_id", "occurred_at", "id");
CREATE INDEX "finance_transaction_organization_id_status_idx"
  ON "finance_transaction"("organization_id", "status");
CREATE INDEX "finance_transaction_organization_id_debit_ledger_id_idx"
  ON "finance_transaction"("organization_id", "debit_ledger_id");
CREATE INDEX "finance_transaction_organization_id_credit_ledger_id_idx"
  ON "finance_transaction"("organization_id", "credit_ledger_id");
CREATE INDEX "finance_transaction_build_id_idx"
  ON "finance_transaction"("build_id");
CREATE INDEX "finance_transaction_supplier_id_idx"
  ON "finance_transaction"("supplier_id");
CREATE INDEX "finance_transaction_purchase_order_id_idx"
  ON "finance_transaction"("purchase_order_id");

CREATE UNIQUE INDEX "purchase_reservation_uuid_key"
  ON "purchase_reservation"("uuid");
CREATE UNIQUE INDEX "purchase_reservation_organization_id_purchase_order_id_key"
  ON "purchase_reservation"("organization_id", "purchase_order_id");
CREATE UNIQUE INDEX "purchase_reservation_organization_id_id_key"
  ON "purchase_reservation"("organization_id", "id");
CREATE INDEX "purchase_reservation_organization_id_status_idx"
  ON "purchase_reservation"("organization_id", "status");
CREATE INDEX "purchase_reservation_supplier_id_idx"
  ON "purchase_reservation"("supplier_id");

CREATE INDEX "_LedgerOrganizations_B_index"
  ON "_LedgerOrganizations"("B");

-- ---------------------------------------------------------- foreign keys

ALTER TABLE "ledger"
  ADD CONSTRAINT "ledger_owner_contact_id_fkey"
    FOREIGN KEY ("owner_contact_id") REFERENCES "contact"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "ledger_owner_organization_id_fkey"
    FOREIGN KEY ("owner_organization_id") REFERENCES "organization"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "ledger_owner_branch_id_fkey"
    FOREIGN KEY ("owner_branch_id") REFERENCES "branch"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION;

ALTER TABLE "_LedgerOrganizations"
  ADD CONSTRAINT "_LedgerOrganizations_A_fkey"
    FOREIGN KEY ("A") REFERENCES "ledger"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "_LedgerOrganizations_B_fkey"
    FOREIGN KEY ("B") REFERENCES "organization"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "supplier"
  ADD CONSTRAINT "supplier_contact_id_fkey"
    FOREIGN KEY ("contact_id") REFERENCES "contact"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "supplier_current_ledger_id_fkey"
    FOREIGN KEY ("current_ledger_id") REFERENCES "ledger"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION;

ALTER TABLE "finance_transaction"
  ADD CONSTRAINT "finance_transaction_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organization"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "finance_transaction_organization_id_branch_id_fkey"
    FOREIGN KEY ("organization_id", "branch_id")
    REFERENCES "branch"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "finance_transaction_debit_ledger_id_fkey"
    FOREIGN KEY ("debit_ledger_id") REFERENCES "ledger"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "finance_transaction_credit_ledger_id_fkey"
    FOREIGN KEY ("credit_ledger_id") REFERENCES "ledger"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "finance_transaction_organization_id_build_id_fkey"
    FOREIGN KEY ("organization_id", "build_id")
    REFERENCES "build"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "finance_transaction_organization_id_supplier_id_fkey"
    FOREIGN KEY ("organization_id", "supplier_id")
    REFERENCES "supplier"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "finance_transaction_organization_id_purchase_order_id_fkey"
    FOREIGN KEY ("organization_id", "purchase_order_id")
    REFERENCES "purchase_order"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "finance_transaction_reversal_of_id_fkey"
    FOREIGN KEY ("reversal_of_id") REFERENCES "finance_transaction"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "finance_transaction_created_by_id_fkey"
    FOREIGN KEY ("created_by_id") REFERENCES "user"("id")
    ON DELETE SET NULL ON UPDATE NO ACTION;

ALTER TABLE "purchase_reservation"
  ADD CONSTRAINT "purchase_reservation_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organization"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "purchase_reservation_organization_id_purchase_order_fkey"
    FOREIGN KEY ("organization_id", "purchase_order_id")
    REFERENCES "purchase_order"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "purchase_reservation_organization_id_supplier_id_fkey"
    FOREIGN KEY ("organization_id", "supplier_id")
    REFERENCES "supplier"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "purchase_reservation_created_by_id_fkey"
    FOREIGN KEY ("created_by_id") REFERENCES "user"("id")
    ON DELETE SET NULL ON UPDATE NO ACTION;

-- ---------------------------------------------------------- retire old model

DROP TABLE "supplier_ledger_entry";
DROP TABLE "money_movement";
DROP TABLE "organization_finance";

COMMIT;
