import type { PersonnelModel, PersonnelRecord, TransferRecord } from "./model";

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

  static toTransfer(record: TransferRecord): PersonnelModel["transfer"] {
    return {
      uuid: record.uuid,
      fromBranch: record.fromBranch,
      toBranch: record.toBranch,
      date: record.date.toISOString().slice(0, 10),
      note: record.note,
      createdById: record.createdById,
      createdByName: record.createdBy?.name ?? null,
    };
  }
}
