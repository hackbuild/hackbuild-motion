/**
 * A zip reader written from the published ZIP format: the central directory
 * names each entry, stored entries are copied, deflated ones go through the
 * browser's DecompressionStream. Folders and macOS `__MACOSX/` entries are
 * skipped. Nothing here knows about Live2D.
 */

import { Live2DError } from "./core.js";

/** Files by path with forward slashes, relative to the archive or folder root. */
export type ModelFiles = Map<string, Blob>;

/** A path with forward slashes and no leading `./` or `/`. */
export const normPath = (p: string) => p.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");

/** Reads a zip into files: stored and deflated entries, by its central directory. */
export async function readZip(buffer: ArrayBuffer): Promise<ModelFiles> {
  const v = new DataView(buffer);
  let eocd = -1;
  for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 65557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Live2DError("this file is not a zip.");
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out: ModelFiles = new Map();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Live2DError("the zip's directory is damaged.");
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = normPath(dec.decode(new Uint8Array(buffer, p + 46, nameLen)));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith("/") || name.startsWith("__MACOSX/")) continue;
    const dataAt = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    out.set(name, await entry(method, new Uint8Array(buffer.slice(dataAt, dataAt + size))));
  }
  return out;
}

async function entry(method: number, raw: Uint8Array<ArrayBuffer>): Promise<Blob> {
  if (method === 0) return new Blob([raw]);
  if (method !== 8) throw new Live2DError(`the zip uses compression method ${method}, which this reader does not unpack. unzip it and drop the folder.`);
  if (typeof DecompressionStream === "undefined") throw new Live2DError("this browser cannot unpack a deflated zip. unzip it and drop the folder.");
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).blob();
}
