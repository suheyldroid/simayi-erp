import { Elysia } from "elysia";
import { authPlugin } from "../auth/plugin";
import { ImportsModel } from "./model";
import { ImportService } from "./service";

const workbookType =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export const importsController = new Elysia({
  name: "imports",
  prefix: "/imports",
})
  .use(authPlugin)
  .guard({
    tenant: true,
    detail: { tags: ["Imports"], security: [{ cookieAuth: [] }] },
  })
  .get(
    "/template",
    async ({ actor, query }) => {
      const template = await ImportService.template(actor, query.resources);
      const body = new Uint8Array(template.bytes.byteLength);
      body.set(template.bytes);
      return new Response(body, {
        headers: {
          "content-type": workbookType,
          "content-disposition": `attachment; filename="${template.fileName}"`,
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
        },
      });
    },
    {
      query: ImportsModel.templateQuery,
      detail: {
        summary:
          "Download one workbook with a sheet per selected import resource",
      },
    },
  )
  .post(
    "/",
    ({ actor, body }) => ImportService.import(actor, body.resources, body.file),
    {
      body: ImportsModel.upload,
      response: ImportsModel.result,
      detail: {
        summary:
          "Create selected master data atomically from a filled import workbook",
      },
    },
  );
