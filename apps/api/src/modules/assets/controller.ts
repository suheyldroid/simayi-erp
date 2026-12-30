import { Elysia } from "elysia";
import { authPlugin } from "../auth/plugin";
import { AssetsModel } from "./model";
import { AssetsService } from "./service";

/**
 * Company asset catalog, branch inventory, custody assignments and movement
 * history. Catalog reads and writes are shared by every branch of the company;
 * operational writes require an active branch header, while a company-context
 * custody close targets the assignment's original active custody branch.
 * Static asset routes are declared before the dynamic `/:uuid` routes.
 */
export const assetsController = new Elysia({ name: "assets" })
  .use(authPlugin)
  .guard({
    tenant: true,
    detail: { tags: ["Assets"], security: [{ cookieAuth: [] }] },
  })
  .get("/assets/", ({ actor, query }) => AssetsService.index(actor, query), {
    query: AssetsModel.catalogQuery,
    response: AssetsModel.list,
    detail: { summary: "List the company asset catalog" },
  })
  .post("/assets/", ({ actor, body }) => AssetsService.store(actor, body), {
    body: AssetsModel.storeBody,
    response: AssetsModel.asset,
    detail: { summary: "Create a company asset catalog entry" },
  })
  .get(
    "/assets/assignments",
    ({ actor, query }) => AssetsService.assignmentIndex(actor, query),
    {
      query: AssetsModel.assignmentsQuery,
      response: AssetsModel.assignmentList,
      detail: {
        summary:
          "List custody assignments with open assignments first, optionally filtered by asset or personnel",
      },
    },
  )
  .post(
    "/assets/assignments/:uuid/close",
    ({ actor, params, body }) => AssetsService.close(actor, params.uuid, body),
    {
      params: AssetsModel.params,
      body: AssetsModel.closeBody,
      response: AssetsModel.mutation,
      detail: {
        summary:
          "Close part or all of an assignment as a usable return, lost or damaged; company context targets the original custody branch",
      },
    },
  )
  .get(
    "/assets/:uuid",
    ({ actor, params }) => AssetsService.show(actor, params.uuid),
    {
      params: AssetsModel.params,
      response: AssetsModel.asset,
      detail: { summary: "Company asset catalog entry details" },
    },
  )
  .patch(
    "/assets/:uuid",
    ({ actor, params, body }) => AssetsService.update(actor, params.uuid, body),
    {
      params: AssetsModel.params,
      body: AssetsModel.updateBody,
      response: AssetsModel.asset,
      detail: {
        summary:
          "Update a catalog entry; fields freeze type, mode, required and identity activation after stock exists",
      },
    },
  )
  .get(
    "/assets/:uuid/stock",
    ({ actor, params, query }) =>
      AssetsService.stockIndex(actor, params.uuid, query),
    {
      params: AssetsModel.params,
      query: AssetsModel.stockQuery,
      response: AssetsModel.stockList,
      detail: {
        summary:
          "List branch stock positions of one asset, optionally narrowed to the selected branch",
      },
    },
  )
  .post(
    "/assets/:uuid/intake",
    ({ actor, params, body }) => AssetsService.intake(actor, params.uuid, body),
    {
      params: AssetsModel.params,
      body: AssetsModel.intakeBody,
      response: AssetsModel.mutation,
      detail: {
        summary: "Receive asset stock into the selected active branch",
      },
    },
  )
  .post(
    "/assets/:uuid/issue",
    ({ actor, params, body }) => AssetsService.issue(actor, params.uuid, body),
    {
      params: AssetsModel.params,
      body: AssetsModel.issueBody,
      response: AssetsModel.mutation,
      detail: {
        summary:
          "Issue available branch stock to an active same-branch personnel record",
      },
    },
  )
  .get(
    "/assets/:uuid/movements",
    ({ actor, params, query }) =>
      AssetsService.movementIndex(actor, params.uuid, query),
    {
      params: AssetsModel.params,
      query: AssetsModel.movementsQuery,
      response: AssetsModel.movementList,
      detail: { summary: "Asset movement history" },
    },
  );
