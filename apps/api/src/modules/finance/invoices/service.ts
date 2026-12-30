import { Prisma } from "../../../../prisma/generated/prisma/client";
import createError from "http-errors";
import { Decimal, decimal } from "@/lib/decimal";
import { prisma } from "@/lib/prisma";
import type { TenantActor } from "@/lib/tenant";
import { MediaFilesService } from "../../media/service";
import {
  invoiceStatus,
  ledgerKind,
  transactionKind,
  transactionStatus,
  type Database,
  type LedgerRecord,
} from "../model";
import { FinanceService } from "../service";
import { InvoicesFormatter } from "./formatter";
import {
  invoiceDetailSelect,
  invoiceDiscountType,
  invoiceDiscountTypeValues,
  invoiceDocumentTypeValues,
  invoiceKind,
  invoiceKindName,
  invoiceKindValues,
  invoiceStatusValues,
  invoiceSummarySelect,
  type InvoiceDetailRecord,
  type InvoicesModel,
} from "./model";

/** DECIMAL(19,6) holds at most 13 integer digits. */
const maximumMoney = new Decimal(10).pow(13);
const purchaseOrderDocumentRequired =
  "A PDF document is required for an invoice linked to a purchase order";

type EditableBody = Omit<InvoicesModel["patchBody"], "version">;

type ParsedEditable = {
  supplierUuid: string;
  purchaseOrderUuid: string | null;
  documentUuid: string | null | undefined;
  fields: Pick<
    InvoiceDetailRecord,
    | "number"
    | "kind"
    | "documentType"
    | "date"
    | "dueDate"
    | "notes"
    | "subtotal"
    | "discountType"
    | "discountPercent"
    | "discountAmount"
    | "discountTotal"
    | "vatTotal"
    | "total"
    | "depositOffset"
    | "payableTotal"
  >;
};

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

export abstract class InvoicesService {
  // --------------------------------------------------------------- reads

