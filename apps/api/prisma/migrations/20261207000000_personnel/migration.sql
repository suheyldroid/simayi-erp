-- Personnel: additive forward migration after 20261206000000_finance_ledgers.
-- Creates one assignment table and its constraints/indexes only. It does not
-- modify existing rows, backfill assignments or create contacts/ledgers; every
-- Personnel row is written by the API after this file is applied. Prisma does
-- not wrap a PostgreSQL migration in a transaction, so this file is one
-- explicit BEGIN/COMMIT block. This document does not record the migration as
-- applied to any database; deploy it in a maintenance window with a verified
-- backup and the API writers stopped.

BEGIN;

CREATE TABLE "personnel" (
  "id" SERIAL NOT NULL,
  "uuid" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" TEXT NOT NULL,
  "branch_id" INTEGER NOT NULL,
  "contact_id" INTEGER NOT NULL,
  "ledger_id" INTEGER NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "personnel_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "personnel_organization_id_fkey" FOREIGN KEY ("organization_id")
    REFERENCES "organization"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "personnel_organization_id_branch_id_fkey"
    FOREIGN KEY ("organization_id", "branch_id")
    REFERENCES "branch"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "personnel_contact_id_fkey" FOREIGN KEY ("contact_id")
    REFERENCES "contact"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "personnel_ledger_id_fkey" FOREIGN KEY ("ledger_id")
    REFERENCES "ledger"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
);

CREATE UNIQUE INDEX "personnel_uuid_key" ON "personnel"("uuid");
CREATE UNIQUE INDEX "personnel_organization_id_branch_id_contact_id_key"
  ON "personnel"("organization_id", "branch_id", "contact_id");
CREATE INDEX "personnel_organization_id_branch_id_active_id_idx"
  ON "personnel"("organization_id", "branch_id", "active", "id");
CREATE INDEX "personnel_organization_id_contact_id_idx"
  ON "personnel"("organization_id", "contact_id");
CREATE INDEX "personnel_contact_id_idx" ON "personnel"("contact_id");
CREATE INDEX "personnel_ledger_id_idx" ON "personnel"("ledger_id");

COMMIT;
