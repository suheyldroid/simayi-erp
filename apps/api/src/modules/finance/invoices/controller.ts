import { Elysia } from "elysia";
import { authPlugin } from "../../auth/plugin";
import { InvoicesModel } from "./model";
import { InvoicesService } from "./service";

function attachmentDisposition(originalName: string): string {
  const name = originalName.toWellFormed();
  const fallback = name.replace(/[^\x20-\x7e]|["\\]/g, "_");
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

export const invoicesController = new Elysia({ name: "finance-invoices" })
  .use(authPlugin)
  .guard({
    tenant: true,
    detail: { tags: ["Finance"], security: [{ cookieAuth: [] }] },
  })
  .get(
    "/finance/invoices/",
    ({ actor, query }) => InvoicesService.index(actor, query),
    {
      query: InvoicesModel.query,
      response: InvoicesModel.list,
      detail: {
        summary:
          "List this company's invoices with optional kind and status filters",
      },
    },
  )
  .get(
    "/finance/invoices/:uuid",
    ({ actor, params }) => InvoicesService.show(actor, params.uuid),
    {
      params: InvoicesModel.params,
      response: InvoicesModel.detail,
      detail: { summary: "Invoice details and PDF metadata" },
    },
  )
  .post(
    "/finance/invoices/documents",
    ({ actor, body, set }) => {
      set.status = 201;
      return InvoicesService.uploadDocument(actor, body.file);
    },
    {
      body: InvoicesModel.documentUpload,
      response: { 201: InvoicesModel.document },
      detail: { summary: "Upload a temporary private invoice PDF" },
    },
  )
  .get(
    "/finance/invoices/:uuid/document",
    async ({ actor, params }) => {
      const { bytes, originalName } = await InvoicesService.downloadDocument(
        actor,
        params.uuid,
      );
      const body =
        bytes.buffer instanceof ArrayBuffer
          ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
          : new Uint8Array(bytes);
      return new Response(body, {
        headers: {
          "content-type": "application/pdf",
          "content-disposition": attachmentDisposition(originalName),
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
        },
      });
    },
    {
      params: InvoicesModel.params,
      detail: { summary: "Download the original private invoice PDF" },
    },
  )
  .post(
    "/finance/invoices/",
    ({ actor, body, set }) => {
      set.status = 201;
      return InvoicesService.store(actor, body);
    },
    {
      body: InvoicesModel.storeBody,
      response: { 201: InvoicesModel.detail },
      detail: {
        summary:
          "Create a draft invoice; a repeated request key returns the original",
      },
    },
  )
  .patch(
    "/finance/invoices/:uuid",
    ({ actor, params, body }) =>
      InvoicesService.update(actor, params.uuid, body),
    {
      params: InvoicesModel.params,
      body: InvoicesModel.patchBody,
      response: InvoicesModel.detail,
      detail: { summary: "Update a draft invoice; omit the PDF to keep it" },
    },
  )
  .post(
    "/finance/invoices/:uuid/post",
    ({ actor, params, body }) => InvoicesService.post(actor, params.uuid, body),
    {
      params: InvoicesModel.params,
      body: InvoicesModel.versionBody,
      response: InvoicesModel.detail,
      detail: {
        summary:
          "Post a draft invoice and its balanced accounting; no stock moves",
      },
    },
  )
  .post(
    "/finance/invoices/:uuid/cancel",
    ({ actor, params, body }) =>
      InvoicesService.cancel(actor, params.uuid, body),
    {
      params: InvoicesModel.params,
      body: InvoicesModel.versionBody,
      response: InvoicesModel.detail,
      detail: { summary: "Cancel a draft invoice" },
    },
  );
