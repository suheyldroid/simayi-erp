import { t, type UnwrapSchema } from "elysia";
import { resourceUuid } from "@/lib/dto";
import { OrderModel } from "../../model";

// The persisted receipt key prefixes "direct:"; keep the prefixed value within
// purchase_receipt.request_key (100 characters).
const directRequestKey = t.String({
  pattern: "^[A-Za-z0-9._:-]{8,93}$",
  maxLength: 93,
});

const directItem = t.Object(
  {
    itemUuid: resourceUuid,
    quantity: OrderModel.amount,
    purchasePrice: t.Optional(OrderModel.price),
  },
  { additionalProperties: false },
);

export const DirectReceiveModel = {
  body: t.Object(
    {
      supplierUuid: resourceUuid,
      requestKey: directRequestKey,
      acceptUnpriced: t.Optional(t.Boolean()),
      items: t.Array(directItem, { minItems: 1, maxItems: 100 }),
    },
    { additionalProperties: false },
  ),
} as const;
export type DirectReceiveModel = {
  [K in keyof typeof DirectReceiveModel]: UnwrapSchema<
    (typeof DirectReceiveModel)[K]
  >;
};
