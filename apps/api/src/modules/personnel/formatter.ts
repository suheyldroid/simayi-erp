import type { PersonnelModel, PersonnelRecord } from "./model";

export abstract class PersonnelFormatter {
  static toPersonnel(
    record: PersonnelRecord,
    balance: string,
  ): PersonnelModel["personnel"] {
    return {
      uuid: record.uuid,
      active: record.active,
      version: record.version,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
      contact: record.contact,
      branch: record.branch,
      ledger: { ...record.ledger, balance },
    };
  }
}
