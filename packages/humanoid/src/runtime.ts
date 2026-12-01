/**
 * MuJoCo in the page: Google DeepMind's WebAssembly build (`@mujoco/mujoco`,
 * Apache-2.0), the single threaded one, so the page needs no cross-origin
 * isolation. This library never bundles it: pass the factory a bundler
 * imported, or it loads at run time from a URL (default the pinned copy on
 * jsDelivr, its wasm read beside it), and the page is told whose licence
 * applies. The types here cover the part of its surface this library uses.
 */

/** The @mujoco/mujoco version the default URL pins. */
export const MUJOCO_VERSION = "4.0.1";

/** Where MuJoCo loads from when no factory is given. */
export const MUJOCO_URL = `https://cdn.jsdelivr.net/npm/@mujoco/mujoco@${MUJOCO_VERSION}/mujoco.js`;

/** The line a page shows the first time MuJoCo loads. */
export const MUJOCO_LICENCE = "mujoco by google deepmind, under the apache license 2.0 (https://github.com/google-deepmind/mujoco). it loads at run time and is not part of this library.";

/** A compiled model: sizes, options and the arrays this library reads. */
export interface MjModel {
  nq: number;
  nv: number;
  nu: number;
  nbody: number;
  njnt: number;
  ngeom: number;
  nmesh: number;
  nkey: number;
  opt: { timestep: number };
  jnt_type: Int32Array;
  jnt_qposadr: Int32Array;
  jnt_dofadr: Int32Array;
  jnt_bodyid: Int32Array;
  /** Each body's mass, kilograms. */
  body_mass: Float64Array;
  /** Each keyframe's qpos, nq per keyframe. */
  key_qpos: Float64Array;
  /** Each keyframe's controls, nu per keyframe. */
  key_ctrl: Float64Array;
  /** The reference configuration; a hinge turns its body by its angle minus this. */
  qpos0: Float64Array;
  /** Each joint's axis in its body's frame, 3 per joint. */
  jnt_axis: Float64Array;
  /** Each joint's range, lower and upper, used when `jnt_limited` is set. */
  jnt_range: Float64Array;
  /** Whether each joint's range applies. */
  jnt_limited: Uint8Array;
  /** Each body's parent body; the world is body 0 and its own parent. */
  body_parentid: Int32Array;
  /** Each body's position in its parent's frame at qpos0, 3 per body. */
  body_pos: Float64Array;
  /** Each body's orientation in its parent's frame at qpos0, [w, x, y, z] per body. */
  body_quat: Float64Array;
  actuator_trnid: Int32Array;
  /** What each actuator moves: 0 a joint. */
  actuator_trntype: Int32Array;
  /** Each actuator's bias: 0 none (a motor), 1 affine (a position or velocity servo). */
  actuator_biastype: Int32Array;
  /** All names, zero terminated, and where each kind's names start. */
  names: Int8Array;
  name_bodyadr: Int32Array;
  name_jntadr: Int32Array;
  name_keyadr: Int32Array;
  name_actuatoradr: Int32Array;
  geom_type: Int32Array;
  geom_size: Float64Array;
  geom_rgba: Float32Array;
  geom_group: Int32Array;
  geom_dataid: Int32Array;
  mesh_vertadr: Int32Array;
  mesh_vertnum: Int32Array;
  mesh_faceadr: Int32Array;
  mesh_facenum: Int32Array;
  mesh_vert: Float32Array;
  mesh_face: Int32Array;
  delete(): void;
}

/** A model's state; the arrays are views on the wasm heap, live after each step. */
export interface MjData {
  time: number;
  qpos: Float64Array;
  qvel: Float64Array;
  ctrl: Float64Array;
  /** A force and a torque applied to each body, world frame at its centre of mass, 6 per body. */
  xfrc_applied: Float64Array;
  xpos: Float64Array;
  xquat: Float64Array;
  geom_xpos: Float64Array;
  geom_xmat: Float64Array;
  delete(): void;
}

/** MuJoCo's virtual file system, for the files a model names. */
export interface MjVFS {
  addBuffer(name: string, bytes: Uint8Array): void;
  delete(): void;
}

/** The MuJoCo module: the classes and functions this library calls. */
export interface Mujoco {
  MjModel: { from_xml_string(xml: string, vfs?: MjVFS): MjModel };
  MjData: new (model: MjModel) => MjData;
  MjVFS: new () => MjVFS;
  mj_step(model: MjModel, data: MjData): void;
  mj_forward(model: MjModel, data: MjData): void;
  mj_resetData(model: MjModel, data: MjData): void;
  mj_resetDataKeyframe(model: MjModel, data: MjData, key: number): void;
  mj_id2name(model: MjModel, type: number, id: number): string;
  mjtObj: Record<string, { value: number }>;
}

/** Options for {@link loadMujoco}. */
export interface MujocoOptions {
  /** The default export of `@mujoco/mujoco`, when a bundler imports it. */
  factory?: (options?: Record<string, unknown>) => Promise<unknown>;
  /** Where mujoco.js lives when no factory is given. Default {@link MUJOCO_URL}. */
  url?: string;
  /** The wasm as bytes or a URL. Default mujoco.wasm beside mujoco.js. */
  wasm?: ArrayBuffer | Uint8Array | string;
  /** Called once with {@link MUJOCO_LICENCE} when MuJoCo loads. */
  onLicence?: (line: string) => void;
}

/** A model or runtime this library cannot open, with the reason in words a page can show. */
export class HumanoidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HumanoidError";
  }
}

const loads = new Map<unknown, Promise<Mujoco>>();

/** Loads MuJoCo once per factory or URL and resolves to the module. */
export function loadMujoco(o: MujocoOptions = {}): Promise<Mujoco> {
  const key = o.factory ?? o.url ?? MUJOCO_URL;
  const have = loads.get(key);
  if (have) return have;
  const p = (async () => {
    let factory = o.factory;
    // a relative url resolves against the page, as a script tag's would, not against this file
    const url = new URL(o.url ?? MUJOCO_URL, (globalThis as { location?: { href: string } }).location?.href).href;
    if (!factory) {
      try {
        factory = ((await import(/* @vite-ignore */ /* webpackIgnore: true */ url)) as { default: NonNullable<MujocoOptions["factory"]> }).default;
      } catch (e) {
        throw new HumanoidError(`mujoco did not load from ${url}: ${e instanceof Error ? e.message : String(e)}. check the connection, or pass the factory from @mujoco/mujoco.`);
      }
    }
    const opts: Record<string, unknown> = {};
    const w = o.wasm;
    if (w instanceof ArrayBuffer || ArrayBuffer.isView(w)) opts.wasmBinary = w;
    else if (typeof w === "string") opts.locateFile = () => w;
    else if (!o.factory) opts.locateFile = (path: string) => new URL(path, url).href;
    const mj = (await factory(opts)) as Mujoco;
    o.onLicence?.(MUJOCO_LICENCE);
    return mj;
  })();
  loads.set(key, p);
  p.catch(() => loads.delete(key));
  return p;
}
