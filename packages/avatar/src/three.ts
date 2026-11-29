// three.js side of @hackbuild/avatar: load a character, repair its
// materials, put it in the normalized humanoid space, collect wardrobe
// parts, bind expressions, and hide the head for first person renders.
import {
  Box3,
  type Camera,
  type Color,
  Loader,
  LoadingManager,
  type Material,
  Mesh,
  MeshLambertMaterial,
  MeshPhongMaterial,
  MeshStandardMaterial,
  type Object3D,
  type Group,
  type AnimationClip,
  PropertyBinding,
  RepeatWrapping,
  SRGBColorSpace,
  type Scene,
  type SkinnedMesh,
  Texture,
  TextureLoader,
  Vector3,
} from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { TGALoader } from "three/examples/jsm/loaders/TGALoader.js";
import { type ResolvedExpression, type VrmExpression, resolveExpressions } from "@hackbuild/rig/expressions";
import type { HumanBone } from "@hackbuild/rig/bones";
import type { RestReport, RigMapReport } from "@hackbuild/rig";
import { applyRestFix, mapObject3D, restOf } from "@hackbuild/rig/three";
import { type AvatarFormat, sniffFormat } from "./format.js";
import { TextureIndex } from "./textures.js";
import { bakeScale } from "./bake.js";
import { type ImageSample, type MapVia, pickMaps, sampleImage } from "./maps.js";
import { hiddenInFile } from "./visibility.js";

export { bakeScale } from "./bake.js";
export * from "./maps.js";
import { GROUP_ORDER, type PartGroup, type SlotLabel, alternates, categorize, partLabel } from "./wardrobe.js";

// ---------------------------------------------------------------- materials

/** Alpha cutoff, double sided faces and the broken texture test of the material repair. */
export interface RepairOptions {
  /** Alpha cutoff for materials turned into cutouts. Default 0.5. */
  cutoff?: number;
  /** Render both faces for meshes whose name passes, or for all when true. */
  doubleSided?: boolean | ((mesh: Mesh) => boolean);
  /** A texture whose image failed; default checks for a finished image of zero width. */
  isBroken?: (t: Texture) => boolean;
}

/** What the material repair changed, counted per kind. */
export interface RepairReport {
  /** Phong and Lambert materials replaced by MeshStandardMaterial. */
  converted: number;
  /** Materials turned into alpha cutouts. */
  cutouts: number;
  /** Black base colors under a texture reset to white. */
  whitened: number;
  /** Duplicate alpha maps and failed maps removed. */
  droppedMaps: number;
  /** Color maps set to sRGB. */
  colorSpace: number;
  /** Missing color maps filled from a dropped file named like the material. */
  byName: number;
  /** Missing color maps filled from the file that owns the material's UV tile. */
  byTile: number;
  /** Missing color maps filled from the image that covers the material's UVs best. */
  byCoverage: number;
  /** Texture references and materials no file was found for. */
  misses: string[];
}

const MAP_SLOTS = ["map", "normalMap", "emissiveMap", "alphaMap", "roughnessMap", "metalnessMap", "aoMap", "bumpMap", "specularMap"] as const;

function defaultBroken(t: Texture): boolean {
  const img = t.image as { width?: number; naturalWidth?: number; complete?: boolean } | null | undefined;
  if (!img) return false;
  const w = img.naturalWidth ?? img.width;
  return img.complete === true && w === 0;
}

/**
 * Blinn-Phong shininess to a roughness: sqrt(2 / (n + 2)), the usual
 * Beckmann correspondence (inferred), clamped to 0.15 to 1.
 */
export const roughnessFromShininess = (n: number): number => Math.min(1, Math.max(0.15, Math.sqrt(2 / (Math.max(0, n) + 2))));

type AnyMat = Material & Record<string, unknown>;

function toStandard(m: MeshPhongMaterial | MeshLambertMaterial): MeshStandardMaterial {
  const s = new MeshStandardMaterial({
    name: m.name,
    color: m.color.clone(),
    map: m.map,
    emissive: m.emissive.clone(),
    emissiveMap: m.emissiveMap,
    emissiveIntensity: m.emissiveIntensity,
    alphaMap: m.alphaMap,
    normalMap: (m as MeshPhongMaterial).normalMap ?? null,
    transparent: m.transparent,
    opacity: m.opacity,
    side: m.side,
    alphaTest: m.alphaTest,
    vertexColors: m.vertexColors,
    roughness: m instanceof MeshPhongMaterial ? roughnessFromShininess(m.shininess) : 0.9,
    metalness: 0,
  });
  s.userData = { ...m.userData, repairedFrom: m.type };
  return s;
}

