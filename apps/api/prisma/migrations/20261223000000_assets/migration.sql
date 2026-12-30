BEGIN;

-- CreateTable
CREATE TABLE "asset" (
    "id" SERIAL NOT NULL,
    "uuid" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500) NOT NULL DEFAULT '',
    "fields" JSONB NOT NULL DEFAULT '[]',
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_stock" (
    "id" SERIAL NOT NULL,
    "uuid" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" TEXT NOT NULL,
    "asset_id" INTEGER NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "values" JSONB NOT NULL,
    "variant_key" TEXT NOT NULL,
    "available" INTEGER NOT NULL,

    CONSTRAINT "asset_stock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_stock_identity" (
    "id" SERIAL NOT NULL,
    "uuid" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" TEXT NOT NULL,
    "asset_id" INTEGER NOT NULL,
    "stock_id" INTEGER NOT NULL,
    "field_key" VARCHAR(40) NOT NULL,
    "value" VARCHAR(100) NOT NULL,

    CONSTRAINT "asset_stock_identity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_assignment" (
    "id" SERIAL NOT NULL,
    "uuid" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" TEXT NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "stock_id" INTEGER NOT NULL,
    "personnel_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "remaining" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asset_assignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_movement" (
    "id" SERIAL NOT NULL,
    "uuid" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" TEXT NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "stock_id" INTEGER NOT NULL,
    "assignment_id" INTEGER,
    "kind" VARCHAR(12) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "note" VARCHAR(500) NOT NULL DEFAULT '',
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asset_movement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "asset_uuid_key" ON "asset"("uuid");

-- CreateIndex
CREATE INDEX "asset_organization_id_name_id_idx" ON "asset"("organization_id", "name", "id");

-- CreateIndex
CREATE UNIQUE INDEX "asset_organization_id_id_key" ON "asset"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "asset_stock_uuid_key" ON "asset_stock"("uuid");

-- CreateIndex
CREATE INDEX "asset_stock_organization_id_asset_id_id_idx" ON "asset_stock"("organization_id", "asset_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "asset_stock_organization_id_branch_id_id_key" ON "asset_stock"("organization_id", "branch_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "asset_stock_organization_id_asset_id_id_key" ON "asset_stock"("organization_id", "asset_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "asset_stock_variant_key" ON "asset_stock"("organization_id", "branch_id", "asset_id", "variant_key");

-- CreateIndex
CREATE UNIQUE INDEX "asset_stock_identity_uuid_key" ON "asset_stock_identity"("uuid");

-- CreateIndex
CREATE INDEX "asset_stock_identity_organization_id_asset_id_stock_id_idx" ON "asset_stock_identity"("organization_id", "asset_id", "stock_id");

-- CreateIndex
CREATE UNIQUE INDEX "asset_stock_identity_value_key" ON "asset_stock_identity"("organization_id", "asset_id", "field_key", "value");

-- CreateIndex
CREATE UNIQUE INDEX "asset_assignment_uuid_key" ON "asset_assignment"("uuid");

-- CreateIndex
CREATE INDEX "asset_assignment_organization_id_personnel_id_id_idx" ON "asset_assignment"("organization_id", "personnel_id", "id");

-- CreateIndex
CREATE INDEX "asset_assignment_organization_id_branch_id_remaining_idx" ON "asset_assignment"("organization_id", "branch_id", "remaining");

-- CreateIndex
CREATE INDEX "asset_assignment_organization_id_stock_id_id_idx" ON "asset_assignment"("organization_id", "stock_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "asset_assignment_stock_id_key" ON "asset_assignment"("organization_id", "branch_id", "stock_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "asset_movement_uuid_key" ON "asset_movement"("uuid");

-- CreateIndex
CREATE INDEX "asset_movement_organization_id_stock_id_id_idx" ON "asset_movement"("organization_id", "stock_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "personnel_organization_id_branch_id_id_key" ON "personnel"("organization_id", "branch_id", "id");

-- AddForeignKey
ALTER TABLE "asset" ADD CONSTRAINT "asset_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "asset_stock" ADD CONSTRAINT "asset_stock_organization_id_asset_id_fkey" FOREIGN KEY ("organization_id", "asset_id") REFERENCES "asset"("organization_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "asset_stock" ADD CONSTRAINT "asset_stock_organization_id_branch_id_fkey" FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branch"("organization_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "asset_stock_identity" ADD CONSTRAINT "asset_stock_identity_organization_id_asset_id_fkey" FOREIGN KEY ("organization_id", "asset_id") REFERENCES "asset"("organization_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "asset_stock_identity" ADD CONSTRAINT "asset_stock_identity_organization_id_asset_id_stock_id_fkey" FOREIGN KEY ("organization_id", "asset_id", "stock_id") REFERENCES "asset_stock"("organization_id", "asset_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "asset_assignment" ADD CONSTRAINT "asset_assignment_organization_id_branch_id_stock_id_fkey" FOREIGN KEY ("organization_id", "branch_id", "stock_id") REFERENCES "asset_stock"("organization_id", "branch_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "asset_assignment" ADD CONSTRAINT "asset_assignment_organization_id_branch_id_personnel_id_fkey" FOREIGN KEY ("organization_id", "branch_id", "personnel_id") REFERENCES "personnel"("organization_id", "branch_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "asset_assignment" ADD CONSTRAINT "asset_assignment_organization_id_branch_id_fkey" FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branch"("organization_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "asset_movement" ADD CONSTRAINT "asset_movement_organization_id_branch_id_stock_id_fkey" FOREIGN KEY ("organization_id", "branch_id", "stock_id") REFERENCES "asset_stock"("organization_id", "branch_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "asset_movement" ADD CONSTRAINT "asset_movement_organization_id_branch_id_stock_id_assignme_fkey" FOREIGN KEY ("organization_id", "branch_id", "stock_id", "assignment_id") REFERENCES "asset_assignment"("organization_id", "branch_id", "stock_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "asset_movement" ADD CONSTRAINT "asset_movement_organization_id_branch_id_fkey" FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branch"("organization_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;


-- Guard inventory invariants independently of the HTTP layer.
ALTER TABLE "asset_stock" ADD CONSTRAINT "asset_stock_available_check" CHECK ("available" >= 0);
ALTER TABLE "asset_assignment" ADD CONSTRAINT "asset_assignment_quantity_check" CHECK ("quantity" > 0 AND "remaining" BETWEEN 0 AND "quantity");
ALTER TABLE "asset_movement" ADD CONSTRAINT "asset_movement_quantity_check" CHECK ("quantity" > 0);
ALTER TABLE "asset_movement" ADD CONSTRAINT "asset_movement_kind_check" CHECK (
    ("kind" = 'intake' AND "assignment_id" IS NULL)
 OR ("kind" IN ('issue', 'return', 'lost', 'damaged') AND "assignment_id" IS NOT NULL)
);
ALTER TABLE "asset_movement" ADD CONSTRAINT "asset_movement_note_check" CHECK (
    "kind" NOT IN ('lost', 'damaged') OR length(btrim("note")) > 0
);

COMMIT;
