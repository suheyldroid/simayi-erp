import { t, type UnwrapSchema } from "elysia";

const count = t.Integer({ minimum: 0 });

const resourceList = t.String({
  minLength: 1,
  maxLength: 200,
  description:
    "Comma-separated resource keys: itemCategories, items, recipes, suppliers, branches.",
});

export const ImportsModel = {
  templateQuery: t.Object({ resources: resourceList }),
  upload: t.Object({
    resources: resourceList,
    file: t.File({
      description:
        "Filled .xlsx import workbook, up to 10 MB. A workbook is imported atomically; any row error creates nothing.",
    }),
  }),
  result: t.Object(
    {
      counts: t.Object(
        {
          itemCategories: count,
          items: count,
          recipes: count,
          suppliers: count,
          branches: count,
        },
        { additionalProperties: false },
      ),
    },
    { additionalProperties: false },
  ),
} as const;
export type ImportsModel = {
  [K in keyof typeof ImportsModel]: UnwrapSchema<(typeof ImportsModel)[K]>;
};