/**
 * Fixes the exporter errors that make dropped models look wrong: Phong and
 * Lambert become MeshStandardMaterial; an opaque material flagged
 * transparent becomes a cutout (teeth and eye sorting); zero opacity over a
 * texture becomes a cutout (Blender alpha setup); black base color under a
 * texture becomes white; an alpha map that repeats the color map is
 * dropped (FBXLoader reads it from the green channel); failed maps are
 * dropped; color maps are sRGB; skinned meshes are never frustum culled,
 * since their bounds stay at the rest pose.
 */
export function repairMaterials(root: Object3D, opts: RepairOptions = {}): RepairReport {
  const r: RepairReport = { converted: 0, cutouts: 0, whitened: 0, droppedMaps: 0, colorSpace: 0, byName: 0, byTile: 0, byCoverage: 0, misses: [] };
  const cutoff = opts.cutoff ?? 0.5;
  const broken = opts.isBroken ?? defaultBroken;
  const done = new Map<Material, Material>();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    if ((mesh as SkinnedMesh).isSkinnedMesh) mesh.frustumCulled = false;
    const two = typeof opts.doubleSided === "function" ? opts.doubleSided(mesh) : opts.doubleSided === true;
    const fix = (m: Material): Material => {
      const seen = done.get(m);
      if (seen) return seen;
      let out: Material = m;
      if (m instanceof MeshPhongMaterial || m instanceof MeshLambertMaterial) {
        out = toStandard(m);
        r.converted++;
      }
      const a = out as AnyMat;
      for (const slot of MAP_SLOTS) {
        const t = a[slot] as Texture | null | undefined;
        if (t && broken(t)) {
          a[slot] = null;
          r.droppedMaps++;
        }
      }
      const map = a.map as Texture | null | undefined;
      const alphaMap = a.alphaMap as Texture | null | undefined;
      if (map && alphaMap && (alphaMap === map || (alphaMap.image != null && alphaMap.image === map.image))) {
        a.alphaMap = null;
        r.droppedMaps++;
      }
      const color = a.color as Color | undefined;
      if (map && color && color.r === 0 && color.g === 0 && color.b === 0) {
        color.setRGB(1, 1, 1);
        r.whitened++;
      }
      if (map && out.opacity <= 0.001) {
        out.opacity = 1;
        out.transparent = false;
        out.alphaTest = cutoff;
        out.depthWrite = true;
        r.cutouts++;
      } else if (out.transparent && out.opacity >= 0.99 && !(a.alphaMap as Texture | null)) {
        out.transparent = false;
        out.alphaTest = Math.max(out.alphaTest, cutoff);
        out.depthWrite = true;
        r.cutouts++;
      }
      for (const slot of ["map", "emissiveMap"] as const) {
        const t = a[slot] as Texture | null | undefined;
        if (t && t.colorSpace !== SRGBColorSpace) {
          t.colorSpace = SRGBColorSpace;
          t.needsUpdate = true;
          r.colorSpace++;
        }
      }
      if (two) out.side = 2;
      out.needsUpdate = true;
      // the replaced material is unused now; its maps live on in the new one
      if (out !== m) m.dispose();
      done.set(m, out);
      return out;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(fix) : fix(mesh.material);
  });
  return r;
}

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

// ---------------------------------------------------------------- humanoid

/** Head height, T pose arms, straight legs and unit options for placing a model in the normalized humanoid space. */
export interface NormalizeOptions {
  /** Head joint height in meters; default keeps the measured size. */
  headHeight?: number;
  /** Lift A pose arms to the T pose. Default true. */
  tPoseArms?: boolean;
  /** Straighten splayed legs. Default false. */
  straightLegs?: boolean;
  /** Meters per model unit when the format fixes it (MMD: 0.08); overrides the unit guess. */
  unit?: number;
  /** Map the MMD D deform leg bones, the ones most models skin to, in place of the plain ones. */
  deform?: boolean;
}

