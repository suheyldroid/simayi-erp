import { Elysia } from "elysia";
import { authPlugin } from "../auth/plugin";
import { PersonnelModel } from "./model";
import { PersonnelService } from "./service";

/**
 * Company personnel records. Every route is a tenant route: the company comes
 * from the verified session and an optional `X-Branch-Id` narrows reads and
 * branch-context writes to one branch; a transfer may run in company context.
 * There is no platform-administrator requirement and no delete route.
 */
export const personnelController = new Elysia({ name: "personnel" })
  .use(authPlugin)
  .guard({
    tenant: true,
    detail: { tags: ["Personnel"], security: [{ cookieAuth: [] }] },
  })
  .get(
    "/personnel/",
    ({ actor, query }) => PersonnelService.index(actor, query),
    {
      query: PersonnelModel.listQuery,
      response: PersonnelModel.list,
      detail: { summary: "List personnel assignments" },
    },
  )
  .get(
    "/personnel/contacts/",
    ({ actor, query }) => PersonnelService.contactIndex(actor, query),
    {
      query: PersonnelModel.query,
      response: PersonnelModel.candidateList,
      detail: {
        summary: "Search company-accessible individual contacts",
      },
    },
  )
  .get(
    "/personnel/:uuid",
    ({ actor, params }) => PersonnelService.show(actor, params.uuid),
    {
      params: PersonnelModel.params,
      response: PersonnelModel.personnel,
      detail: { summary: "Personnel assignment details" },
    },
  )
  .post(
    "/personnel/",
    ({ actor, body, set }) => {
      set.status = 201;
      return PersonnelService.store(actor, body);
    },
    {
      body: PersonnelModel.storeBody,
      response: { 201: PersonnelModel.personnel },
      detail: {
        summary:
          "Assign a new or existing individual contact to the active branch and ensure their current account",
      },
    },
  )
  .patch(
    "/personnel/:uuid",
    ({ actor, params, body }) =>
      PersonnelService.update(actor, params.uuid, body),
    {
      params: PersonnelModel.params,
      body: PersonnelModel.patchBody,
      response: PersonnelModel.personnel,
      detail: {
        summary:
          "Activate or deactivate an assignment; version must match and the contact and account stay untouched",
      },
    },
  )
  .post(
    "/personnel/:uuid/transfer/",
    ({ actor, params, body }) =>
      PersonnelService.transfer(actor, params.uuid, body),
    {
      params: PersonnelModel.params,
      body: PersonnelModel.transferBody,
      response: PersonnelModel.personnel,
      detail: {
        summary:
          "Move one personnel record to another active branch and append immutable transfer history",
      },
    },
  )
  .get(
    "/personnel/:uuid/transfers/",
    ({ actor, params, query }) =>
      PersonnelService.transfers(actor, params.uuid, query),
    {
      params: PersonnelModel.params,
      query: PersonnelModel.transfersQuery,
      response: PersonnelModel.transferList,
      detail: {
        summary:
          "List immutable personnel branch transfer history newest first",
      },
    },
  );
