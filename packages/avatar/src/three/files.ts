/**
 * Textures from files the person dropped: a loading manager that resolves
 * wrong paths through a lenient index, missing colour maps filled by tile,
 * name or UV coverage, and meshes the file stores switched off hidden.
 */

import { Loader, LoadingManager, type Material, Mesh, MeshStandardMaterial, type Object3D, PropertyBinding, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader } from "three";
import { TGALoader } from "three/examples/jsm/loaders/TGALoader.js";
import { TextureIndex } from "../textures.js";
import { type ImageSample, type MapVia, pickMaps, sampleImage } from "../maps.js";
import type { RepairReport } from "./materials.js";

/** Settles true once a texture's image arrived, false when it failed or no file was found. */
export const readyOf = (t: Texture | null | undefined): Promise<boolean> =>
  (t?.userData.ready as Promise<boolean> | undefined) ?? Promise.resolve(!!t?.image);

/** A loading manager over dropped files that resolves texture references through a `TextureIndex`, with the references it could not match. */
export interface FileTextures {
  manager: LoadingManager;
  index: TextureIndex;
  /** References no dropped file matched. */
  misses: string[];
  /** One texture per file, shared by every material that shows it; `userData.file` and `userData.ready` set. */
  texture(file: string): Texture;
  dispose(): void;
}

/**
 * A LoadingManager that sends every texture reference through a lenient
 * index of the files the person dropped, so wrong paths in the model still
 * find their images. `files` maps relative path to a Blob or a URL. Every
 * image an FBX asks for goes through a picking loader whose textures carry
 * `userData.ready` and `userData.file`, so a failed map can fall back;
 * TGA files load through TGALoader. Pass the result as `opts.files` to
 * `loadAvatar` to fill missing color maps.
 */
export function managerForFiles(files: ReadonlyMap<string, Blob | string>, modelName = ""): FileTextures {
  const index = new TextureIndex([...files.keys()], modelName);
  const urls = new Map<string, string>();
  const created: string[] = [];
  const misses: string[] = [];
  const urlOf = (file: string) => {
    let u = urls.get(file);
    if (!u) {
      const v = files.get(file)!;
      u = typeof v === "string" ? v : URL.createObjectURL(v);
      if (typeof v !== "string") created.push(u);
      urls.set(file, u);
    }
    return u;
  };
  const decode = (url: string): string => {
    try {
      return decodeURIComponent(url);
    } catch {
      return url;
    }
  };
  const manager = new LoadingManager();
  manager.setURLModifier((url) => {
    if (/^(blob|data|https?):/.test(url) && !files.has(url)) return url;
    const hit = index.forReference(decode(url));
    if (hit) return urlOf(hit);
    misses.push(url);
    return url;
  });
  const images = new TextureLoader();
  const tga = new TGALoader();
  const fetchTexture = (url: string, tgaFile: boolean): Texture => {
    let settle!: (ok: boolean) => void;
    const ready = new Promise<boolean>((r) => (settle = r));
    const t = (tgaFile ? tga : images).load(url, () => settle(true), undefined, () => settle(false));
    t.userData.ready = ready;
    return t;
  };
  const loaded = new Map<string, Texture>();
  const texture = (file: string): Texture => {
    let t = loaded.get(file);
    if (!t) {
      t = fetchTexture(urlOf(file), /\.tga$/i.test(file));
      // UDIM style layouts put UVs in 1 to 2, 3 to 4 and depend on wrapping
      t.wrapS = t.wrapT = RepeatWrapping;
      t.userData.file = file;
      loaded.set(file, t);
    }
    return t;
  };
  class Picking extends Loader<Texture> {
    override load(name: string): Texture {
      if (/^(blob|data):/.test(name)) {
        const t = fetchTexture(name, false);
        t.userData.file = name;
        return t;
      }
      const file = index.forReference(decode(name));
      if (file) return texture(file);
      misses.push(name);
      const t = new Texture();
      t.userData.ready = Promise.resolve(false);
      return t;
    }
  }
  manager.addHandler(/^\.[^./]+$/, new Picking(manager));
  return { manager, index, misses, texture, dispose: () => created.forEach((u) => URL.revokeObjectURL(u)) };
}

/**
 * Drops color maps that failed and fills missing ones from the dropped
 * files: the material's UV tile, then its name, then a sibling's image that
 * covers its UVs (see `pickMaps`). Waits for every map to settle. Counts go
 * into `report`.
 */
export async function fillMaps(root: Object3D, files: Pick<FileTextures, "index" | "texture">, report: RepairReport): Promise<void> {
  const meshes: Mesh[] = [];
  root.traverse((o) => {
    if ((o as Mesh).isMesh) meshes.push(o as Mesh);
  });
  const mats = new Set<MeshStandardMaterial>();
  for (const m of meshes) for (const x of Array.isArray(m.material) ? m.material : [m.material]) if ((x as MeshStandardMaterial).isMeshStandardMaterial) mats.add(x as MeshStandardMaterial);
  await Promise.all(
    [...mats].map(async (m) => {
      if (m.map && !(await readyOf(m.map))) {
        report.misses.push(String(m.map.userData.file ?? m.name));
        m.map = null;
        m.needsUpdate = true;
        report.droppedMaps++;
      }
    }),
  );
  const own = (m: Material): string | null => {
    const t = (m as MeshStandardMaterial).map;
    return t ? String(t.userData.file ?? t.uuid) : null;
  };
  const samples = new Map<string, Promise<ImageSample | null>>();
  const picked = await pickMaps(meshes, {
    own,
    byName: (name) => (name ? files.index.forReference(name) : null),
    sample: (file) => {
      let p = samples.get(file);
      if (!p) {
        const t = files.texture(file);
        p = readyOf(t).then((ok) => (ok ? sampleImage(t.image as CanvasImageSource) : null));
        samples.set(file, p);
      }
      return p;
    },
  });
  const count: Record<MapVia, "byTile" | "byName" | "byCoverage"> = { tile: "byTile", name: "byName", coverage: "byCoverage" };
  for (const [mat, pick] of picked) {
    if (!mats.has(mat as MeshStandardMaterial)) continue;
    const m = mat as MeshStandardMaterial;
    if (!pick) continue;
    const t = files.texture(pick.file);
    if (!(await readyOf(t))) {
      report.misses.push(pick.file);
      continue;
    }
    t.colorSpace = SRGBColorSpace;
    m.map = t;
    if (m.color.r === 0 && m.color.g === 0 && m.color.b === 0) m.color.setRGB(1, 1, 1);
    m.vertexColors = false;
    m.needsUpdate = true;
    report[count[pick.via]]++;
  }
}

/** Hides the meshes an FBX file stores switched off (`hiddenInFile`), before the wardrobe reads visibility. */
export function applyStartingVisibility(root: Object3D, hidden: ReadonlySet<string>): number {
  // FBXLoader sanitizes node names the way animation bindings need them
  const off = new Set([...hidden].map((n) => PropertyBinding.sanitizeNodeName(n)));
  let n = 0;
  root.traverse((o) => {
    if ((o as Mesh).isMesh && (off.has(o.name) || hidden.has(o.name))) {
      o.visible = false;
      n++;
    }
  });
  return n;
}
