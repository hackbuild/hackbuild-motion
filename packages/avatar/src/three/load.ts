/**
 * Loading a character from a URL, bytes or a Blob, by format (glTF, VRM,
 * FBX, MMD), through the repair, the humanoid space and the wardrobe.
 */

import { type AnimationClip, LoadingManager, type Material, Mesh, type Object3D, type SkinnedMesh, Texture } from "three";
import { type GLTF, GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import type { HumanBone } from "@hackbuild/rig/bones";
import { type AvatarFormat, sniffFormat } from "../format.js";
import { hiddenInFile } from "../visibility.js";
import { repairMaterials, type RepairOptions, type RepairReport } from "./materials.js";
import { applyStartingVisibility, type FileTextures, fillMaps } from "./files.js";
import { type Humanoid, normalizeHumanoid, type NormalizeOptions } from "./humanoid.js";
import { Wardrobe } from "./wardrobe.js";
import { ExpressionRig, type ExpressionSink } from "./expressions.js";
import { HeadHider } from "./first-person.js";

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
  /** The head bone the skin follows, when `bones` are a rig that copies only rotations to it (three-vrm's normalized bones); the first person hider scales this one. */
  skinHead?: Object3D;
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
  const headBone = vrm?.skinHead ?? bones.head;
  const head = headBone ? new HeadHider(headBone) : null;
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
