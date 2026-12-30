-- Personnel transfers: forward migration after 20261223000000_assets.
--
-- One personnel record now represents one company/contact pair for its whole
-- lifetime. Transfers move the same row, UUID and shared ledger between
-- branches and append immutable history. Existing duplicate company/contact
-- rows are consolidated deterministically (active first, then latest
-- updated/created/id) after repointing asset custody assignments to the keeper;
-- stock balances and movement rows are not changed. Asset assignments keep
-- their original custody branch and now reference personnel by
-- (organization_id, personnel_id) instead of personnel branch.
--
-- Prisma does not wrap a PostgreSQL migration in a transaction, so this file
-- is one explicit BEGIN/COMMIT block. Deploy it in a maintenance window with a
-- verified backup and the API writers stopped.

BEGIN;

LOCK TABLE "personnel", "asset_assignment" IN ACCESS EXCLUSIVE MODE;

-- The old composite reference couples an assignment to the person's branch.
-- Drop it before repointing assignments to the consolidated keeper.
ALTER TABLE "asset_assignment"
  DROP CONSTRAINT "asset_assignment_organization_id_branch_id_personnel_id_fkey";

-- Deterministic keeper per company/contact: active first, then newest row.
WITH ranked AS (
  SELECT
    "id",
    "organization_id",
    ROW_NUMBER() OVER (
      PARTITION BY "organization_id", "contact_id"
      ORDER BY "active" DESC, "updated_at" DESC, "created_at" DESC, "id" DESC
    ) AS position,
    FIRST_VALUE("id") OVER (
      PARTITION BY "organization_id", "contact_id"
      ORDER BY "active" DESC, "updated_at" DESC, "created_at" DESC, "id" DESC
    ) AS keeper_id
  FROM "personnel"
)
UPDATE "asset_assignment" AS assignment
SET "personnel_id" = ranked.keeper_id
FROM ranked
WHERE ranked.position > 1
  AND assignment."organization_id" = ranked."organization_id"
  AND assignment."personnel_id" = ranked."id";

-- Remove every duplicate personnel row now that custody points at the keeper.
WITH ranked AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "organization_id", "contact_id"
      ORDER BY "active" DESC, "updated_at" DESC, "created_at" DESC, "id" DESC
    ) AS position
  FROM "personnel"
)
DELETE FROM "personnel" AS personnel
USING ranked
WHERE ranked.position > 1
  AND personnel."id" = ranked."id";

-- Replace the branch-scoped uniqueness with company/contact and stable
-- company-scoped identity for composite references.
DROP INDEX "personnel_organization_id_branch_id_contact_id_key";
DROP INDEX "personnel_organization_id_branch_id_id_key";
DROP INDEX "personnel_organization_id_contact_id_idx";

CREATE UNIQUE INDEX "personnel_organization_id_id_key"
  ON "personnel"("organization_id", "id");
CREATE UNIQUE INDEX "personnel_organization_id_contact_id_key"
  ON "personnel"("organization_id", "contact_id");

-- Custody belongs to the person, not to the person's current branch.
ALTER TABLE "asset_assignment"
  ADD CONSTRAINT "asset_assignment_organization_id_personnel_id_fkey"
  FOREIGN KEY ("organization_id", "personnel_id")
  REFERENCES "personnel"("organization_id", "id")
  ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Immutable transfer history. The from/to branch and personnel composite
-- references keep every row inside one company.
CREATE TABLE "personnel_transfer" (
  "id" SERIAL NOT NULL,
  "uuid" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" TEXT NOT NULL,
  "personnel_id" INTEGER NOT NULL,
  "from_branch_id" INTEGER NOT NULL,
  "to_branch_id" INTEGER NOT NULL,
  "date" DATE NOT NULL,
  "note" VARCHAR(500) NOT NULL DEFAULT '',
  "created_by_id" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "personnel_transfer_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "personnel_transfer_distinct_branch_check"
    CHECK ("from_branch_id" <> "to_branch_id")
);

CREATE UNIQUE INDEX "personnel_transfer_uuid_key"
  ON "personnel_transfer"("uuid");
CREATE INDEX "personnel_transfer_organization_id_personnel_id_date_id_idx"
  ON "personnel_transfer"("organization_id", "personnel_id", "date", "id");
CREATE INDEX "personnel_transfer_from_branch_id_idx"
  ON "personnel_transfer"("from_branch_id");
CREATE INDEX "personnel_transfer_to_branch_id_idx"
  ON "personnel_transfer"("to_branch_id");
CREATE INDEX "personnel_transfer_created_by_id_idx"
  ON "personnel_transfer"("created_by_id");

ALTER TABLE "personnel_transfer"
  ADD CONSTRAINT "personnel_transfer_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organization"("id")
  ON DELETE RESTRICT ON UPDATE NO ACTION;

ALTER TABLE "personnel_transfer"
  ADD CONSTRAINT "personnel_transfer_organization_id_personnel_id_fkey"
  FOREIGN KEY ("organization_id", "personnel_id")
  REFERENCES "personnel"("organization_id", "id")
  ON DELETE RESTRICT ON UPDATE NO ACTION;

ALTER TABLE "personnel_transfer"
  ADD CONSTRAINT "personnel_transfer_organization_id_from_branch_id_fkey"
  FOREIGN KEY ("organization_id", "from_branch_id")
  REFERENCES "branch"("organization_id", "id")
  ON DELETE RESTRICT ON UPDATE NO ACTION;

ALTER TABLE "personnel_transfer"
  ADD CONSTRAINT "personnel_transfer_organization_id_to_branch_id_fkey"
  FOREIGN KEY ("organization_id", "to_branch_id")
  REFERENCES "branch"("organization_id", "id")
  ON DELETE RESTRICT ON UPDATE NO ACTION;

ALTER TABLE "personnel_transfer"
  ADD CONSTRAINT "personnel_transfer_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "user"("id")
  ON DELETE SET NULL ON UPDATE NO ACTION;

COMMIT;