  static async index(
    actor: TenantActor,
    query: InvoicesModel["query"],
  ): Promise<InvoicesModel["list"]> {
    const organizationId = actor.organizationId;
    const search = query.search?.trim();
    const where: Prisma.InvoiceWhereInput = {
      organizationId,
      ...(query.kind === undefined
        ? {}
        : { kind: invoiceKindValues[query.kind] }),
      ...(query.status === undefined
        ? {}
        : { status: invoiceStatusValues[query.status] }),
      ...(search
        ? {
            OR: [
              { number: { contains: search, mode: "insensitive" } },
              {
                supplier: {
                  name: { contains: search, mode: "insensitive" },
                },
              },
              {
                purchaseOrder: {
                  reference: { contains: search, mode: "insensitive" },
                },
              },
            ],
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.invoice.findMany({
        where,
        select: invoiceSummarySelect,
        orderBy: [{ date: "desc" }, { id: "desc" }],
        take: query.limit,
        skip: query.offset,
      }),
      prisma.invoice.count({ where }),
    ]);
    return {
      items: rows.map((row) => InvoicesFormatter.toSummary(row)),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  static async show(
    actor: TenantActor,
    uuid: string,
  ): Promise<InvoicesModel["detail"]> {
    const row = await prisma.invoice.findFirst({
      where: { organizationId: actor.organizationId, uuid },
      select: invoiceDetailSelect,
    });
    if (!row) throw new createError.NotFound("Invoice was not found");
    return InvoicesFormatter.toDetail(row);
  }

  static uploadDocument(
    actor: TenantActor,
    file: File,
  ): Promise<InvoicesModel["document"]> {
    return MediaFilesService.storeTemporaryInvoiceDocument(actor, file);
  }

  static downloadDocument(actor: TenantActor, uuid: string) {
    return MediaFilesService.readInvoiceDocument(
      actor.organizationId,
      uuid.toLowerCase(),
    );
  }

  // -------------------------------------------------------------- drafts

  static async store(
    actor: TenantActor,
    body: InvoicesModel["storeBody"],
  ): Promise<InvoicesModel["detail"]> {
    const organizationId = actor.organizationId;
    const requestKey = body.requestKey.trim();
    const parsed = InvoicesService.parseEditable(body);
    try {
      return await prisma.$transaction(async (db) => {
        const replayed = await db.invoice.findFirst({
          where: { organizationId, requestKey },
          select: invoiceDetailSelect,
        });
        if (replayed) return InvoicesService.replayDetail(replayed, parsed);
        const prepared = await InvoicesService.prepare(
          db,
          organizationId,
          parsed,
        );
        const created = await db.invoice.create({
          data: {
            organizationId,
            ...prepared,
            documentId: null,
            status: invoiceStatus.draft,
            requestKey,
            createdById: actor.userId,
          },
          select: { id: true, uuid: true },
        });
        if (parsed.documentUuid != null)
          return InvoicesService.setDocument(
            db,
            actor,
            created,
            parsed.documentUuid,
          );
        return InvoicesService.loadDetail(db, organizationId, created.id);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        const replayed = await prisma.invoice.findFirst({
          where: { organizationId, requestKey },
          select: invoiceDetailSelect,
        });
        if (replayed) return InvoicesService.replayDetail(replayed, parsed);
        await InvoicesService.checkDuplicateNumber(
          organizationId,
          parsed.fields.number,
        );
      }
      throw error;
    }
  }

  static async update(
    actor: TenantActor,
    uuid: string,
    body: InvoicesModel["patchBody"],
  ): Promise<InvoicesModel["detail"]> {
    const organizationId = actor.organizationId;
    const parsed = InvoicesService.parseEditable(body);
    try {
      return await prisma.$transaction(async (db) => {
        const existing = await db.invoice.findFirst({
          where: { organizationId, uuid },
          select: invoiceDetailSelect,
        });
        if (!existing) throw new createError.NotFound("Invoice was not found");
        if (existing.status !== invoiceStatus.draft)
          throw new createError.Conflict(
            "Only a draft invoice can be edited; a posted or cancelled invoice is immutable",
          );
        if (existing.version !== body.version)
          throw new createError.Conflict(
            "The invoice was updated by someone else. Reload and try again.",
          );
        const prepared = await InvoicesService.prepare(
          db,
          organizationId,
          parsed,
          existing,
        );
        const saved = await db.invoice.updateMany({
          where: {
            organizationId,
            id: existing.id,
            version: body.version,
            status: invoiceStatus.draft,
          },
          data: {
            ...prepared,
            version: { increment: 1 },
          },
        });
        if (saved.count !== 1)
          throw new createError.Conflict(
            "The invoice was updated by someone else. Reload and try again.",
          );
        const documentUuid = existing.document?.uuid ?? null;
        if (
          parsed.documentUuid !== undefined &&
          parsed.documentUuid !== documentUuid
        ) {
          if (documentUuid !== null)
            await MediaFilesService.releaseInvoiceDocument(
              db,
              organizationId,
              existing.uuid,
            );
          return InvoicesService.setDocument(
            db,
            actor,
            existing,
            parsed.documentUuid,
          );
        }
        return InvoicesService.loadDetail(db, organizationId, existing.id);
      });
    } catch (error) {
      if (isUniqueViolation(error))
        await InvoicesService.checkDuplicateNumber(
          organizationId,
          parsed.fields.number,
          uuid,
        );
      throw error;
    }
  }

  static async cancel(
    actor: TenantActor,
    uuid: string,
    body: InvoicesModel["versionBody"],
  ): Promise<InvoicesModel["detail"]> {
    const organizationId = actor.organizationId;
    return prisma.$transaction(async (db) => {
      const existing = await db.invoice.findFirst({
        where: { organizationId, uuid },
        select: invoiceDetailSelect,
      });
      if (!existing) throw new createError.NotFound("Invoice was not found");
      if (existing.status === invoiceStatus.cancelled)
        throw new createError.Conflict("This invoice is already cancelled");
      if (existing.status !== invoiceStatus.draft)
        throw new createError.Conflict(
          "Only a draft invoice can be cancelled; a posted invoice is immutable",
        );
      if (existing.version !== body.version)
        throw new createError.Conflict(
          "The invoice was updated by someone else. Reload and try again.",
        );
      const saved = await db.invoice.updateMany({
        where: {
          organizationId,
          id: existing.id,
          version: body.version,
          status: invoiceStatus.draft,
        },
        data: {
          status: invoiceStatus.cancelled,
          version: { increment: 1 },
        },
      });
      if (saved.count !== 1)
        throw new createError.Conflict(
          "The invoice was updated by someone else. Reload and try again.",
        );
      return InvoicesService.loadDetail(db, organizationId, existing.id);
    });
  }

  // ---------------------------------------------------------------- post

  static async post(
    actor: TenantActor,
    uuid: string,
    body: InvoicesModel["versionBody"],
  ): Promise<InvoicesModel["detail"]> {
    const organizationId = actor.organizationId;
    return FinanceService.write(async (db) => {
      const invoice = await db.invoice.findFirst({
        where: { organizationId, uuid },
        select: invoiceDetailSelect,
      });
      if (!invoice) throw new createError.NotFound("Invoice was not found");
      // A repeated post returns the committed document instead of posting
      // twice; only a draft is actually posted.
      if (invoice.status === invoiceStatus.posted)
        return InvoicesFormatter.toDetail(invoice);
      if (invoice.status !== invoiceStatus.draft)
        throw new createError.Conflict("A cancelled invoice cannot be posted");
      if (invoice.version !== body.version)
        throw new createError.Conflict(
          "The invoice was updated by someone else. Reload and try again.",
        );
      if (invoice.purchaseOrderId !== null && invoice.document === null)
        throw new createError.UnprocessableEntity(
          purchaseOrderDocumentRequired,
        );
      const supplier = await db.supplier.findFirst({
        where: { organizationId, id: invoice.supplierId },
        select: {
          id: true,
          name: true,
          taxId: true,
          line1: true,
          line2: true,
          postalCode: true,
          postalCity: true,
          province: true,
          country: true,
          contactId: true,
          currentLedger: { select: { uuid: true } },
        },
      });
      if (!supplier)
        throw new createError.UnprocessableEntity(
          "The invoice supplier is not available in this organization",
        );
      const payable = await FinanceService.supplierCurrentAccount(
        db,
        actor,
        supplier,
        "invoice",
      );
      let orderReference: string | null = null;
      if (invoice.purchaseOrderId !== null) {
        if (invoice.kind !== invoiceKind.purchase)
          throw new createError.UnprocessableEntity(
            "Only a purchase invoice can link a purchase order",
          );
        const order = await db.purchaseOrder.findFirst({
          where: { organizationId, id: invoice.purchaseOrderId },
          select: { id: true, reference: true, status: true, supplierId: true },
        });
        if (!order)
          throw new createError.UnprocessableEntity(
            "The linked purchase order is not available in this organization",
          );
        if (order.supplierId !== invoice.supplierId)
          throw new createError.UnprocessableEntity(
            "The linked purchase order belongs to a different supplier",
          );
        if (order.status !== 30)
          throw new createError.UnprocessableEntity(
            "Only a completed purchase order can be linked to a purchase invoice",
          );
        const other = await db.invoice.findFirst({
          where: {
            organizationId,
            purchaseOrderId: order.id,
            status: invoiceStatus.posted,
            id: { not: invoice.id },
          },
          select: { uuid: true },
        });
        if (other)
          throw new createError.Conflict(
            "A posted invoice already exists for this purchase order",
          );
        orderReference = order.reference;
      }
      // Freeze the supplier legal identity on the posted document.
      const saved = await db.invoice.updateMany({
        where: {
          organizationId,
          id: invoice.id,
          version: invoice.version,
          status: invoiceStatus.draft,
        },
        data: {
          status: invoiceStatus.posted,
          supplierName: supplier.name,
          supplierTaxId: supplier.taxId,
          supplierLine1: supplier.line1,
          supplierLine2: supplier.line2,
          supplierPostalCode: supplier.postalCode,
          supplierPostalCity: supplier.postalCity,
          supplierProvince: supplier.province,
          supplierCountry: supplier.country,
          version: { increment: 1 },
        },
      });
      if (saved.count !== 1)
        throw new createError.Conflict(
          "The invoice was updated by someone else. Reload and try again.",
        );
      await InvoicesService.postEntries(
        db,
        actor,
        invoice,
        supplier.id,
        payable,
        orderReference,
      );
      return InvoicesService.loadDetail(db, organizationId, invoice.id);
    });
  }

  /**
   * Posts the cash-free double-entry rows of one draft. The document's own
   * totals never change: a linked purchase order already posted its payable, so
   * only the difference between this invoice's total and the posted supplier
   * effect of that order is posted, while the refundable deposit offset is
   * always its own balanced row against the technical deposit account.
   */
  private static async postEntries(
    db: Prisma.TransactionClient,
    actor: TenantActor,
    invoice: InvoiceDetailRecord,
    supplierId: number,
    payable: LedgerRecord,
    orderReference: string | null,
  ): Promise<void> {
    const organizationId = actor.organizationId;
    const label = {
      purchase: "Purchase invoice",
      sale: "Sale invoice",
      purchase_return: "Purchase return invoice",
      sale_return: "Sale return invoice",
    }[invoiceKindName(invoice.kind)];
    const mainNote =
      orderReference === null
        ? `${label} ${invoice.number}`
        : `${label} ${invoice.number} (difference against purchase order ${orderReference})`;
    const depositNote = `${label} ${invoice.number} deposit offset`;
    let mainAmount = invoice.total;
    if (invoice.purchaseOrderId !== null) {
      const already = await InvoicesService.supplierNet(
        db,
        organizationId,
        invoice.purchaseOrderId,
        payable.id,
      );
      mainAmount = invoice.total.sub(already);
    }
    const occurredAt = invoice.date;
    const purchaseOrderId = invoice.purchaseOrderId;
    const purchase = () =>
      FinanceService.technicalLedger(db, organizationId, ledgerKind.purchase);
    const income = () =>
      FinanceService.technicalLedger(db, organizationId, ledgerKind.income);
    const enter = async (
      kind: number,
      debit: LedgerRecord,
      credit: LedgerRecord,
      amount: Prisma.Decimal,
      note: string,
    ) => {
      await FinanceService.invoiceEntry(db, actor, {
        kind,
        invoiceId: invoice.id,
        debit,
        credit,
        amount,
        occurredAt,
        note,
        supplierId,
        purchaseOrderId,
        branchId: null,
      });
    };
    const main = (debit: LedgerRecord, credit: LedgerRecord) => {
      if (mainAmount.isZero()) return Promise.resolve();
      return mainAmount.gt(0)
        ? enter(
            InvoicesService.entryKind(invoice.kind),
            debit,
            credit,
            mainAmount,
            mainNote,
          )
        : enter(
            InvoicesService.entryKind(invoice.kind),
            credit,
            debit,
            mainAmount.neg(),
            mainNote,
          );
    };
    switch (invoice.kind) {
      case invoiceKind.purchase:
        await main(await purchase(), payable);
        break;
      case invoiceKind.sale:
        await main(payable, await income());
        break;
      case invoiceKind.purchaseReturn:
        await main(payable, await purchase());
        break;
      case invoiceKind.saleReturn:
        await main(await income(), payable);
        break;
      default:
        throw new createError.InternalServerError("Unknown invoice kind");
    }
    if (invoice.depositOffset.isZero()) return;
    const depositPaid = () =>
      FinanceService.technicalLedger(
        db,
        organizationId,
        ledgerKind.depositPaid,
      );
    const depositHeld = () =>
      FinanceService.technicalLedger(
        db,
        organizationId,
        ledgerKind.depositHeld,
      );
    // A purchase or a sale return reduces what we owe: debit supplier, credit
    // the deposit we paid. A sale or a purchase return reduces what is owed to
    // us: credit supplier, debit the deposit we hold.
    if (
      invoice.kind === invoiceKind.purchase ||
      invoice.kind === invoiceKind.saleReturn
    )
      await enter(
        transactionKind.depositOffset,
        payable,
        await depositPaid(),
        invoice.depositOffset,
        depositNote,
      );
    else
      await enter(
        transactionKind.depositOffset,
        await depositHeld(),
        payable,
        invoice.depositOffset,
        depositNote,
      );
  }

  // -------------------------------------------------------------- helpers

  /** Parses every editable value exactly, without any database read. */
  private static parseEditable(body: EditableBody): ParsedEditable {
    const number = body.number.trim();
    if (number === "")
      throw new createError.UnprocessableEntity(
        "The invoice number is required",
      );
    const discountType = invoiceDiscountTypeValues[body.discountType];
    const discountValue =
      discountType === invoiceDiscountType.percent
        ? decimal(body.discountValue, 2, 3)
        : decimal(body.discountValue, 6, 13);
    if (discountType === invoiceDiscountType.percent && discountValue.gt(100))
      throw new createError.UnprocessableEntity(
        "The discount percent cannot exceed 100",
      );
    if (discountType === invoiceDiscountType.none && !discountValue.isZero())
      throw new createError.UnprocessableEntity(
        "A discount value requires the percent or amount discount type",
      );
    const subtotal = decimal(body.subtotal, 6, 13);
    const vatTotal = decimal(body.vatTotal, 6, 13);
    const depositOffset = decimal(body.depositOffset, 6, 13);
    const discountPercent =
      discountType === invoiceDiscountType.percent ? discountValue : null;
    const discountAmount =
      discountType === invoiceDiscountType.amount ? discountValue : null;
    const discountTotal =
      discountPercent !== null
        ? subtotal
            .mul(discountPercent)
            .div(100)
            .toDecimalPlaces(6, Decimal.ROUND_HALF_UP)
        : discountValue;
    if (discountTotal.gt(subtotal))
      throw new createError.UnprocessableEntity(
        "The invoice discount cannot exceed the invoice subtotal",
      );
    const total = subtotal.sub(discountTotal).add(vatTotal);
    if (total.gte(maximumMoney))
      throw new createError.UnprocessableEntity(
        "Invoice total exceeds the supported amount",
      );
    if (depositOffset.gt(total))
      throw new createError.UnprocessableEntity(
        "The deposit offset cannot exceed the invoice total",
      );
    return {
      supplierUuid: body.supplierUuid.toLowerCase(),
      purchaseOrderUuid: body.purchaseOrderUuid?.toLowerCase() ?? null,
      documentUuid: body.documentUuid?.toLowerCase() ?? body.documentUuid,
      fields: {
        number,
        kind: invoiceKindValues[body.kind],
        documentType: invoiceDocumentTypeValues[body.documentType],
        date: FinanceService.day(body.date),
        dueDate:
          body.dueDate === null ? null : FinanceService.day(body.dueDate),
        notes: body.notes.trim(),
        subtotal,
        discountType,
        discountPercent,
        discountAmount,
        discountTotal,
        vatTotal,
        total,
        depositOffset,
        payableTotal: total.sub(depositOffset),
      },
    };
  }

  /** Resolves the draft supplier and validates the optional order link. */
  private static async prepare(
    db: Database,
    organizationId: string,
    parsed: ParsedEditable,
    existing?: InvoiceDetailRecord,
  ) {
    const supplier = await db.supplier.findFirst({
      where: { organizationId, uuid: parsed.supplierUuid },
      select: {
        id: true,
        name: true,
        taxId: true,
        line1: true,
        line2: true,
        postalCode: true,
        postalCity: true,
        province: true,
        country: true,
      },
    });
    if (!supplier) throw new createError.NotFound("Supplier was not found");
    let purchaseOrderId: number | null = null;
    if (parsed.purchaseOrderUuid !== null) {
      if (parsed.fields.kind !== invoiceKind.purchase)
        throw new createError.UnprocessableEntity(
          "Only a purchase invoice can link a purchase order",
        );
      const documentUuid =
        parsed.documentUuid === undefined
          ? existing?.document?.uuid
          : parsed.documentUuid;
      // A legacy draft may retain its existing order link without a PDF, but
      // cannot establish a new link or remove the PDF that supports the link.
      if (
        documentUuid == null &&
        (parsed.purchaseOrderUuid !== existing?.purchaseOrder?.uuid ||
          existing?.document != null)
      )
        throw new createError.UnprocessableEntity(
          purchaseOrderDocumentRequired,
        );
      const order = await db.purchaseOrder.findFirst({
        where: { organizationId, uuid: parsed.purchaseOrderUuid },
        select: { id: true, supplierId: true, status: true },
      });
      if (!order)
        throw new createError.NotFound("Purchase order was not found");
      if (order.supplierId !== supplier.id)
        throw new createError.UnprocessableEntity(
          "The linked purchase order belongs to a different supplier",
        );
      if (order.status !== 30)
        throw new createError.UnprocessableEntity(
          "Only a completed purchase order can be linked to a purchase invoice",
        );
      const posted = await db.invoice.findFirst({
        where: {
          organizationId,
          purchaseOrderId: order.id,
          status: invoiceStatus.posted,
        },
        select: { uuid: true },
      });
      if (posted)
        throw new createError.Conflict(
          "A posted invoice already exists for this purchase order",
        );
      purchaseOrderId = order.id;
    }
    return {
      ...parsed.fields,
      supplierId: supplier.id,
      purchaseOrderId,
      supplierName: supplier.name,
      supplierTaxId: supplier.taxId,
      supplierLine1: supplier.line1,
      supplierLine2: supplier.line2,
      supplierPostalCode: supplier.postalCode,
      supplierPostalCity: supplier.postalCity,
      supplierProvince: supplier.province,
      supplierCountry: supplier.country,
    };
  }

  private static async setDocument(
    db: Prisma.TransactionClient,
    actor: TenantActor,
    invoice: { id: number; uuid: string },
    documentUuid: string | null,
  ): Promise<InvoicesModel["detail"]> {
    const organizationId = actor.organizationId;
    const documentId =
      documentUuid === null
        ? null
        : await MediaFilesService.claimInvoiceDocument(
            db,
            actor,
            documentUuid,
            invoice.uuid,
          );
    const row = await db.invoice.update({
      where: { organizationId_id: { organizationId, id: invoice.id } },
      data: { documentId },
      select: invoiceDetailSelect,
    });
    return InvoicesFormatter.toDetail(row);
  }

  private static async checkDuplicateNumber(
    organizationId: string,
    number: string,
    uuid?: string,
  ): Promise<void> {
    const existing = await prisma.invoice.findFirst({
      where: {
        organizationId,
        number,
        ...(uuid === undefined ? {} : { uuid: { not: uuid } }),
      },
      select: { id: true },
    });
    if (existing)
      throw new createError.Conflict(
        "This invoice number is already used in this organization",
      );
  }

  /**
   * Signed supplier-current-account purchase-debt effect already booked by one
   * order. Only the original purchase-debt rows (`kind = 60`) are summed;
   * migrated settlement payments (`kind = 40`) also carry `purchaseOrderId`
   * and must not erase the booked debt or a linked invoice would double-post
   * it.
   */
  private static async supplierNet(
    db: Database,
    organizationId: string,
    purchaseOrderId: number,
    ledgerId: number,
  ): Promise<Prisma.Decimal> {
    const scope = {
      organizationId,
      purchaseOrderId,
      status: transactionStatus.posted,
      invoiceId: null,
      kind: transactionKind.purchase,
    } satisfies Prisma.TransactionWhereInput;
    const [credits, debits] = await Promise.all([
      db.transaction.aggregate({
        where: { ...scope, creditLedgerId: ledgerId },
        _sum: { amount: true },
      }),
      db.transaction.aggregate({
        where: { ...scope, debitLedgerId: ledgerId },
        _sum: { amount: true },
      }),
    ]);
    return (credits._sum.amount ?? new Decimal(0)).minus(
      debits._sum.amount ?? new Decimal(0),
    );
  }

  private static entryKind(kind: number): number {
    switch (kind) {
      case invoiceKind.purchase:
        return transactionKind.purchaseInvoice;
      case invoiceKind.sale:
        return transactionKind.saleInvoice;
      case invoiceKind.purchaseReturn:
        return transactionKind.purchaseReturn;
      case invoiceKind.saleReturn:
        return transactionKind.saleReturn;
      default:
        throw new createError.InternalServerError("Unknown invoice kind");
    }
  }

  private static async loadDetail(
    db: Database,
    organizationId: string,
    id: number,
  ): Promise<InvoicesModel["detail"]> {
    const row = await db.invoice.findUnique({
      where: { organizationId_id: { organizationId, id } },
      select: invoiceDetailSelect,
    });
    if (!row)
      throw new createError.InternalServerError(
        "The invoice could not be read back",
      );
    return InvoicesFormatter.toDetail(row);
  }

  /** Compares the committed draft with a repeated create request. */
  private static replayDetail(
    record: InvoiceDetailRecord,
    parsed: ParsedEditable,
  ): InvoicesModel["detail"] {
    const mismatch = () =>
      new createError.Conflict(
        "This request key belongs to a different invoice",
      );
    if (record.supplier.uuid !== parsed.supplierUuid) throw mismatch();
    const fields = parsed.fields;
    if (
      record.number !== fields.number ||
      record.kind !== fields.kind ||
      record.documentType !== fields.documentType ||
      record.discountType !== fields.discountType ||
      record.date.getTime() !== fields.date.getTime() ||
      record.dueDate?.getTime() !== fields.dueDate?.getTime() ||
      record.notes !== fields.notes ||
      (record.purchaseOrder?.uuid ?? null) !== parsed.purchaseOrderUuid ||
      (record.document?.uuid ?? null) !== (parsed.documentUuid ?? null) ||
      !record.subtotal.eq(fields.subtotal) ||
      !record.discountTotal.eq(fields.discountTotal) ||
      !record.vatTotal.eq(fields.vatTotal) ||
      !record.total.eq(fields.total) ||
      !record.depositOffset.eq(fields.depositOffset) ||
      !record.payableTotal.eq(fields.payableTotal)
    )
      throw mismatch();
    if (
      fields.discountPercent !== null &&
      !record.discountPercent?.eq(fields.discountPercent)
    )
      throw mismatch();
    if (
      fields.discountAmount !== null &&
      !record.discountAmount?.eq(fields.discountAmount)
    )
      throw mismatch();
    return InvoicesFormatter.toDetail(record);
  }
}
