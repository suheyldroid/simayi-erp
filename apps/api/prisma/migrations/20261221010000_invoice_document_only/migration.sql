BEGIN;

-- Preserve historical invoice line/delivery evidence without retaining
-- foreign keys to live operational tables or exposing the archive to Prisma.
CREATE SCHEMA "invoice_history";

ALTER TABLE "invoice_delivery"
  DROP CONSTRAINT "invoice_delivery_created_by_id_fkey",
  DROP CONSTRAINT "invoice_delivery_item_id_fkey",
  DROP CONSTRAINT "invoice_delivery_organization_id_branch_id_fkey",
  DROP CONSTRAINT "invoice_delivery_organization_id_fkey",
  DROP CONSTRAINT "invoice_delivery_organization_id_invoice_id_fkey";

ALTER TABLE "invoice_line"
  DROP CONSTRAINT "invoice_line_item_id_fkey",
  DROP CONSTRAINT "invoice_line_organization_id_fkey",
  DROP CONSTRAINT "invoice_line_organization_id_invoice_id_fkey";

ALTER TABLE "invoice_delivery" SET SCHEMA "invoice_history";
ALTER TABLE "invoice_line" SET SCHEMA "invoice_history";

-- AlterTable
ALTER TABLE "invoice" ADD COLUMN     "document_id" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "media_file_organization_id_id_key" ON "media_file"("organization_id", "id");
CREATE UNIQUE INDEX "invoice_organization_id_document_id_key" ON "invoice"("organization_id", "document_id");

-- AddForeignKey
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_organization_id_document_id_fkey"
  FOREIGN KEY ("organization_id", "document_id") REFERENCES "media_file"("organization_id", "id")
  ON DELETE RESTRICT ON UPDATE NO ACTION;

ALTER TABLE "media_file" DROP CONSTRAINT "media_file_purpose_check";
ALTER TABLE "media_file" ADD CONSTRAINT "media_file_purpose_check"
  CHECK ("purpose" IN (
    'organization-logo', 'item-image', 'supplier-image', 'sales-batch-workbook',
    'user-avatar', 'invoice-document'
  ));

COMMIT;
