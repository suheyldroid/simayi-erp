import { Elysia } from "elysia";
import { authPlugin } from "../../../auth/plugin";
import { PurchaseOrdersModel } from "../model";
import { DirectReceiveModel } from "./model";
import { DirectReceiveService } from "./service";

export const directReceiveController = new Elysia({
  name: "purchase-order-direct-receive",
})
  .use(authPlugin)
  .guard({
    tenant: true,
    detail: { tags: ["Purchase orders"], security: [{ cookieAuth: [] }] },
  })
  .post(
    "/order/purchase-orders/direct-receive/",
    ({ actor, body, set }) => {
      set.status = 201;
      return DirectReceiveService.store(actor, body);
    },
    {
      body: DirectReceiveModel.body,
      response: { 201: PurchaseOrdersModel.order },
      detail: {
        summary:
          "Create a purchase order and receive its stock directly in branch context",
      },
    },
  );
