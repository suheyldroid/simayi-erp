import type { ContactRecord, ContactsModel } from "./model";

export abstract class ContactsFormatter {
  static toContact(record: ContactRecord): ContactsModel["contact"] {
    return {
      ...record,
      // A migrated supplier contact has no recorded legal kind; anything
      // outside the two known kinds is exposed as the honest `null`.
      kind:
        record.kind === "individual" || record.kind === "business"
          ? record.kind
          : null,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }
}