/** A model placed in the normalized humanoid space: its root group, mapped bones, rig and rest reports and head height. */
export interface Humanoid {
  /** Group that holds the model in the normalized space. */
  root: Group;
  model: Object3D;
  bones: Partial<Record<HumanBone, Object3D>>;
  report: RigMapReport;
  rest: RestReport;
  /** Head joint height above the floor after normalizing, meters (measured). */
  headHeight: number;
}

/**
 * Maps the model's bones to VRM 1.0 names, bakes its units into the model
 * (`bakeScale`, so spring bones see an unscaled root), then wraps it so it
 * faces +Z, stands in meters with its feet on y = 0, and lifts A pose arms into the
 * T pose. Throws with the missing bone list when a required bone is absent.
 * Needs the rig wasm: `await load()` first.
 */
export function normalizeHumanoid(model: Object3D, opts: NormalizeOptions = {}): Humanoid {
  model.updateMatrixWorld(true);
  const mapped = mapObject3D(model);
  if (opts.deform) for (const d of mapped.report.deform) mapped.bones[d.bone] = mapped.nodes[d.node]!;
  if (mapped.report.missingRequired.length) throw new Error(`avatar: missing required bones: ${mapped.report.missingRequired.join(", ")}.`);
  const rest = restOf(mapped.bones);
  if (!rest) throw new Error("avatar: rest analysis needs hips, head and both arms.");
  const fix: { tPoseArms?: boolean; straightLegs?: boolean } = {};
  if (opts.tPoseArms !== undefined) fix.tPoseArms = opts.tPoseArms;
  if (opts.straightLegs !== undefined) fix.straightLegs = opts.straightLegs;
  // units go into the vertex, node and bind data; the wrapper keeps facing and floor
  const s = opts.headHeight ? opts.headHeight / rest.height : (opts.unit ?? rest.scale);
  bakeScale(model, s);
  const root = applyRestFix(model, mapped.bones, { ...rest, scale: 1, floor: (rest.floor / rest.scale) * s }, fix);
  root.updateMatrixWorld(true);
  const head = mapped.bones.head!.getWorldPosition(new Vector3());
  const rootY = root.parent ? root.parent.getWorldPosition(new Vector3()).y : 0;
  return { root, model, bones: mapped.bones, report: mapped.report, rest, headHeight: head.y - rootY };
}

// ---------------------------------------------------------------- wardrobe

/** One wardrobe part: its slot, group, meshes and, for a merged mesh, its material. */
export interface Part {
  id: string;
  name: string;
  label: SlotLabel | null;
  group: PartGroup | "other";
  /** Meshes the toggle shows and hides. */
  meshes: Mesh[];
  /** Set when the part is one material of a merged mesh. */
  material?: Material;
  visible: boolean;
}

/**
 * Parts per mesh, or per material when one mesh carries several named
 * materials (merged MMD style meshes). Alternate garment states start
 * hidden. Slots hold several parts; `equip` shows one and hides the rest of
 * its slot.
 */
export class Wardrobe {
  readonly parts: Part[] = [];

  static from(root: Object3D): Wardrobe {
    const w = new Wardrobe();
    const meshes: Mesh[] = [];
    root.traverse((o) => {
      if ((o as Mesh).isMesh) meshes.push(o as Mesh);
    });
    let n = 0;
    for (const mesh of meshes) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const named = mats.filter((m) => m.name);
      const meshCat = categorize(mesh.name);
      if (mats.length > 1 && named.length === mats.length && !(meshCat && meshCat.group !== "base")) {
        for (const m of mats) {
          const c = categorize(m.name);
          w.parts.push({ id: `p${n++}`, name: partLabel(m.name), label: c?.label ?? null, group: c?.group ?? "other", meshes: [mesh], material: m, visible: m.visible });
        }
      } else {
        const c = meshCat ?? (named[0] ? categorize(named[0].name) : null);
        w.parts.push({ id: `p${n++}`, name: partLabel(mesh.name || named[0]?.name || `mesh ${n}`), label: c?.label ?? null, group: c?.group ?? "other", meshes: [mesh], visible: mesh.visible });
      }
    }
    const alt = alternates(w.parts.map((p) => p.name));
    for (const p of w.parts) if (alt.has(p.name)) w.setVisible(p.id, false);
    const rank = (g: Part["group"]) => (g === "other" ? GROUP_ORDER.length - 0.5 : GROUP_ORDER.indexOf(g));
    w.parts.sort((a, b) => rank(a.group) - rank(b.group));
    return w;
  }

  get(id: string): Part | undefined {
    return this.parts.find((p) => p.id === id);
  }

  slot(label: SlotLabel): Part[] {
    return this.parts.filter((p) => p.label === label);
  }

  setVisible(id: string, on: boolean): void {
    const p = this.get(id);
    if (!p) return;
    p.visible = on;
    if (p.material) p.material.visible = on;
    else for (const m of p.meshes) m.visible = on;
  }

  toggle(id: string): boolean {
    const p = this.get(id);
    if (p) this.setVisible(id, !p.visible);
    return p?.visible ?? false;
  }

  /** Shows a part and hides the other parts in its slot. */
  equip(id: string): void {
    const p = this.get(id);
    if (!p) return;
    if (p.label) for (const o of this.slot(p.label)) if (o.id !== id) this.setVisible(o.id, false);
    this.setVisible(id, true);
  }

  snapshot(): Record<string, boolean> {
    return Object.fromEntries(this.parts.map((p) => [p.id, p.visible]));
  }

  restore(s: Record<string, boolean>): void {
    for (const [id, v] of Object.entries(s)) this.setVisible(id, v);
  }
}

