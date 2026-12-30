import { Prisma } from "../../../prisma/generated/prisma/client";
import createError from "http-errors";
import { Decimal, decimal } from "@/lib/decimal";
import { prisma } from "@/lib/prisma";
import type { TenantActor } from "@/lib/tenant";
import { OrderService } from "../order/service";
import { FinanceFormatter } from "./formatter";
import {
  cashLedgerKinds,
  ledgerKind,
  ledgerSelect,
  reservationStatus,
  transactionKind,
  transactionSelect,
  transactionStatus,
  type Database,
  type FinanceModel,
  type LedgerRecord,
  type TransactionRecord,
} from "./model";

/** One validated money input, exact and never a JavaScript number. */
type MoneyAmount = Prisma.Decimal;

/** Everything that makes two requests the same intent, compared on replay. */
type TransactionIntent = {
  kind: number;
  status: number;
  debitLedgerId: number;
  creditLedgerId: number;
  amount: MoneyAmount;
  occurredAt: Date;
  note: string;
  buildId: number | null;
  supplierId: number | null;
  purchaseOrderId: number | null;
  invoiceId: number | null;
};

type TransactionInput = Omit<
  TransactionIntent,
  "debitLedgerId" | "creditLedgerId" | "invoiceId"
> & {
  debit: LedgerRecord;
  credit: LedgerRecord;
  requestKey: string | null;
  /** Source branch; omitted means the request context branch. */
  branchId?: number | null;
  /** Invoice provenance; only invoice posting sets it. */
  invoiceId?: number | null;
};

/** Internal counterpart accounts, created on demand by the posting path. */
type TechnicalLedgerKind =
  | typeof ledgerKind.income
  | typeof ledgerKind.expense
  | typeof ledgerKind.purchase
  | typeof ledgerKind.depositPaid
  | typeof ledgerKind.depositHeld;

const technicalNames: Record<TechnicalLedgerKind, string> = {
  income: "Income",
  expense: "Expenses",
  purchase: "Purchases",
  deposit_paid: "Deposits paid",
  deposit_held: "Deposits held",
};

const supplierAccountUse = {
  payment: "payments can be recorded",
  purchase: "the purchase can post its payable",
  invoice: "the invoice can post",
} as const;

export abstract class FinanceService {
  /**
   * Advisory lock taken after every existing business lock (catalog 814203,
   * recipes 814204, stock 814205, order 814206, branch 814209). No transaction
   * acquires a catalog, recipe, stock or order lock after this one.
   */
  static async lock(db: Prisma.TransactionClient): Promise<void> {
    // pg_advisory_xact_lock returns void; execute it without a result row.
    await db.$executeRaw(
      Prisma.sql`SELECT pg_advisory_xact_lock(814207::bigint)`,
    );
  }

