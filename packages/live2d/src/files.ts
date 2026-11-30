/**
 * A Live2D model as files: a .model3.json and what it names (the .moc3,
 * textures, motions, expressions, physics, pose), from a zip, a folder or a
 * file list the user dropped, or from a URL. The zip reader is written from
 * the published ZIP format: stored and deflated entries, deflate through the
 * browser's DecompressionStream. A reference the files do not hold is listed
 * in `missing`, and the model still opens.
 */

import { Live2DError } from "./core.js";

/** A model's files by path, relative to the archive or folder root, with forward slashes. */
export type ModelFiles = Map<string, Blob>;

/** The parts of a .model3.json this library reads. */
export interface Model3 {
  Version?: number;
  FileReferences: {
    Moc: string;
    Textures: string[];
    Physics?: string;
    Pose?: string;
    Expressions?: { Name: string; File: string }[];
    Motions?: Record<string, { File: string; FadeInTime?: number; FadeOutTime?: number; Sound?: string }[]>;
  };
  Groups?: { Target: string; Name: string; Ids: string[] }[];
}

/** One motion as the model names it, with its parsed file or null when it is missing. */
export interface MotionRef {
  group: string;
  index: number;
  file: string;
  json: unknown | null;
  fadeIn?: number;
  fadeOut?: number;
}

/** A model ready to open: the settings, the moc bytes, textures, motions, expressions and what was missing. */
export interface ModelSource {
  name: string;
  settings: Model3;
  moc: ArrayBuffer;
  textures: Blob[];
  motions: MotionRef[];
  expressions: { name: string; json: unknown }[];
  pose: unknown | null;
  physics: unknown | null;
  /** Referenced files the source does not hold. */
  missing: string[];
}

const norm = (p: string) => p.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");

/** Joins a reference onto the folder of the file that names it, resolving `..` and `.`. */
export function joinPath(base: string, ref: string): string {
  const out = norm(base).split("/").slice(0, -1);
  for (const part of norm(ref).split("/")) {
    if (part === "..") out.pop();
    else if (part && part !== ".") out.push(part);
  }
  return out.join("/");
}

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
    const name = norm(dec.decode(new Uint8Array(buffer, p + 46, nameLen)));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith("/") || name.startsWith("__MACOSX/")) continue;
    const dataAt = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = new Uint8Array(buffer.slice(dataAt, dataAt + size));
    if (method === 0) out.set(name, new Blob([raw]));
    else if (method === 8) {
      if (typeof DecompressionStream === "undefined") throw new Live2DError("this browser cannot unpack a deflated zip. unzip it and drop the folder.");
      const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      out.set(name, await new Response(stream).blob());
    } else throw new Live2DError(`the zip uses compression method ${method}, which this reader does not unpack. unzip it and drop the folder.`);
  }
  return out;
}