// ---------------------------------------------------------------- expressions

/** What a face driver writes to: a preset or morph name and a weight. */
export interface ExpressionSink {
  setValue(name: string, weight: number): void;
}

/**
 * VRM presets on a plain model through the rig expression table: each
 * preset resolves once to morphs, and every mesh that carries a morph name
 * joins, so a face split from its lashes blinks as one. Weights set during
 * a frame add up and clamp to 1 when `apply` runs.
 */
export class ExpressionRig implements ExpressionSink {
  readonly found: Partial<Record<VrmExpression, ResolvedExpression>>;
  private readonly targets = new Map<string, { mesh: Mesh; index: number }[]>();
  private readonly values = new Map<string, number>();

  constructor(root: Object3D) {
    root.traverse((o) => {
      const m = o as Mesh;
      const dict = m.isMesh ? m.morphTargetDictionary : undefined;
      if (!dict) return;
      for (const [name, index] of Object.entries(dict)) {
        const list = this.targets.get(name) ?? [];
        list.push({ mesh: m, index });
        this.targets.set(name, list);
      }
    });
    this.found = resolveExpressions(this.targets.keys());
  }

  get morphNames(): string[] {
    return [...this.targets.keys()];
  }

  /** Sets a VRM preset, or a raw morph name when no preset has that name. */
  setValue(name: string, weight: number): void {
    this.values.set(name, Math.max(0, Math.min(1, weight)));
  }

  getValue(name: string): number {
    return this.values.get(name) ?? 0;
  }

  reset(): void {
    this.values.clear();
  }

  /** Writes the frame's weights into morph influences. */
  apply(): void {
    const sum = new Map<string, number>();
    for (const [name, w] of this.values) {
      const preset = this.found[name as VrmExpression];
      if (preset) for (const b of preset.binds) sum.set(b.morph, (sum.get(b.morph) ?? 0) + b.weight * w);
      else if (this.targets.has(name)) sum.set(name, (sum.get(name) ?? 0) + w);
    }
    for (const [name, list] of this.targets) {
      const w = Math.min(1, sum.get(name) ?? 0);
      for (const t of list) if (t.mesh.morphTargetInfluences) t.mesh.morphTargetInfluences[t.index] = w;
    }
  }
}

// ---------------------------------------------------------------- first person

/**
 * Hides the head for a first person render by scaling the head bone to
 * 0.001 for that render only, then restores it. Hair, hats and glasses
 * parented or skinned to the head go with it; the body still casts its
 * shadow in the other renders.
 */
export class HeadHider {
  private saved = new Vector3(1, 1, 1);
  private hidden = false;

  constructor(
    readonly head: Object3D,
    readonly scale = 0.001,
  ) {}

  hide(): void {
    if (this.hidden) return;
    this.saved.copy(this.head.scale);
    this.head.scale.setScalar(this.scale);
    this.head.updateMatrixWorld(true);
    this.hidden = true;
  }

  restore(): void {
    if (!this.hidden) return;
    this.head.scale.copy(this.saved);
    this.head.updateMatrixWorld(true);
    this.hidden = false;
  }

