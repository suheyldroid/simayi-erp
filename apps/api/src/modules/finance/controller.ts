import { Elysia } from "elysia";
import { authPlugin } from "../auth/plugin";
import { adminFinanceController } from "./admin/controller";
import { invoicesController } from "./invoices/controller";
import { FinanceModel } from "./model";
import { posDevicesController } from "./pos-devices/controller";
import { FinanceService } from "./service";
import { supplierLedgerController } from "./suppliers/controller";

export const financeController = new Elysia({ name: "finance" })
  .use(authPlugin)
  .use(adminFinanceController)
  .use(supplierLedgerController)
  .use(invoicesController)
  .use(posDevicesController)
  .guard({
    tenant: true,
    detail: { tags: ["Finance"], security: [{ cookieAuth: [] }] },
  })
  .get("/finance/", ({ actor }) => FinanceService.summary(actor), {
    response: FinanceModel.summary,
    detail: {
      summary: "Organization cash balance and purchase hold",
    },
  })
  .get(
    "/finance/ledgers/",
    ({ actor, query }) => FinanceService.ledgerIndex(actor, query),
    {
      query: FinanceModel.query,
      response: FinanceModel.ledgerList,
      detail: { summary: "List the ledgers this company can use" },
    },
  )
  .get(
    "/finance/ledgers/:uuid",
    ({ actor, params }) => FinanceService.ledgerShow(actor, params.uuid),
    {
      params: FinanceModel.params,
      response: FinanceModel.ledger,
      detail: { summary: "Ledger details and signed balance" },
    },
  )
  .get(
    "/finance/ledgers/:uuid/transactions/",
    ({ actor, params, query }) =>
      FinanceService.ledgerTransactions(actor, params.uuid, query),
    {
      params: FinanceModel.params,
      query: FinanceModel.query,
      response: FinanceModel.list,
      detail: { summary: "This company's transactions of one ledger" },
    },
  )
  .get(
    "/finance/transactions/",
    ({ actor, query }) => FinanceService.index(actor, query),
    {
      query: FinanceModel.query,
      response: FinanceModel.list,
      detail: { summary: "List this company's transactions" },
    },
  )
  .get(
    "/finance/transactions/:uuid",
    ({ actor, params }) => FinanceService.show(actor, params.uuid),
    {
      params: FinanceModel.params,
      response: FinanceModel.transaction,
      detail: { summary: "Transaction details" },
    },
  )
  .post(
    "/finance/transactions/",
    ({ actor, body, set }) => {
      set.status = 201;
      return FinanceService.store(actor, body);
    },
    {
      body: FinanceModel.storeBody,
      response: { 201: FinanceModel.transaction },
      detail: {
        summary: "Record a manual two-account transaction as a draft or posted",
      },
    },
  )
  .patch(
    "/finance/transactions/:uuid",
    ({ actor, params, body }) =>
      FinanceService.update(actor, params.uuid, body),
    {
      params: FinanceModel.params,
      body: FinanceModel.patchBody,
      response: FinanceModel.transaction,
      detail: { summary: "Edit a draft transaction" },
    },
  )
  .post(
    "/finance/transactions/:uuid/post",
    ({ actor, params, body }) => FinanceService.post(actor, params.uuid, body),
    {
      params: FinanceModel.params,
      body: FinanceModel.versionBody,
      response: FinanceModel.transaction,
      detail: { summary: "Post a draft transaction" },
    },
  )
  .post(
    "/finance/transactions/:uuid/cancel",
    ({ actor, params, body }) =>
      FinanceService.cancel(actor, params.uuid, body),
    {
      params: FinanceModel.params,
      body: FinanceModel.versionBody,
      response: FinanceModel.transaction,
      detail: { summary: "Cancel a draft transaction" },
    },
  )
  .post(
    "/finance/income/",
    ({ actor, body, set }) => {
      set.status = 201;
      return FinanceService.income(actor, body);
    },
    {
      body: FinanceModel.cashMoneyBody,
      response: { 201: FinanceModel.transaction },
      detail: { summary: "Record income into a chosen cash account" },
    },
  )
  .post(
    "/finance/expense/",
    ({ actor, body, set }) => {
      set.status = 201;
      return FinanceService.expense(actor, body);
    },
    {
      body: FinanceModel.cashMoneyBody,
      response: { 201: FinanceModel.transaction },
      detail: { summary: "Record an expense out of a chosen cash account" },
    },
  );