/** Files from a drop or a picker: a zip is unpacked, a folder keeps its relative paths. */
export async function filesFrom(list: Iterable<File>): Promise<ModelFiles> {
  const files = [...list];
  if (files.length === 1 && /\.zip$/i.test(files[0]!.name)) return readZip(await files[0]!.arrayBuffer());
  const out: ModelFiles = new Map();
  for (const f of files) out.set(norm((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name), f);
  return out;
}

/** The model settings file among the files: the .model3.json nearest the root. */
export function findModel(files: ModelFiles): string {
  const paths = [...files.keys()];
  const m3 = paths.filter((p) => /\.model3\.json$/i.test(p)).sort((a, b) => a.split("/").length - b.split("/").length || a.length - b.length);
  if (m3[0]) return m3[0];
  if (paths.some((p) => /\.moc$/i.test(p)) || paths.some((p) => /(^|\/)[^/]*\.model\.json$/i.test(p)))
    throw new Live2DError("this is a cubism 2 model (.moc). this library opens cubism 3 and later models (.moc3).");
  if (paths.some((p) => /\.moc3$/i.test(p))) throw new Live2DError("there is a .moc3 but no .model3.json that names its textures. add the .model3.json.");
  throw new Live2DError("no live2d model here: drop a zip or a folder holding a .model3.json.");
}

async function json(b: Blob | undefined): Promise<unknown | null> {
  if (!b) return null;
  try {
    return JSON.parse(await b.text());
  } catch {
    return null;
  }
}

/** A model from dropped files: the settings, every file it names that is present, and the rest in `missing`. */
export async function modelFromFiles(files: ModelFiles, path = findModel(files)): Promise<ModelSource> {
  const settings = (await json(files.get(path))) as Model3 | null;
  if (!settings?.FileReferences?.Moc) throw new Live2DError(`${path} is not a model3 settings file: it names no moc.`);
  return assemble(settings, path, (ref) => files.get(joinPath(path, ref)));
}

/** A model by the URL of its .model3.json; every file it names is fetched beside it. */
export async function modelFromUrl(url: string, f: typeof fetch = globalThis.fetch.bind(globalThis)): Promise<ModelSource> {
  // a relative url resolves against the page, as fetch would
  const here = (globalThis as { location?: { href: string } }).location?.href;
  let abs: string;
  try {
    abs = new URL(url, here).href;
  } catch {
    throw new Live2DError(`${url} is not a url this page can resolve.`);
  }
  url = abs;
  const res = await f(url);
  if (!res.ok) throw new Live2DError(`the model settings at ${url} answered ${res.status}.`);
  const settings = (await res.json()) as Model3;
  if (!settings?.FileReferences?.Moc) throw new Live2DError(`${url} is not a model3 settings file: it names no moc.`);
  const blobs = new Map<string, Blob | undefined>();
  const refs = refsOf(settings);
  await Promise.all(
    refs.map(async (ref) => {
      try {
        const r = await f(new URL(ref, url).href);
        blobs.set(ref, r.ok ? await r.blob() : undefined);
      } catch {
        blobs.set(ref, undefined);
      }
    }),
  );
  return assemble(settings, new URL(url).pathname, (ref) => blobs.get(ref));
}

function refsOf(s: Model3): string[] {
  const r = s.FileReferences;
  return [r.Moc, ...r.Textures, ...(r.Physics ? [r.Physics] : []), ...(r.Pose ? [r.Pose] : []), ...(r.Expressions ?? []).map((e) => e.File), ...Object.values(r.Motions ?? {}).flat().map((m) => m.File)];
}

async function assemble(settings: Model3, path: string, get: (ref: string) => Blob | undefined): Promise<ModelSource> {
  const r = settings.FileReferences;
  const missing: string[] = [];
  const need = (ref: string) => {
    const b = get(ref);
    if (!b) missing.push(ref);
    return b;
  };
  const moc = need(r.Moc);
  if (!moc) throw new Live2DError(`the moc ${r.Moc} that the settings name is missing.`);
  const textures: Blob[] = [];
  for (const t of r.Textures) {
    const b = need(t);
    if (!b) throw new Live2DError(`the texture ${t} that the settings name is missing.`);
    textures.push(b);
  }
  const motions: MotionRef[] = [];
  for (const [group, list] of Object.entries(r.Motions ?? {}))
    for (const [index, m] of list.entries()) {
      const ref: MotionRef = { group, index, file: m.File, json: await json(need(m.File)) };
      if (m.FadeInTime !== undefined) ref.fadeIn = m.FadeInTime;
      if (m.FadeOutTime !== undefined) ref.fadeOut = m.FadeOutTime;
      motions.push(ref);
    }
  const expressions: { name: string; json: unknown }[] = [];
  for (const e of r.Expressions ?? []) {
    const j = await json(need(e.File));
    if (j) expressions.push({ name: e.Name, json: j });
  }
  return {
    name: norm(path).split("/").pop()!.replace(/\.model3\.json$/i, ""),
    settings,
    moc: await moc.arrayBuffer(),
    textures,
    motions,
    expressions,
    pose: r.Pose ? await json(need(r.Pose)) : null,
    physics: r.Physics ? await json(need(r.Physics)) : null,
    missing,
  };
}