  /** Runs `draw` with the head hidden and restores it even when `draw` throws. */
  during<T>(draw: () => T): T {
    this.hide();
    try {
      return draw();
    } finally {
      this.restore();
    }
  }

  /** One render of `scene` from `camera` without the head. */
  render(renderer: { render(scene: Scene, camera: Camera): void }, scene: Scene, camera: Camera): void {
    this.during(() => renderer.render(scene, camera));
  }
}

/** World bounds of the posed skeleton plus a margin, for camera framing; skinned bounds stay at rest size. */
export function posedBounds(bones: Partial<Record<HumanBone, Object3D>>, margin = 0.12): Box3 {
  const box = new Box3();
  const v = new Vector3();
  for (const o of Object.values(bones)) if (o) box.expandByPoint(o.getWorldPosition(v));
  return box.expandByScalar(margin);
}

// ---------------------------------------------------------------- loading

/** What `loadAvatar` reads: a URL, bytes or a file. */
export type AvatarSource = string | URL | ArrayBuffer | ArrayBufferView | Blob;

/** What `/vrm` hands to `loadAvatar` so VRM files load through @pixiv/three-vrm. */
export interface VrmHook {
  register(loader: GLTFLoader): void;
  /** Returns null when the file carried no VRM after all. */
  finish(gltf: GLTF): VrmResult | null;
}

/** A VRM as the loader hands it back: root, bones, expressions, the per frame update and the VRM metadata. */
export interface VrmResult {
  root: Object3D;
  bones: Partial<Record<HumanBone, Object3D>>;
  expressions: ExpressionSink;
  update(dt: number): void;
  meta: unknown;
  vrm: unknown;
}

/** Name, resource path, manager, dropped textures, VRM hook, repair and normalize options of `loadAvatar`. */
export interface LoadOptions {
  /** File name, used to sniff when the bytes say nothing and to clean texture names. */
  name?: string;
  /** Resource path for relative references. */
  path?: string;
  /** A three.js loading manager for the file and its textures; default the one `files` carries, else three's own. */
  manager?: LoadingManager;
  /** From `managerForFiles`: its manager is used, and missing color maps are filled from the dropped files. */
  files?: FileTextures;
  /** From `@hackbuild/avatar/vrm`; without it a VRM loads as plain glTF. */
  vrm?: VrmHook;
  /** Material fixes after load (cutout alpha, double sided meshes, broken textures); false skips them. Default on. */
  repair?: RepairOptions | false;
  /** How a humanoid is brought to the shared rig: head height, T pose arms, straight legs, unit. */
  normalize?: NormalizeOptions;
}

/** A loaded character in the normalized humanoid space: root, bones, wardrobe, expressions, clips and metadata. */
export interface Avatar {
  format: AvatarFormat;
  /** Rig family the mapper saw: mixamo, unreal (UAL), vroid and so on. */
  dialect: string;
  root: Object3D;
  bones: Partial<Record<HumanBone, Object3D>>;
  humanoid: Humanoid | null;
  wardrobe: Wardrobe;
  expressions: ExpressionSink & Partial<Pick<ExpressionRig, "apply" | "reset" | "found">>;
  head: HeadHider | null;
  animations: AnimationClip[];
  repair: RepairReport | null;
  vrm: VrmResult | null;
  warnings: string[];
  /** Call once per frame after the pose is written. */
  update(dt: number): void;
  /** Takes the body out of its parent and frees its geometry, materials, maps and bone textures. */
  dispose(): void;
}

const isTexture = (v: unknown): v is Texture => !!v && (v as Texture).isTexture === true;

/** Frees every geometry, material, texture and skeleton under `root` and detaches it. */
export function disposeObject(root: Object3D): void {
  const mats = new Set<Material>();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) if (m) mats.add(m);
    (mesh as SkinnedMesh).skeleton?.dispose();
  });
  for (const m of mats) {
    for (const v of Object.values(m)) if (isTexture(v)) v.dispose();
    m.dispose();
  }
  root.removeFromParent();
}

