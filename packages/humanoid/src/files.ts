/**
 * A robot as files: its MJCF and every file it names (included MJCF, meshes,
 * textures, height fields, skins), from a URL or from files the person
 * dropped. Paths are keyed the way MuJoCo looks them up in its virtual file
 * system: an include by its own path, a mesh by meshdir (or assetdir) and
 * its file, a texture by texturedir and its file. A file that does not
 * arrive is listed in `missing`.
 */

import { HumanoidError } from "./runtime.js";

/** A robot's main MJCF and the files it names. */
export interface ModelFiles {
  /** The main MJCF's text. */
  xml: string;
  /** Every other file by the path MuJoCo asks for. */
  assets: Map<string, Uint8Array>;
  /** Paths the MJCF names that did not arrive. */
  missing: string[];
}

// attributes in single or double quotes
const attrs = (tag: string) => Object.fromEntries([...tag.matchAll(/([A-Za-z_]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [m[1]!, m[2] ?? m[3] ?? ""]));
// a path with "." and ".." segments resolved, as MuJoCo and a URL would
const tidy = (path: string) => {
  const out: string[] = [];
  for (const part of path.replace(/\\/g, "/").split("/")) {
    if (part === "..") out.length && out[out.length - 1] !== ".." ? out.pop() : out.push("..");
    else if (part && part !== ".") out.push(part);
  }
  return out.join("/");
};
const join = (dir: string | undefined, file: string) => tidy(dir ? `${dir}/${file}` : file);
// XML comments hide tags: a commented out compiler or mesh must not count
const uncomment = (xml: string) => xml.replace(/<!--[\s\S]*?-->/g, "");
// a texture names one file, or six for a cube's faces
const FILE_ATTRS = ["file", "fileright", "fileleft", "fileup", "filedown", "filefront", "fileback"];

/** The files one MJCF names, split into includes and the rest, joined onto its compiler's directories. */
export function referencedFiles(text: string, dirs: { meshdir?: string; texturedir?: string; assetdir?: string } = {}): { includes: string[]; files: string[] } {
  const xml = uncomment(text);
  const d = { ...dirs };
  for (const m of xml.matchAll(/<compiler\b[^>]*>/g)) {
    const a = attrs(m[0]);
    if (a.meshdir !== undefined) d.meshdir = a.meshdir;
    if (a.texturedir !== undefined) d.texturedir = a.texturedir;
    if (a.assetdir !== undefined) d.assetdir = a.assetdir;
  }
  const includes = [...xml.matchAll(/<include\b[^>]*>/g)].map((m) => attrs(m[0]).file).filter((f): f is string => !!f);
  const files: string[] = [];
  for (const m of xml.matchAll(/<(mesh|skin|hfield|texture)\b[^>]*>/g)) {
    const a = attrs(m[0]);
    const dir = m[1] === "texture" ? (d.texturedir ?? d.assetdir) : (d.meshdir ?? d.assetdir);
    for (const k of FILE_ATTRS) if (a[k]) files.push(join(dir, a[k]));
  }
  return { includes, files: [...new Set(files)] };
}

/** Compiler directories set anywhere in a set of MJCF texts: an included file's compiler applies to the whole model. */
function dirsOf(xmls: string[]) {
  const d: { meshdir?: string; texturedir?: string; assetdir?: string } = {};
  for (const x of xmls)
    for (const m of uncomment(x).matchAll(/<compiler\b[^>]*>/g)) {
      const a = attrs(m[0]);
      if (a.meshdir !== undefined) d.meshdir = a.meshdir;
      if (a.texturedir !== undefined) d.texturedir = a.texturedir;
      if (a.assetdir !== undefined) d.assetdir = a.assetdir;
    }
  return d;
}

/** Reads an MJCF and everything it names through `read`, includes first; a file `read` cannot give is listed as missing. */
async function gather(main: string, read: (path: string) => Promise<Uint8Array | null>, onFile?: (path: string, done: number, of: number) => void): Promise<ModelFiles> {
  const dec = new TextDecoder();
  const first = await read(main);
  if (!first) throw new HumanoidError(`the model file ${main} did not load.`);
  const xml = dec.decode(first);
  const assets = new Map<string, Uint8Array>();
  const missing: string[] = [];
  const texts = [xml];
  // includes, breadth first; each may include more
  const queue = [...referencedFiles(xml).includes];
  while (queue.length) {
    const inc = queue.shift()!;
    if (assets.has(inc)) continue;
    const b = await read(inc);
    if (!b) {
      missing.push(inc);
      continue;
    }
    assets.set(inc, b);
    const t = dec.decode(b);
    texts.push(t);
    queue.push(...referencedFiles(t).includes);
  }
  const dirs = dirsOf(texts);
  const wanted = [...new Set(texts.flatMap((t) => referencedFiles(t, dirs).files))].filter((f) => !assets.has(f));
  let done = 0;
  await Promise.all(
    wanted.map(async (f) => {
      const b = await read(f);
      if (b) assets.set(f, b);
      else missing.push(f);
      onFile?.(f, ++done, wanted.length);
    }),
  );
  return { xml, assets, missing };
}

/**
 * A robot from the URL of its main MJCF; every file it names is fetched beside it, or for files that
 * are not MJCF beside `assetBase` when given (a repository whose meshes live on another host, such as
 * Git LFS).
 */
export function fetchModel(url: string, o: { fetch?: typeof fetch; assetBase?: string; onFile?: (path: string, done: number, of: number) => void } = {}): Promise<ModelFiles> {
  const f = o.fetch ?? globalThis.fetch.bind(globalThis);
  const here = (globalThis as { location?: { href: string } }).location?.href;
  const base = new URL(url, here);
  const assets = o.assetBase ? new URL(o.assetBase.endsWith("/") ? o.assetBase : `${o.assetBase}/`, here) : base;
  const read = async (path: string) => {
    try {
      const r = await f(path === url ? base.href : new URL(path, /\.xml$/i.test(path) ? base : assets).href);
      return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
    } catch {
      return null;
    }
  };
  return gather(url, read, o.onFile);
}

/**
 * A robot from a file list: an `<input type="file" webkitdirectory>` keeps each file's path in the folder;
 * loose files are keyed by name only, so a model whose meshes sit in a folder needs the folder picked. The
 * main MJCF is the one with a worldbody that no other file includes.
 */
export async function filesFrom(list: Iterable<File>): Promise<ModelFiles> {
  const files = new Map<string, File>();
  for (const f of list) files.set(tidy((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name), f);
  // paths relative to the folder that holds the main file
  const xmls = [...files.keys()].filter((p) => /\.xml$/i.test(p));
  const texts = new Map<string, string>();
  for (const p of xmls) texts.set(p, await files.get(p)!.text());
  const included = new Set([...texts].flatMap(([p, t]) => referencedFiles(t).includes.map((i) => join(p.split("/").slice(0, -1).join("/"), i))));
  const main = xmls.filter((p) => !included.has(p) && /<worldbody/.test(uncomment(texts.get(p)!))).sort((a, b) => a.split("/").length - b.split("/").length || a.length - b.length)[0];
  if (!main) throw new HumanoidError("no mjcf here: drop the robot's folder, with an .xml that has a worldbody.");
  const root = main.split("/").slice(0, -1).join("/");
  const read = async (path: string) => {
    const f = files.get(path === main ? main : join(root, path));
    return f ? new Uint8Array(await f.arrayBuffer()) : null;
  };
  return gather(main, read);
}
