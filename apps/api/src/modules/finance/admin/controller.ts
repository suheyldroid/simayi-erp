import { Elysia } from "elysia";
import { authPlugin } from "../../auth/plugin";
import { UsersService } from "../../users/service";
import { AdminFinanceModel } from "./model";
import { AdminFinanceService } from "./service";

/**
 * Global ledger administration. Only a verified platform administrator may read
 * or change it, and it never exposes balances, transaction history or another
 * company's financial data.
 */
export const adminFinanceController = new Elysia({
  name: "finance-admin",
})
  .use(authPlugin)
  .guard({
    auth: true,
    detail: {
      tags: ["Finance administration"],
      security: [{ cookieAuth: [] }],
    },
  })
  .get(
    "/finance/admin/ledgers/",
    ({ user, query }) => {
      UsersService.requireAdministrator(user.role);
      return AdminFinanceService.index(query);
    },
    {
      query: AdminFinanceModel.query,
      response: AdminFinanceModel.ledgerList,
      detail: {
        summary: "List global ledger accounts and their company links",
      },
    },
  )
  .get(
    "/finance/admin/ledgers/:uuid",
    ({ user, params }) => {
      UsersService.requireAdministrator(user.role);
      return AdminFinanceService.show(params.uuid);
    },
    {
      params: AdminFinanceModel.params,
      response: AdminFinanceModel.ledger,
      detail: { summary: "Ledger metadata" },
    },
  )
  .post(
    "/finance/admin/ledgers/",
    ({ user, body, set }) => {
      UsersService.requireAdministrator(user.role);
      set.status = 201;
      return AdminFinanceService.store(body);
    },
    {
      body: AdminFinanceModel.createBody,
      response: { 201: AdminFinanceModel.ledger },
      detail: { summary: "Create a ledger" },
    },
  )
  .patch(
    "/finance/admin/ledgers/:uuid",
    ({ user, params, body }) => {
      UsersService.requireAdministrator(user.role);
      return AdminFinanceService.update(params.uuid, body);
    },
    {
      params: AdminFinanceModel.params,
      body: AdminFinanceModel.patchBody,
      response: AdminFinanceModel.ledger,
      detail: { summary: "Rename, activate or share a ledger" },
    },
  )
  .get(
    "/finance/admin/organizations/",
    ({ user, query }) => {
      UsersService.requireAdministrator(user.role);
      return AdminFinanceService.organizations(query);
    },
    {
      query: AdminFinanceModel.query,
      response: AdminFinanceModel.organizationList,
      detail: { summary: "List companies available for ledger assignment" },
    },
  )
  .get(
    "/finance/admin/branches/",
    ({ user, query }) => {
      UsersService.requireAdministrator(user.role);
      return AdminFinanceService.branches(query);
    },
    {
      query: AdminFinanceModel.branchQuery,
      response: AdminFinanceModel.branchList,
      detail: { summary: "List branches available as ledger owners" },
    },
  )
  .get(
    "/finance/admin/suppliers/",
    ({ user, query }) => {
      UsersService.requireAdministrator(user.role);
      return AdminFinanceService.suppliers(query);
    },
    {
      query: AdminFinanceModel.supplierQuery,
      response: AdminFinanceModel.supplierList,
      detail: { summary: "List suppliers and their current-account links" },
    },
  )
  .patch(
    "/finance/admin/suppliers/:uuid",
    ({ user, params, body }) => {
      UsersService.requireAdministrator(user.role);
      return AdminFinanceService.updateSupplier(params.uuid, body);
    },
    {
      params: AdminFinanceModel.params,
      body: AdminFinanceModel.supplierPatch,
      response: AdminFinanceModel.supplier,
      detail: { summary: "Link a supplier to a contact current account" },
    },
  );
