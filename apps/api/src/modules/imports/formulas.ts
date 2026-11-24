import { inflateRawSync } from "node:zlib";

/**
 * Formula detection for uploaded workbooks. `read-excel-file` only returns
 * cached values, so a formula would be indistinguishable from a literal after
 * parsing. The OOXML package is inspected before parsing instead; a cell with
 * an `<f>` child is rejected instead of trusting the cached value. The scanner
 * is read-only and understands the standard ZIP metadata every `.xlsx` carries.
 */

const maximumInflatedBytes = 32 * 1024 * 1024;
const decoder = new TextDecoder("utf-8", { fatal: false });

type ZipEntry = {
  name: string;
  method: number;
  compressedSize: number;
  localOffset: number;
};

function findEndOfCentralDirectory(bytes: Uint8Array): number {
  const minimum = Math.max(0, bytes.length - 65557);
  for (let index = bytes.length - 22; index >= minimum; index -= 1) {
    if (
      bytes[index] === 0x50 &&
      bytes[index + 1] === 0x4b &&
      bytes[index + 2] === 0x05 &&
      bytes[index + 3] === 0x06
    )
      return index;
  }
  return -1;
}

function centralDirectory(
  bytes: Uint8Array,
  view: DataView,
): ZipEntry[] | null {
  const end = findEndOfCentralDirectory(bytes);
  if (end < 0) return null;
  const count = view.getUint16(end + 10, true);
  const offset = view.getUint32(end + 16, true);
  if (count === 0xffff || offset === 0xffffffff) return null;
  const entries: ZipEntry[] = [];
  let cursor = offset;
  for (let index = 0; index < count; index += 1) {
    if (cursor + 46 > bytes.length) return null;
    if (view.getUint32(cursor, true) !== 0x02014b50) return null;
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const nameStart = cursor + 46;
    if (nameStart + nameLength > bytes.length) return null;
    entries.push({
      name: decoder.decode(bytes.subarray(nameStart, nameStart + nameLength)),
      method,
      compressedSize,
      localOffset,
    });
    cursor = nameStart + nameLength + extraLength + commentLength;
  }
  return entries;
}

function readEntry(
  bytes: Uint8Array,
  view: DataView,
  entry: ZipEntry,
): Uint8Array | null {
  const local = entry.localOffset;
  if (local + 30 > bytes.length) return null;
  if (view.getUint32(local, true) !== 0x04034b50) return null;
  const nameLength = view.getUint16(local + 26, true);
  const extraLength = view.getUint16(local + 28, true);
  const start = local + 30 + nameLength + extraLength;
  const end = start + entry.compressedSize;
  if (end > bytes.length) return null;
  const data = bytes.subarray(start, end);
  if (entry.method === 0) return data;
  if (entry.method !== 8) return null;
  try {
    return inflateRawSync(data, { maxOutputLength: maximumInflatedBytes });
  } catch {
    return null;
  }
}

function attribute(tag: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}="([^"]*)"`).exec(tag)?.[1] ?? null;
}

function normalizeTarget(target: string): string {
  const clean = target.replace(/^\/+/, "");
  if (clean.startsWith("xl/")) return clean;
  if (clean.startsWith("../")) return clean.slice(3);
  return `xl/${clean}`;
}

/**
 * Sheet names that contain at least one formula, or null when the package
 * cannot be inspected at all (which the caller treats as unreadable rather
 * than silently trusting cached values).
 */
export function formulaSheetNames(bytes: Uint8Array): string[] | null {
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const entries = centralDirectory(bytes, view);
    if (entries === null) return null;
    const byName = new Map(entries.map((entry) => [entry.name, entry]));
    const workbook = byName.get("xl/workbook.xml");
    const relationships = byName.get("xl/_rels/workbook.xml.rels");
    if (!workbook || !relationships) return null;
    const workbookXml = readEntry(bytes, view, workbook);
    const relationshipsXml = readEntry(bytes, view, relationships);
    if (!workbookXml || !relationshipsXml) return null;

    const targetByRelationship = new Map<string, string>();
    for (const match of decoder
      .decode(relationshipsXml)
      .matchAll(/<Relationship\b[^>]*>/g)) {
      const tag = match[0];
      const id = attribute(tag, "Id");
      const target = attribute(tag, "Target");
      if (id && target) targetByRelationship.set(id, normalizeTarget(target));
    }
    const nameByPath = new Map<string, string>();
    for (const match of decoder
      .decode(workbookXml)
      .matchAll(/<sheet\b[^>]*>/g)) {
      const tag = match[0];
      const name = attribute(tag, "name");
      const relationship = attribute(tag, "r:id");
      if (!name || !relationship) continue;
      const path = targetByRelationship.get(relationship);
      if (path) nameByPath.set(path, name);
    }

    const found: string[] = [];
    for (const entry of entries) {
      if (!/^xl\/worksheets\/[^/]+\.xml$/.test(entry.name)) continue;
      const xml = readEntry(bytes, view, entry);
      if (!xml) return null;
      if (!/<f(?=[\s/>])/.test(decoder.decode(xml))) continue;
      found.push(
        nameByPath.get(entry.name) ?? entry.name.split("/").pop() ?? entry.name,
      );
    }
    return found;
  } catch {
    return null;
  }
}