async function bytesOf(src: AvatarSource): Promise<Uint8Array> {
  if (src instanceof ArrayBuffer) return new Uint8Array(src);
  if (ArrayBuffer.isView(src)) return new Uint8Array(src.buffer, src.byteOffset, src.byteLength);
  if (typeof Blob !== "undefined" && src instanceof Blob) return new Uint8Array(await src.arrayBuffer());
  const res = await fetch(src as string | URL);
  if (!res.ok) throw new Error(`avatar: fetch failed with ${res.status} for ${String(src)}.`);
  return new Uint8Array(await res.arrayBuffer());
}

const own = (b: Uint8Array): ArrayBuffer => (b.byteOffset === 0 && b.byteLength === b.buffer.byteLength ? (b.buffer as ArrayBuffer) : (b.slice().buffer as ArrayBuffer));

/**
 * Loads a character from a URL, bytes or a dropped File: VRM through the
 * `/vrm` hook when given, glTF and GLB (Mixamo, UAL, generic) and FBX
 * through the three.js loaders. Non VRM models are repaired and wrapped
 * into the normalized humanoid space. Needs the rig wasm: `await load()`.
 */
export async function loadAvatar(src: AvatarSource, opts: LoadOptions = {}): Promise<Avatar> {
  const name = opts.name ?? (typeof src === "string" || src instanceof URL ? String(src) : typeof File !== "undefined" && src instanceof File ? src.name : "");
  const bytes = await bytesOf(src);
  const format = sniffFormat(bytes, name);
  const warnings: string[] = [];
  const path = opts.path ?? (typeof src === "string" ? src.replace(/[^/]*$/, "") : "");
  let model: Object3D;
  let animations: AnimationClip[] = [];
  let vrm: VrmResult | null = null;
  const manager = opts.manager ?? opts.files?.manager;
  if (format === "fbx") {
    model = new FBXLoader(manager).parse(own(bytes), path);
    animations = (model as Object3D & { animations: AnimationClip[] }).animations ?? [];
    // FBXLoader ignores stored visibility
    if (applyStartingVisibility(model, hiddenInFile(bytes))) warnings.push("meshes the file stores hidden start hidden. show them from the wardrobe.");
  } else if (format === "glb" || format === "gltf" || format === "vrm") {
    const loader = new GLTFLoader(manager);
    if (format === "vrm") {
      if (opts.vrm) opts.vrm.register(loader);
      else warnings.push("vrm loaded as plain gltf. pass vrmHook() from @hackbuild/avatar/vrm for spring bones and expressions.");
    }
    const gltf = await loader.parseAsync(own(bytes), path);
    animations = gltf.animations;
    model = gltf.scene;
    if (format === "vrm" && opts.vrm) vrm = opts.vrm.finish(gltf);
  } else {
    throw new Error(`avatar: ${format === "vrma" ? "a vrma file is an animation. load it with a clip loader." : "unknown model format."}`);
  }
  const repair = opts.repair === false ? null : repairMaterials(vrm ? vrm.root : model, opts.repair ?? {});
  if (repair && opts.files) {
    await fillMaps(vrm ? vrm.root : model, opts.files, repair);
    repair.misses.unshift(...opts.files.misses);
  }
  let humanoid: Humanoid | null = null;
  let bones: Partial<Record<HumanBone, Object3D>>;
  let root: Object3D;
  let dialect = "vrm";
  let expressions: Avatar["expressions"];
  if (vrm) {
    root = vrm.root;
    bones = vrm.bones;
    expressions = vrm.expressions;
  } else {
    humanoid = normalizeHumanoid(model, opts.normalize ?? {});
    root = humanoid.root;
    bones = humanoid.bones;
    dialect = humanoid.report.dialect;
    if (humanoid.rest.aPose) warnings.push("arms were in an a pose and were lifted to a t pose.");
    if (humanoid.rest.units === "unknown") warnings.push("model units are unknown and it was not scaled. check its size.");
    else if (humanoid.rest.units !== "meters") warnings.push(`model was in ${humanoid.rest.units} and was scaled to meters.`);
    expressions = new ExpressionRig(model);
  }
  const wardrobe = Wardrobe.from(root);
  const head = bones.head ? new HeadHider(bones.head) : null;
  return {
    format,
    dialect,
    root,
    bones,
    humanoid,
    wardrobe,
    expressions,
    head,
    animations,
    repair,
    vrm,
    warnings,
    update(dt: number) {
      if (vrm) vrm.update(dt);
      else expressions.apply?.();
    },
    dispose() {
      disposeObject(root);
    },
  };
}