  static async write<T>(
    run: (db: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return prisma.$transaction(
      async (db) => {
        await FinanceService.lock(db);
        return run(db);
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        timeout: 20000,
      },
    );
  }

  /** Exact positive money value with at most 6 fraction and 13 integer digits. */
  static money(value: string): MoneyAmount {
    const parsed = decimal(value.trim(), 6, 13);
    if (parsed.isZero())
      throw new createError.UnprocessableEntity("Amount must not be zero");
    if (parsed.lt(0))
      throw new createError.UnprocessableEntity(
        "Amount must be greater than zero",
      );
    return parsed;
  }

  static day(value: string): Date {
    return OrderService.day(value);
  }

  static today(): Date {
    return OrderService.today();
  }

  static requestKey(value: string): string {
    const key = value.trim();
    if (key === "")
      throw new createError.UnprocessableEntity("A request key is required");
    return key;
  }

  /**
   * Ledgers this organization may read in the current request context: its own
   * company accounts, its branch accounts (only the active branch's when a
   * branch context is selected) and contact current accounts shared with it.
   */
  private static scope(actor: TenantActor): Prisma.LedgerWhereInput {
    return {
      OR: [
        { ownerOrganizationId: actor.organizationId },
        actor.branchId === null
          ? { ownerBranch: { is: { organizationId: actor.organizationId } } }
          : { ownerBranchId: actor.branchId },
        { organizations: { some: { id: actor.organizationId } } },
      ],
    };
  }

  static async resolveLedger(
    db: Database,
    actor: TenantActor,
    uuid: string,
  ): Promise<LedgerRecord> {
    const row = await db.ledger.findFirst({
      where: { uuid, ...FinanceService.scope(actor) },
      select: ledgerSelect,
    });
    if (!row) throw new createError.NotFound("Ledger was not found");
    return row;
  }

  /**
   * An inactive account keeps all its history readable but rejects new money.
   * This is checked after request-key replay so a retried request still returns
   * its original transaction.
   */
  static assertActive(row: LedgerRecord): void {
    if (!row.active)
      throw new createError.UnprocessableEntity(
        `The account ${row.name} is inactive and cannot receive new transactions`,
      );
  }

  /**
   * New money must hit a real cash or bank account. The migrated `legacy` cash
   * account keeps its history readable and is counted in balances, but it is
   * never a valid destination for new income, expense, payment or receipt.
   */
  static assertCashLedger(row: LedgerRecord): void {
    if (row.kind !== ledgerKind.cash && row.kind !== ledgerKind.bank)
      throw new createError.UnprocessableEntity(
        "A real cash or bank account is required for this action; the legacy cash account only carries migrated history",
      );
  }

  static assertPair(debit: LedgerRecord, credit: LedgerRecord): void {
    if (debit.id === credit.id)
      throw new createError.UnprocessableEntity(
        "The debit and credit accounts must be two different accounts",
      );
  }

  /** The one internal counterpart account of this company and kind. */
  static async technicalLedger(
    db: Prisma.TransactionClient,
    organizationId: string,
    kind: TechnicalLedgerKind,
  ): Promise<LedgerRecord> {
    const existing = await db.ledger.findFirst({
      where: { ownerOrganizationId: organizationId, kind },
      select: ledgerSelect,
    });
    if (existing !== null) {
      if (!existing.active)
        throw new createError.UnprocessableEntity(
          `The internal ${existing.name} account is inactive; a platform administrator must reactivate it before money can be recorded`,
        );
      return existing;
    }
    return db.ledger.create({
      data: {
        name: technicalNames[kind],
        kind,
        ownerOrganizationId: organizationId,
      },
      select: ledgerSelect,
    });
  }

  /**
   * Replays the original transaction of a repeated request key, or rejects the
   * key when the full intent differs. Comparing every normalized field (not
   * just the kind) keeps a retry from being mistaken for a new entry.
   */
  static async replay(
    db: Database,
    organizationId: string,
    requestKey: string,
    intent: TransactionIntent,
  ): Promise<TransactionRecord | null> {
    const row = await db.transaction.findFirst({
      where: { organizationId, requestKey },
      select: transactionSelect,
    });
    if (!row) return null;
    const same =
      row.kind === intent.kind &&
      row.status === intent.status &&
      row.debitLedgerId === intent.debitLedgerId &&
      row.creditLedgerId === intent.creditLedgerId &&
      row.amount.eq(intent.amount) &&
      row.occurredAt.getTime() === intent.occurredAt.getTime() &&
      row.note === intent.note &&
      row.buildId === intent.buildId &&
      row.supplierId === intent.supplierId &&
      row.purchaseOrderId === intent.purchaseOrderId &&
      row.invoiceId === intent.invoiceId;
    if (!same)
      throw new createError.Conflict(
        "This request key belongs to a different transaction",
      );
    return row;
  }

  /**
   * Creates one posted (or draft) transaction after replaying an identical
   * request key. `validate` runs only for a genuinely new request, so a replay
   * still returns its original even after the underlying limits changed.
   */
  private static async create(
    db: Prisma.TransactionClient,
    actor: TenantActor,
    input: TransactionInput,
    validate?: () => Promise<void>,
  ): Promise<TransactionRecord> {
    const intent: TransactionIntent = {
      kind: input.kind,
      status: input.status,
      debitLedgerId: input.debit.id,
      creditLedgerId: input.credit.id,
      amount: input.amount,
      occurredAt: input.occurredAt,
      note: input.note,
      buildId: input.buildId,
      supplierId: input.supplierId,
      purchaseOrderId: input.purchaseOrderId,
      invoiceId: input.invoiceId ?? null,
    };
    if (input.requestKey !== null) {
      const replayed = await FinanceService.replay(
        db,
        actor.organizationId,
        input.requestKey,
        intent,
      );
      if (replayed) return replayed;
    }
    if (validate) await validate();
    FinanceService.assertActive(input.debit);
    FinanceService.assertActive(input.credit);
    return db.transaction.create({
      data: {
        organizationId: actor.organizationId,
        branchId:
          input.branchId === undefined ? actor.branchId : input.branchId,
        debitLedgerId: input.debit.id,
        creditLedgerId: input.credit.id,
        amount: input.amount,
        status: input.status,
        kind: input.kind,
        occurredAt: input.occurredAt,
        note: input.note,
        requestKey: input.requestKey,
        buildId: input.buildId,
        supplierId: input.supplierId,
        purchaseOrderId: input.purchaseOrderId,
        invoiceId: input.invoiceId ?? null,
        createdById: actor.userId,
      },
      select: transactionSelect,
    });
  }

  // ---------------------------------------------------------------- reads

  /**
   * One cash-free invoice posting row. The caller owns the finance
   * transaction (the finance lock is already held), has resolved both
   * accounts; this only runs the shared pair and activation guards and inserts
   * the posted entry with its invoice provenance. Invoice rows carry no request key
   * because the invoice state guard, not a transaction key, makes a repeated
   * post idempotent.
   */
  static async invoiceEntry(
    db: Prisma.TransactionClient,
    actor: TenantActor,
    input: {
      kind: number;
      invoiceId: number;
      debit: LedgerRecord;
      credit: LedgerRecord;
      amount: MoneyAmount;
      occurredAt: Date;
      note: string;
      supplierId: number;
      purchaseOrderId: number | null;
      branchId: number | null;
    },
  ): Promise<TransactionRecord> {
    FinanceService.assertPair(input.debit, input.credit);
    return FinanceService.create(db, actor, {
      kind: input.kind,
      status: transactionStatus.posted,
      debit: input.debit,
      credit: input.credit,
      amount: input.amount,
      occurredAt: input.occurredAt,
      note: input.note,
      requestKey: null,
      buildId: null,
      supplierId: input.supplierId,
      purchaseOrderId: input.purchaseOrderId,
      branchId: input.branchId,
      invoiceId: input.invoiceId,
    });
  }

  static async summary(actor: TenantActor): Promise<FinanceModel["summary"]> {
    const organizationId = actor.organizationId;
    const cash = [...cashLedgerKinds];
    const [inflow, outflow, held, movementCount, pendingPricingCount, [due]] =
      await prisma.$transaction(
        [
          prisma.transaction.aggregate({
            where: {
              organizationId,
              status: transactionStatus.posted,
              debitLedger: { kind: { in: cash } },
            },
            _sum: { amount: true },
          }),
          prisma.transaction.aggregate({
            where: {
              organizationId,
              status: transactionStatus.posted,
              creditLedger: { kind: { in: cash } },
            },
            _sum: { amount: true },
          }),
          prisma.purchaseReservation.aggregate({
            where: { organizationId, status: reservationStatus.onHold },
            _sum: { amount: true },
          }),
          prisma.transaction.count({
            where: { organizationId, status: transactionStatus.posted },
          }),
          prisma.purchaseReservation.count({
            where: {
              organizationId,
              status: reservationStatus.onHold,
              pricingIncomplete: true,
            },
          }),
          prisma.$queryRaw<
            [
              {
                supplierPayable: Prisma.Decimal;
                salesReceivable: Prisma.Decimal;
              },
            ]
          >`
            WITH supplier_accounts AS (
              SELECT DISTINCT current_ledger_id AS id
              FROM supplier
              WHERE organization_id = ${organizationId}
                AND current_ledger_id IS NOT NULL
            ), supplier_entries AS (
              SELECT account.id, entry.amount
              FROM supplier_accounts account
              JOIN finance_transaction entry ON entry.credit_ledger_id = account.id
              WHERE entry.organization_id = ${organizationId}
                AND entry.status = ${transactionStatus.posted}
              UNION ALL
              SELECT account.id, -entry.amount
              FROM supplier_accounts account
              JOIN finance_transaction entry ON entry.debit_ledger_id = account.id
              WHERE entry.organization_id = ${organizationId}
                AND entry.status = ${transactionStatus.posted}
            ), supplier_balances AS (
              SELECT SUM(amount) AS payable FROM supplier_entries GROUP BY id
            ), collections AS (
              SELECT build_id, SUM(amount) AS collected
              FROM finance_transaction
              WHERE organization_id = ${organizationId}
                AND status = ${transactionStatus.posted}
                AND kind = ${transactionKind.saleReceipt}
                AND build_id IS NOT NULL
              GROUP BY build_id
            )
            SELECT
              (SELECT COALESCE(SUM(payable), 0) FROM supplier_balances
                WHERE payable > 0) AS "supplierPayable",
              (SELECT COALESCE(SUM(GREATEST(0, sale.total_price - COALESCE(c.collected, 0))), 0)
                FROM build sale LEFT JOIN collections c ON c.build_id = sale.id
                WHERE sale.organization_id = ${organizationId}
                  AND sale.total_price IS NOT NULL) AS "salesReceivable"
          `,
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
    const balance = (inflow._sum.amount ?? new Decimal(0)).minus(
      outflow._sum.amount ?? new Decimal(0),
    );
    const onHold = held._sum.amount ?? new Decimal(0);
    return {
      balance: balance.toString(),
      onHold: onHold.toString(),
      availableBalance: balance.minus(onHold).toString(),
      supplierPayable: due.supplierPayable.toString(),
      salesReceivable: due.salesReceivable.toString(),
      movementCount,
      pendingPricingCount,
    };
  }

  static async ledgerIndex(
    actor: TenantActor,
    query: FinanceModel["query"],
  ): Promise<FinanceModel["ledgerList"]> {
    const search = query.search?.trim();
    const where: Prisma.LedgerWhereInput = {
      ...FinanceService.scope(actor),
      ...(search
        ? {
            AND: [
              {
                OR: [
                  { name: { contains: search, mode: "insensitive" } },
                  {
                    ownerContact: {
                      displayName: { contains: search, mode: "insensitive" },
                    },
                  },
                ],
              },
            ],
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.ledger.findMany({
        where,
        select: ledgerSelect,
        orderBy: [{ kind: "asc" }, { name: "asc" }, { id: "asc" }],
        take: query.limit,
        skip: query.offset,
      }),
      prisma.ledger.count({ where }),
    ]);
    const balances = await FinanceService.balances(
      prisma,
      actor.organizationId,
      rows.map((row) => row.id),
    );
    return {
      items: rows.map((row) =>
        FinanceFormatter.toLedger(
          row,
          (balances.get(row.id) ?? new Decimal(0)).toString(),
        ),
      ),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  static async ledgerShow(
    actor: TenantActor,
    uuid: string,
  ): Promise<FinanceModel["ledger"]> {
    const row = await FinanceService.resolveLedger(prisma, actor, uuid);
    const balance = await FinanceService.balance(
      prisma,
      actor.organizationId,
      row.id,
    );
    return FinanceFormatter.toLedger(row, balance.toString());
  }

  /**
   * Exact signed balance of one or more accounts inside one company: posted
   * debits minus credits. Transactions are always scoped by organization, so a
   * shared current account never exposes another company's balance here.
   */
  static async balances(
    db: Database,
    organizationId: string,
    ledgerIds: readonly number[],
  ): Promise<Map<number, MoneyAmount>> {
    if (ledgerIds.length === 0) return new Map();
    const [debits, credits] = await Promise.all([
      db.transaction.groupBy({
        by: ["debitLedgerId"],
        where: {
          organizationId,
          status: transactionStatus.posted,
          debitLedgerId: { in: [...ledgerIds] },
        },
        _sum: { amount: true },
      }),
      db.transaction.groupBy({
        by: ["creditLedgerId"],
        where: {
          organizationId,
          status: transactionStatus.posted,
          creditLedgerId: { in: [...ledgerIds] },
        },
        _sum: { amount: true },
      }),
    ]);
    const debit = new Map(
      debits.map((row) => [
        row.debitLedgerId,
        row._sum.amount ?? new Decimal(0),
      ]),
    );
    const credit = new Map(
      credits.map((row) => [
        row.creditLedgerId,
        row._sum.amount ?? new Decimal(0),
      ]),
    );
    const result = new Map<number, MoneyAmount>();
    for (const id of ledgerIds)
      result.set(
        id,
        (debit.get(id) ?? new Decimal(0)).minus(
          credit.get(id) ?? new Decimal(0),
        ),
      );
    return result;
  }

  static async balance(
    db: Database,
    organizationId: string,
    ledgerId: number,
  ): Promise<MoneyAmount> {
    return (
      (await FinanceService.balances(db, organizationId, [ledgerId])).get(
        ledgerId,
      ) ?? new Decimal(0)
    );
  }

  static async index(
    actor: TenantActor,
    query: FinanceModel["query"],
  ): Promise<FinanceModel["list"]> {
    const organizationId = actor.organizationId;
    const search = query.search?.trim();
    const where: Prisma.TransactionWhereInput = {
      organizationId,
      ...(search
        ? {
            OR: [
              { note: { contains: search, mode: "insensitive" } },
              {
                supplier: {
                  name: { contains: search, mode: "insensitive" },
                },
              },
              {
                build: {
                  reference: { contains: search, mode: "insensitive" },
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
      prisma.transaction.findMany({
        where,
        select: transactionSelect,
        orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
        take: query.limit,
        skip: query.offset,
      }),
      prisma.transaction.count({ where }),
    ]);
    return {
      items: rows.map(FinanceFormatter.toTransaction),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  static async show(
    actor: TenantActor,
    uuid: string,
  ): Promise<FinanceModel["transaction"]> {
    const row = await prisma.transaction.findFirst({
      where: { organizationId: actor.organizationId, uuid },
      select: transactionSelect,
    });
    if (!row) throw new createError.NotFound("Transaction was not found");
    return FinanceFormatter.toTransaction(row);
  }

  static async ledgerTransactions(
    actor: TenantActor,
    uuid: string,
    query: FinanceModel["query"],
  ): Promise<FinanceModel["list"]> {
    const ledger = await FinanceService.resolveLedger(prisma, actor, uuid);
    const where: Prisma.TransactionWhereInput = {
      organizationId: actor.organizationId,
      OR: [{ debitLedgerId: ledger.id }, { creditLedgerId: ledger.id }],
    };
    const [rows, total] = await prisma.$transaction([
      prisma.transaction.findMany({
        where,
        select: transactionSelect,
        orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
        take: query.limit,
        skip: query.offset,
      }),
      prisma.transaction.count({ where }),
    ]);
    return {
      items: rows.map(FinanceFormatter.toTransaction),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  // ------------------------------------------------------- manual entries

  static async store(
    actor: TenantActor,
    body: FinanceModel["storeBody"],
  ): Promise<FinanceModel["transaction"]> {
    const requestKey = FinanceService.requestKey(body.requestKey);
    return FinanceService.write(async (db) => {
      const debit = await FinanceService.resolveLedger(
        db,
        actor,
        body.debitLedgerUuid,
      );
      const credit = await FinanceService.resolveLedger(
        db,
        actor,
        body.creditLedgerUuid,
      );
      FinanceService.assertPair(debit, credit);
      const created = await FinanceService.create(db, actor, {
        kind: transactionKind.transfer,
        status:
          body.status === "draft"
            ? transactionStatus.draft
            : transactionStatus.posted,
        debit,
        credit,
        amount: FinanceService.money(body.amount),
        occurredAt: FinanceService.day(body.date),
        note: body.note?.trim() ?? "",
        requestKey,
        buildId: null,
        supplierId: null,
        purchaseOrderId: null,
      });
      return FinanceFormatter.toTransaction(created);
    });
  }

  /** Edits one draft. A posted row is historical and is never rewritten. */
  static async update(
    actor: TenantActor,
    uuid: string,
    body: FinanceModel["patchBody"],
  ): Promise<FinanceModel["transaction"]> {
    return FinanceService.write(async (db) => {
      const existing = await db.transaction.findFirst({
        where: { organizationId: actor.organizationId, uuid },
        select: transactionSelect,
      });
      if (!existing)
        throw new createError.NotFound("Transaction was not found");
      if (existing.status !== transactionStatus.draft)
        throw new createError.Conflict(
          "Only a draft transaction can be edited; posted history is immutable",
        );
      if (existing.version !== body.version)
        throw new createError.Conflict(
          "The transaction was updated by someone else. Reload and try again.",
        );
      const debit = await FinanceService.resolveLedger(
        db,
        actor,
        body.debitLedgerUuid ?? existing.debitLedger.uuid,
      );
      const credit = await FinanceService.resolveLedger(
        db,
        actor,
        body.creditLedgerUuid ?? existing.creditLedger.uuid,
      );
      FinanceService.assertPair(debit, credit);
      FinanceService.assertActive(debit);
      FinanceService.assertActive(credit);
      const updated = await db.transaction.update({
        where: { id: existing.id },
        data: {
          debitLedgerId: debit.id,
          creditLedgerId: credit.id,
          amount:
            body.amount === undefined
              ? existing.amount
              : FinanceService.money(body.amount),
          occurredAt:
            body.date === undefined
              ? existing.occurredAt
              : FinanceService.day(body.date),
          note: body.note === undefined ? existing.note : body.note.trim(),
          version: { increment: 1 },
        },
        select: transactionSelect,
      });
      return FinanceFormatter.toTransaction(updated);
    });
  }

  static async post(
    actor: TenantActor,
    uuid: string,
    body: FinanceModel["versionBody"],
  ): Promise<FinanceModel["transaction"]> {
    return FinanceService.write(async (db) => {
      const existing = await db.transaction.findFirst({
        where: { organizationId: actor.organizationId, uuid },
        select: transactionSelect,
      });
      if (!existing)
        throw new createError.NotFound("Transaction was not found");
      if (existing.status !== transactionStatus.draft)
        throw new createError.Conflict(
          "Only a draft transaction can be posted",
        );
      if (existing.version !== body.version)
        throw new createError.Conflict(
          "The transaction was updated by someone else. Reload and try again.",
        );
      const debit = await FinanceService.resolveLedger(
        db,
        actor,
        existing.debitLedger.uuid,
      );
      const credit = await FinanceService.resolveLedger(
        db,
        actor,
        existing.creditLedger.uuid,
      );
      FinanceService.assertPair(debit, credit);
      FinanceService.assertActive(debit);
      FinanceService.assertActive(credit);
      const posted = await db.transaction.update({
        where: { id: existing.id },
        data: { status: transactionStatus.posted, version: { increment: 1 } },
        select: transactionSelect,
      });
      return FinanceFormatter.toTransaction(posted);
    });
  }

  static async cancel(
    actor: TenantActor,
    uuid: string,
    body: FinanceModel["versionBody"],
  ): Promise<FinanceModel["transaction"]> {
    return FinanceService.write(async (db) => {
      const existing = await db.transaction.findFirst({
        where: { organizationId: actor.organizationId, uuid },
        select: transactionSelect,
      });
      if (!existing)
        throw new createError.NotFound("Transaction was not found");
      if (existing.status !== transactionStatus.draft)
        throw new createError.Conflict(
          "Only a draft transaction can be cancelled; posted transactions are immutable",
        );
      if (existing.version !== body.version)
        throw new createError.Conflict(
          "The transaction was updated by someone else. Reload and try again.",
        );
      const cancelled = await db.transaction.update({
        where: { id: existing.id },
        data: {
          status: transactionStatus.cancelled,
          version: { increment: 1 },
        },
        select: transactionSelect,
      });
      return FinanceFormatter.toTransaction(cancelled);
    });
  }

  // ------------------------------------------------------- convenience entries

  static async income(
    actor: TenantActor,
    body: FinanceModel["cashMoneyBody"],
  ): Promise<FinanceModel["transaction"]> {
    return FinanceService.cashEntry(actor, transactionKind.income, body, true);
  }

  static async expense(
    actor: TenantActor,
    body: FinanceModel["cashMoneyBody"],
  ): Promise<FinanceModel["transaction"]> {
    return FinanceService.cashEntry(
      actor,
      transactionKind.expense,
      body,
      false,
    );
  }

  private static async cashEntry(
    actor: TenantActor,
    kind: typeof transactionKind.income | typeof transactionKind.expense,
    body: FinanceModel["cashMoneyBody"],
    inflow: boolean,
  ): Promise<FinanceModel["transaction"]> {
    const requestKey = FinanceService.requestKey(body.requestKey);
    return FinanceService.write(async (db) => {
      const cash = await FinanceService.resolveLedger(
        db,
        actor,
        body.cashLedgerUuid,
      );
      FinanceService.assertCashLedger(cash);
      const counterpart = await FinanceService.technicalLedger(
        db,
        actor.organizationId,
        inflow ? ledgerKind.income : ledgerKind.expense,
      );
      const created = await FinanceService.create(db, actor, {
        kind,
        status: transactionStatus.posted,
        debit: inflow ? cash : counterpart,
        credit: inflow ? counterpart : cash,
        amount: FinanceService.money(body.amount),
        occurredAt: FinanceService.day(body.date),
        note: body.note?.trim() ?? "",
        requestKey,
        buildId: null,
        supplierId: null,
        purchaseOrderId: null,
      });
      return FinanceFormatter.toTransaction(created);
    });
  }

  /**
   * Cash collected for one sale: posted debits into cash accounts minus posted
   * credits out of them, scoped to this company and sale.
   */
  static async collected(
    db: Database,
    organizationId: string,
    buildId: number,
  ): Promise<MoneyAmount> {
    const cash = [...cashLedgerKinds];
    const [inflow, outflow] = await Promise.all([
      db.transaction.aggregate({
        where: {
          organizationId,
          buildId,
          status: transactionStatus.posted,
          debitLedger: { kind: { in: cash } },
        },
        _sum: { amount: true },
      }),
      db.transaction.aggregate({
        where: {
          organizationId,
          buildId,
          status: transactionStatus.posted,
          creditLedger: { kind: { in: cash } },
        },
        _sum: { amount: true },
      }),
    ]);
    return (inflow._sum.amount ?? new Decimal(0)).minus(
      outflow._sum.amount ?? new Decimal(0),
    );
  }

  /** Cash inflow recorded against one priced sale into a chosen cash account. */
  static async receipt(
    actor: TenantActor,
    saleUuid: string,
    body: FinanceModel["cashMoneyBody"],
  ): Promise<FinanceModel["transaction"]> {
    const requestKey = FinanceService.requestKey(body.requestKey);
    return FinanceService.write(async (db) => {
      const build = await db.build.findFirst({
        where: { organizationId: actor.organizationId, uuid: saleUuid },
        select: {
          id: true,
          uuid: true,
          branchId: true,
          totalPrice: true,
        },
      });
      if (!build) throw new createError.NotFound("Sale was not found");
      // A selected branch narrows this action to its own sales; cross-branch is
      // the same 404 as an unknown sale so branch UUIDs cannot be probed.
      if (actor.branchId !== null && build.branchId !== actor.branchId)
        throw new createError.NotFound("Sale was not found");
      const cash = await FinanceService.resolveLedger(
        db,
        actor,
        body.cashLedgerUuid,
      );
      FinanceService.assertCashLedger(cash);
      const totalPrice = build.totalPrice;
      if (totalPrice === null)
        throw new createError.UnprocessableEntity(
          "This sale has no recorded price and cannot receive a payment",
        );
      const revenue = await FinanceService.technicalLedger(
        db,
        actor.organizationId,
        ledgerKind.income,
      );
      const amount = FinanceService.money(body.amount);
      const created = await FinanceService.create(
        db,
        actor,
        {
          kind: transactionKind.saleReceipt,
          status: transactionStatus.posted,
          debit: cash,
          credit: revenue,
          amount,
          occurredAt: FinanceService.day(body.date),
          note: body.note?.trim() ?? "",
          requestKey,
          buildId: build.id,
          supplierId: null,
          purchaseOrderId: null,
          branchId: build.branchId,
        },
        async () => {
          const collected = await FinanceService.collected(
            db,
            actor.organizationId,
            build.id,
          );
          const outstanding = totalPrice.minus(collected);
          if (amount.gt(outstanding))
            throw new createError.UnprocessableEntity(
              `The receipt exceeds the outstanding amount of ${outstanding.toString()}`,
            );
        },
      );
      return FinanceFormatter.toTransaction(created);
    });
  }

  // ------------------------------------------------------------- supplier

  static async supplier(
    db: Database,
    organizationId: string,
    uuid: string,
  ): Promise<{
    id: number;
    uuid: string;
    name: string;
    contactId: number | null;
    currentLedger: {
      id: number;
      uuid: string;
      ownerContactId: number | null;
    } | null;
  }> {
    const supplier = await db.supplier.findFirst({
      where: { organizationId, uuid },
      select: {
        id: true,
        uuid: true,
        name: true,
        contactId: true,
        currentLedger: {
          select: { id: true, uuid: true, ownerContactId: true },
        },
      },
    });
    if (!supplier) throw new createError.NotFound("Supplier was not found");
    return supplier;
  }

  /** Account visibility and ownership; new entries check activity after replay. */
  static async supplierCurrentAccount(
    db: Prisma.TransactionClient,
    actor: TenantActor,
    supplier: {
      contactId: number | null;
      currentLedger: { uuid: string } | null;
    },
    use: keyof typeof supplierAccountUse,
  ): Promise<LedgerRecord> {
    if (supplier.currentLedger === null || supplier.contactId === null)
      throw new createError.UnprocessableEntity(
        `This supplier is not linked to a contact current account yet; a platform administrator must link it before ${supplierAccountUse[use]}`,
      );
    const ledger = await FinanceService.resolveLedger(
      db,
      actor,
      supplier.currentLedger.uuid,
    );
    if (ledger.ownerContactId !== supplier.contactId)
      throw new createError.Conflict(
        "The supplier current account does not belong to its linked contact",
      );
    return ledger;
  }

  /**
   * One supplier payment: a cash outflow plus the same payable reduction in one
   * transaction. A supplier credit (advance) balance is allowed; the account
   * pair is validated.
   */
  static async storeSupplierPayment(
    actor: TenantActor,
    supplierUuid: string,
    body: FinanceModel["cashMoneyBody"],
  ): Promise<TransactionRecord> {
    const requestKey = FinanceService.requestKey(body.requestKey);
    return FinanceService.write(async (db) => {
      const supplier = await FinanceService.supplier(
        db,
        actor.organizationId,
        supplierUuid,
      );
      const payable = await FinanceService.supplierCurrentAccount(
        db,
        actor,
        supplier,
        "payment",
      );
      const cash = await FinanceService.resolveLedger(
        db,
        actor,
        body.cashLedgerUuid,
      );
      FinanceService.assertCashLedger(cash);
      FinanceService.assertPair(payable, cash);
      const created = await FinanceService.create(db, actor, {
        kind: transactionKind.supplierPayment,
        status: transactionStatus.posted,
        debit: payable,
        credit: cash,
        amount: FinanceService.money(body.amount),
        occurredAt: FinanceService.day(body.date),
        note: body.note?.trim() ?? "",
        requestKey,
        buildId: null,
        supplierId: supplier.id,
        purchaseOrderId: null,
      });
      return created;
    });
  }

  // ------------------------------------------------------------- purchases

  /**
   * The one reservation of an order, created with the order itself. A read
   * never creates it; `null` means a historical order that receives one on its
   * next priced write.
   */
  static async purchaseReservation(
    db: Database,
    organizationId: string,
    purchaseOrderId: number,
  ): Promise<{ id: number; status: number } | null> {
    return db.purchaseReservation.findFirst({
      where: { organizationId, purchaseOrderId },
      select: { id: true, status: true },
    });
  }

  /**
   * Creates or refreshes the on-hold reservation of one open purchase order
   * inside the order transaction. The amount is the known priced subtotal and
   * stays positive: it reserves an outflow without posting it. A released
   * reservation is not revived, and there is exactly one row per order.
   */
  static async savePurchaseReservation(
    db: Prisma.TransactionClient,
    actor: TenantActor,
    input: {
      purchaseOrderId: number;
      purchaseOrderReference: string;
      supplierId: number | null;
      amount: MoneyAmount;
      pricingIncomplete: boolean;
      pricingIssueCount: number;
    },
  ): Promise<void> {
    const organizationId = actor.organizationId;
    const existing = await FinanceService.purchaseReservation(
      db,
      organizationId,
      input.purchaseOrderId,
    );
    if (existing !== null && existing.status !== reservationStatus.onHold)
      return;
    await FinanceService.lock(db);
    const data = {
      amount: input.amount,
      note: `Purchase order ${input.purchaseOrderReference}`,
      supplierId: input.supplierId,
      pricingIncomplete: input.pricingIncomplete,
      pricingIssueCount: input.pricingIssueCount,
    };
    if (existing === null) {
      await db.purchaseReservation.create({
        data: {
          ...data,
          organizationId,
          purchaseOrderId: input.purchaseOrderId,
          status: reservationStatus.onHold,
          occurredAt: FinanceService.today(),
          createdById: actor.userId,
        },
        select: { uuid: true },
      });
      return;
    }
    await db.purchaseReservation.update({
      where: { id: existing.id },
      data,
    });
  }

  /** Releases the reservation of a cancelled order without touching money. */
  static async releasePurchaseReservation(
    db: Prisma.TransactionClient,
    organizationId: string,
    purchaseOrderId: number,
  ): Promise<void> {
    await FinanceService.lock(db);
    await db.purchaseReservation.updateMany({
      where: {
        organizationId,
        purchaseOrderId,
        status: reservationStatus.onHold,
      },
      data: { status: reservationStatus.cancelled },
    });
  }

  /**
   * Final post of one completed purchase inside its order transaction, which
   * already holds the order lock. It posts exactly one transaction: the purchase
   * expense is debited and the supplier's current account is credited, so the
   * purchase leaves only a payable and no cash leaves until an explicit
   * payment. A zero total posts nothing debt-related and the released
   * reservation is never revived.
   */
  static async finalizePurchase(
    db: Prisma.TransactionClient,
    actor: TenantActor,
    input: {
      purchaseOrderId: number;
      purchaseOrderReference: string;
      supplierId: number;
      amount: MoneyAmount;
      occurredAt: Date;
      branchId: number | null;
    },
  ): Promise<void> {
    const organizationId = actor.organizationId;
    await FinanceService.lock(db);
    const existing = await FinanceService.purchaseReservation(
      db,
      organizationId,
      input.purchaseOrderId,
    );
    if (existing !== null && existing.status === reservationStatus.cancelled)
      throw new createError.Conflict(
        "The purchase reservation of this order was released and cannot be posted",
      );
    if (input.amount.isZero()) {
      if (existing !== null)
        await db.purchaseReservation.delete({ where: { id: existing.id } });
      return;
    }
    const supplier = await db.supplier.findFirst({
      where: { organizationId, id: input.supplierId },
      select: {
        id: true,
        contactId: true,
        currentLedger: { select: { uuid: true } },
      },
    });
    if (!supplier)
      throw new createError.UnprocessableEntity(
        "The purchase order supplier is not available in this organization",
      );
    const payable = await FinanceService.supplierCurrentAccount(
      db,
      actor,
      supplier,
      "purchase",
    );
    const purchase = await FinanceService.technicalLedger(
      db,
      organizationId,
      ledgerKind.purchase,
    );
    await FinanceService.create(db, actor, {
      kind: transactionKind.purchase,
      status: transactionStatus.posted,
      debit: purchase,
      credit: payable,
      amount: input.amount,
      occurredAt: input.occurredAt,
      note: `Purchase order ${input.purchaseOrderReference}`,
      requestKey: null,
      buildId: null,
      supplierId: supplier.id,
      purchaseOrderId: input.purchaseOrderId,
      branchId: input.branchId,
    });
    if (existing !== null)
      await db.purchaseReservation.delete({ where: { id: existing.id } });
  }
}
