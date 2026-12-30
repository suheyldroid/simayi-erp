import { Elysia } from "elysia";
import { authPlugin } from "../auth/plugin";
import { UsersService } from "../users/service";
import { ContactsModel } from "./model";
import { ContactsService } from "./service";

/**
 * Global contact identities. Every route, including reads, is restricted to
 * the verified platform administrator role because contacts are shared
 * metadata outside any organization boundary. The native organization role
 * never grants access here.
 */
export const contactsController = new Elysia({ name: "contacts" })
  .use(authPlugin)
  .guard({
    auth: true,
    detail: { tags: ["Contacts"], security: [{ cookieAuth: [] }] },
  })
  .get(
    "/contacts/",
    ({ user, query }) => {
      UsersService.requireAdministrator(user.role);
      return ContactsService.index(query);
    },
    {
      query: ContactsModel.query,
      response: ContactsModel.list,
      detail: { summary: "List global contacts" },
    },
  )
  .get(
    "/contacts/:uuid",
    ({ user, params }) => {
      UsersService.requireAdministrator(user.role);
      return ContactsService.show(params.uuid);
    },
    {
      params: ContactsModel.params,
      response: ContactsModel.contact,
      detail: { summary: "Contact details" },
    },
  )
  .post(
    "/contacts/",
    ({ user, body, set }) => {
      UsersService.requireAdministrator(user.role);
      set.status = 201;
      return ContactsService.store(body);
    },
    {
      body: ContactsModel.body,
      response: { 201: ContactsModel.contact },
      detail: { summary: "Create an individual or business contact" },
    },
  )
  .patch(
    "/contacts/:uuid",
    ({ user, params, body }) => {
      UsersService.requireAdministrator(user.role);
      return ContactsService.update(params.uuid, body);
    },
    {
      params: ContactsModel.params,
      body: ContactsModel.patch,
      response: ContactsModel.contact,
      detail: {
        summary:
          "Edit or deactivate a contact; contacts are never deleted so history stays intact",
      },
    },
  );
