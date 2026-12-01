/**
 * GEAR-SONIC, NVIDIA's whole body controller for the Unitree G1, run in the
 * page: an encoder turns a reference motion into a 64 number token, a decoder
 * turns the token and ten ticks of the robot's state into 29 joint actions,
 * 50 times a second; a PD loop here turns actions into motor torques at every
 * MuJoCo step. Written for this library from the published deployment
 * description and parameters (observation names, sizes and order, joint
 * orders, gains from motor armature, action scale, default angles). The
 * details the description leaves open were settled by trial on the deploy
 * model: joint positions relative to the default angles, the reference in
 * absolute angles, histories oldest first, a rotation's first two columns
 * row by row, and the anchor as the base's tilt against an upright reference
 * that follows the robot's heading (measured: only that combination stands).
 * The weights are NVIDIA's, under the NVIDIA Open Model License, and load at
 * run time; onnxruntime-web is an optional peer, passed in or loaded from a URL.
 */

import { G1 } from "./g1.js";
import { HumanoidError } from "./runtime.js";
import type { Humanoid } from "./sim.js";

/** The policy files and their terms. */
export const SONIC = {
  name: "gear-sonic, the default g1 controller",
  /** Hugging Face revision the URLs pin. */
  revision: "6733128a3d8a523b1418b06bca3cdf61c8b0987f",
  encoder: "https://huggingface.co/nvidia/GEAR-SONIC/resolve/6733128a3d8a523b1418b06bca3cdf61c8b0987f/model_encoder.onnx",
  decoder: "https://huggingface.co/nvidia/GEAR-SONIC/resolve/6733128a3d8a523b1418b06bca3cdf61c8b0987f/model_decoder.onnx",
  /** Encoder and decoder together, in bytes (vendor: Hugging Face's sizes). */
  bytes: 50_100_513 + 40_900_688,
  hz: 50,
  licence: "gear-sonic weights by nvidia. licensed by nvidia corporation under the nvidia open model license (https://huggingface.co/nvidia/GEAR-SONIC/blob/main/LICENSE). they load at run time and are not part of this library.",
} as const;

/** The G1 model the policy was deployed on: motor actuators, its own joint damping, armature and friction. */
export const G1_SONIC = {
  name: "unitree g1, 29 joints, the gear-sonic deploy model",
  /** The scene, at GR00T-WholeBodyControl commit 2a5e6a1; it includes the robot file beside it. */
  url: "https://raw.githubusercontent.com/NVlabs/GR00T-WholeBodyControl/2a5e6a1b55d9d0205a96e757b86007ec020cf589/gear_sonic_deploy/g1/scene_29dof.xml",
  /** The meshes are in Git LFS; pass this as `assetBase` to `fetchModel`. */
  assetBase: "https://media.githubusercontent.com/media/NVlabs/GR00T-WholeBodyControl/2a5e6a1b55d9d0205a96e757b86007ec020cf589/gear_sonic_deploy/g1/",
  licence: "g1 deploy model from nvidia's gr00t-wholebodycontrol (apache-2.0), meshes copyright unitree robotics (bsd-3-clause). they load at run time and are not part of this library.",
} as const;

// motor constants of the deployment parameters: armature (kg m2), effort limit (N m)
const MOTORS = { m22: [0.025101925, 139], m14: [0.01017752, 88], m5020: [0.003609725, 25], m4010: [0.00425, 5] } as const;
type Motor = keyof typeof MOTORS;
// each joint's motor, in the model's order (G1.joints)
const MOTOR_OF: Motor[] = [
  "m22", "m22", "m14", "m22", "m5020", "m5020", "m22", "m22", "m14", "m22", "m5020", "m5020",
  "m14", "m5020", "m5020",
  "m5020", "m5020", "m5020", "m5020", "m5020", "m4010", "m4010",
  "m5020", "m5020", "m5020", "m5020", "m5020", "m4010", "m4010",
];
// ankles and waist roll and pitch run at twice their motor's gains
const DOUBLED = new Set([4, 5, 10, 11, 13, 14]);
const OMEGA = 10 * 2 * Math.PI;
const ZETA = 2;

/** The deployment's joint tables, each in the model's joint order (`G1.joints`). */
export const SONIC_JOINTS = {
  /** Standing angles, radians. */
  defaults: [-0.312, 0, 0, 0.669, -0.363, 0, -0.312, 0, 0, 0.669, -0.363, 0, 0, 0, 0, 0.2, 0.2, 0, 0.6, 0, 0, 0, 0.2, -0.2, 0, 0.6, 0, 0, 0],
  /** Position gain, N m per rad: armature times (10 Hz in rad/s) squared (computed). */
  kp: MOTOR_OF.map((m, j) => MOTORS[m][0] * OMEGA * OMEGA * (DOUBLED.has(j) ? 2 : 1)),
  /** Velocity gain, N m s per rad: 2 times damping ratio 2 times armature times omega (computed). */
  kd: MOTOR_OF.map((m, j) => 2 * ZETA * MOTORS[m][0] * OMEGA * (DOUBLED.has(j) ? 2 : 1)),
  /** Torque limit, N m. */
  effort: MOTOR_OF.map((m) => MOTORS[m][1]),
  /** Radians per unit of action: 0.25 times effort over stiffness (computed). */
  scale: MOTOR_OF.map((m) => (0.25 * MOTORS[m][1]) / (MOTORS[m][0] * OMEGA * OMEGA)),
  /** The policy's (IsaacLab) index of each joint. */
  policyIndex: [0, 3, 6, 9, 13, 17, 1, 4, 7, 10, 14, 18, 2, 5, 8, 11, 15, 19, 21, 23, 25, 27, 12, 16, 20, 22, 24, 26, 28],
};

/** A model order array (29) in the policy's order. */
export function toPolicyOrder(v: ArrayLike<number>): number[] {
  const out = new Array<number>(29).fill(0);
  for (let j = 0; j < 29; j++) out[SONIC_JOINTS.policyIndex[j]!] = v[j]!;
  return out;
}

type Q = [number, number, number, number];

/** Rotates world vector v into the frame of quaternion q (w x y z): R(q) transposed times v. */
export function intoBody(q: Q, v: [number, number, number]): [number, number, number] {
  const [w, x, y, z] = q;
  const r = [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
  return [0, 1, 2].map((i) => r[0]![i]! * v[0] + r[1]![i]! * v[1] + r[2]![i]! * v[2]) as [number, number, number];
}

/**
 * The anchor observation for an upright reference: the base's tilt with its heading removed (heading is
 * the normalized (w, 0, 0, z) of the quaternion), as the first two columns of the rotation from base to
 * reference, read row by row.
 */
export function anchorSix(base: Q): number[] {
  const [w, x, y, z] = base;
  const n = Math.max(Math.hypot(w, z), 1e-9);
  const hw = w / n, hz = z / n;
  // base without heading: conj(h) * q; the relative rotation is its conjugate
  const rw = hw * w + hz * z, rx = -(hw * x + hz * y), ry = -(hw * y - hz * x), rz = -(hw * z - hz * w);
  const r00 = 1 - 2 * (ry * ry + rz * rz), r01 = 2 * (rx * ry - rw * rz);
  const r10 = 2 * (rx * ry + rw * rz), r11 = 1 - 2 * (rx * rx + rz * rz);
  const r20 = 2 * (rx * rz - rw * ry), r21 = 2 * (ry * rz + rw * rx);
  return [r00, r01, r10, r11, r20, r21];
}

/**
 * The encoder's 1762 inputs in its g1 mode: mode 0, then ten reference frames 0.1 s apart of joint
 * angles (absolute, policy order) and velocities, then ten anchor observations; the other modes' parts
 * stay zero. `ref` holds 10 frames, or 1 repeated.
 */
export function encoderInput(ref: { q: ArrayLike<number>; dq?: ArrayLike<number> }[], anchor: number[]): Float32Array {
  const e = new Float32Array(1762);
  const frame = (f: number) => ref[Math.min(f, ref.length - 1)]!;
  let o = 4; // mode id 0, three zeros
  for (let f = 0; f < 10; f++) for (let k = 0; k < 29; k++) e[o++] = frame(f).q[k]!;
  for (let f = 0; f < 10; f++) for (let k = 0; k < 29; k++) e[o++] = frame(f).dq?.[k] ?? 0;
  o += 10 + 1 + 6; // root height windows and the single anchor belong to other modes
  for (let f = 0; f < 10; f++) for (let k = 0; k < 6; k++) e[o++] = anchor[k]!;
  return e;
}

/** One control tick of robot state, in the policy's order. */
export interface SonicState {
  angularVelocity: number[];
  /** Joint angles minus the default angles. */
  q: number[];
  dq: number[];
  gravity: number[];
}

/** Ten ticks of state and actions, oldest first, laid out as the decoder reads them. */
export class SonicHistory {
  private av: number[][] = [];
  private q: number[][] = [];
  private dq: number[][] = [];
  private act: number[][] = [];
  private g: number[][] = [];

  /** Fills all ten ticks with one state and zero actions. */
  prime(s: SonicState): void {
    for (const k of ["av", "q", "dq", "act", "g"] as const) this[k] = [];
    for (let i = 0; i < 10; i++) this.add(s, new Array(29).fill(0));
  }

  /** Adds a tick's state, with the actions the last tick produced. */
  add(s: SonicState, lastAction: ArrayLike<number>): void {
    const keep = (a: number[][], v: number[]) => {
      a.push(v);
      if (a.length > 10) a.shift();
    };
    keep(this.av, s.angularVelocity);
    keep(this.q, s.q);
    keep(this.dq, s.dq);
    keep(this.act, Array.from(lastAction));
    keep(this.g, s.gravity);
  }

  /** The decoder's 994 inputs: the token, then each history oldest first. */
  decoderInput(token: ArrayLike<number>): Float32Array {
    const d = new Float32Array(994);
    let p = 0;
    for (let k = 0; k < 64; k++) d[p++] = token[k]!;
    for (const h of [this.av, this.q, this.dq, this.act, this.g]) for (const tick of h) for (const v of tick) d[p++] = v;
    return d;
  }
}

/** The parts of onnxruntime-web this library calls. */
export interface Ort {
  InferenceSession: { create(model: Uint8Array, options?: Record<string, unknown>): Promise<OrtSession> };
  Tensor: new (type: "float32", data: Float32Array, dims: number[]) => unknown;
  env: { wasm: { numThreads?: number; wasmPaths?: string } };
}
/** An onnxruntime session. */
export interface OrtSession {
  run(feeds: Record<string, unknown>): Promise<Record<string, { data: unknown }>>;
  release?(): Promise<void>;
}

/** Where onnxruntime-web loads from when no module is given. */
export const ORT_URL = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.2/dist/ort.wasm.min.mjs";

/** Options for {@link Sonic.load}. */
export interface SonicOptions {
  /** The onnxruntime-web module; default loaded from {@link ORT_URL}. */
  ort?: Ort;
  /** Where to load onnxruntime-web from. Default {@link ORT_URL}; its wasm is read beside it. */
  ortUrl?: string;
  /** The encoder as a URL or bytes. Default {@link SONIC}'s pinned URL. */
  encoder?: string | Uint8Array | ArrayBuffer;
  /** The decoder as a URL or bytes. Default {@link SONIC}'s pinned URL. */
  decoder?: string | Uint8Array | ArrayBuffer;
  /** The fetch the policy files load through. Default the page's own. */
  fetch?: typeof fetch;
  /** Called with {@link SONIC}'s licence line when the weights load. */
  onLicence?: (line: string) => void;
  /** Bytes read of the two files together. */
  onProgress?: (loaded: number, total: number) => void;
}

async function bytesOf(src: string | Uint8Array | ArrayBuffer, f: typeof fetch, progress: (n: number) => void): Promise<Uint8Array> {
  if (typeof src !== "string") return src instanceof Uint8Array ? src : new Uint8Array(src);
  const r = await f(src);
  if (!r.ok || !r.body) throw new HumanoidError(`the policy file ${src} answered ${r.status}.`);
  const reader = r.body.getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    n += value.byteLength;
    progress(value.byteLength);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) (out.set(p, o), (o += p.byteLength));
  return out;
}

/** The loaded policy: an encoder and a decoder session. Drive a G1 with {@link Sonic.drive}. */
export class Sonic {
  private constructor(
    readonly ort: Ort,
    private encoder: OrtSession,
    private decoder: OrtSession,
  ) {}

  /** Loads onnxruntime-web and both policy files. */
  static async load(o: SonicOptions = {}): Promise<Sonic> {
    let ort = o.ort;
    if (!ort) {
      // a relative url resolves against the page, not against this file
      const url = new URL(o.ortUrl ?? ORT_URL, (globalThis as { location?: { href: string } }).location?.href).href;
      try {
        ort = (await import(/* @vite-ignore */ /* webpackIgnore: true */ url)) as Ort;
      } catch (e) {
        throw new HumanoidError(`onnxruntime-web did not load from ${url}: ${e instanceof Error ? e.message : String(e)}.`);
      }
      ort.env.wasm.wasmPaths = new URL("./", url).href;
    }
    ort.env.wasm.numThreads = 1;
    const f = o.fetch ?? globalThis.fetch.bind(globalThis);
    let loaded = 0;
    const tick = (n: number) => o.onProgress?.((loaded += n), SONIC.bytes);
    const [eb, db] = await Promise.all([bytesOf(o.encoder ?? SONIC.encoder, f, tick), bytesOf(o.decoder ?? SONIC.decoder, f, tick)]);
    const [encoder, decoder] = await Promise.all([ort.InferenceSession.create(eb), ort.InferenceSession.create(db)]);
    o.onLicence?.(SONIC.licence);
    return new Sonic(ort, encoder, decoder);
  }

  /** The decoder's actions (policy order) for one tick. */
  async act(encoderIn: Float32Array, history: SonicHistory): Promise<Float32Array> {
    const T = this.ort.Tensor;
    const token = (await this.encoder.run({ obs_dict: new T("float32", encoderIn, [1, 1762]) })).encoded_tokens!.data as Float32Array;
    return (await this.decoder.run({ obs_dict: new T("float32", history.decoderInput(token), [1, 994]) })).action!.data as Float32Array;
  }

  /** A driver for a G1 whose 29 joints are on motor actuators (the {@link G1_SONIC} model). */
  drive(sim: Humanoid): SonicDriver {
    return new SonicDriver(this, sim);
  }

  async dispose(): Promise<void> {
    await Promise.all([this.encoder.release?.(), this.decoder.release?.()]);
  }
}

/** Runs the policy on one robot: 50 ticks a second, the PD loop at every timestep between. */
export class SonicDriver {
  /** The reference pose the policy tracks, absolute angles in the model's joint order. Default the standing angles. */
  reference: number[] = SONIC_JOINTS.defaults.slice();
  /** Milliseconds the last tick's inference took (measured). */
  inferenceMs = 0;
  private adr: { qpos: number; qvel: number }[];
  private act: number[];
  private history = new SonicHistory();
  private targets = SONIC_JOINTS.defaults.slice();
  private last = new Float32Array(29);
  private carry = 0;
  private busy = false;
  private perTick: number;
  /** Bumped by reset, so a tick that awaited inference across a reset drops its result. */
  private generation = 0;

  constructor(
    private sonic: Sonic,
    readonly sim: Humanoid,
  ) {
    this.adr = G1.joints.map((j) => {
      const a = sim.address(j);
      if (!a) throw new HumanoidError(`the robot has no joint ${j}; the policy drives the unitree g1.`);
      return a;
    });
    this.act = G1.joints.map((j) => {
      const i = sim.actuated.indexOf(j);
      if (i < 0) throw new HumanoidError(`no actuator drives ${j}; load the g1 deploy model (G1_SONIC), whose joints are on motors.`);
      // a position or velocity servo would read the torques as targets
      if (sim.model.actuator_biastype[i] !== 0) throw new HumanoidError(`${j} is on a servo actuator, not a motor; load the g1 deploy model (G1_SONIC), whose joints are on motors.`);
      return i;
    });
    this.perTick = Math.max(1, Math.round(1 / SONIC.hz / sim.timestep));
    this.reset();
  }

  /** The robot back at the standing angles, upright at the origin, and the history primed. */
  reset(): void {
    const { sim } = this;
    if (sim.disposed) return;
    this.generation++;
    sim.reset();
    const d = sim.data;
    d.qpos[2] = 0.79;
    for (let j = 0; j < 29; j++) d.qpos[this.adr[j]!.qpos] = SONIC_JOINTS.defaults[j]!;
    sim.forward();
    this.targets = SONIC_JOINTS.defaults.slice();
    this.last.fill(0);
    this.carry = 0;
    this.history.prime(this.state());
  }

  /** The robot's state this tick, in the policy's order. */
  state(): SonicState {
    const d = this.sim.data;
    const quat: Q = [d.qpos[3]!, d.qpos[4]!, d.qpos[5]!, d.qpos[6]!];
    return {
      angularVelocity: [d.qvel[3]!, d.qvel[4]!, d.qvel[5]!],
      q: toPolicyOrder(this.adr.map((a, j) => d.qpos[a.qpos]! - SONIC_JOINTS.defaults[j]!)),
      dq: toPolicyOrder(this.adr.map((a) => d.qvel[a.qvel]!)),
      gravity: intoBody(quat, [0, 0, -1]),
    };
  }

  /** One control tick: the policy's actions to joint targets, then the PD loop for one tick of timesteps. A tick that a reset or dispose overtakes does nothing more. */
  async tick(): Promise<void> {
    if (this.sim.disposed) return;
    const d = this.sim.data;
    const gen = this.generation;
    const t0 = performance.now();
    this.history.add(this.state(), this.last);
    const anchor = anchorSix([d.qpos[3]!, d.qpos[4]!, d.qpos[5]!, d.qpos[6]!]);
    const a = await this.sonic.act(encoderInput([{ q: toPolicyOrder(this.reference) }], anchor), this.history);
    if (gen !== this.generation || this.sim.disposed) return;
    this.inferenceMs = performance.now() - t0;
    this.last = Float32Array.from(a);
    const pi = SONIC_JOINTS.policyIndex;
    for (let j = 0; j < 29; j++) this.targets[j] = SONIC_JOINTS.defaults[j]! + a[pi[j]!]! * SONIC_JOINTS.scale[j]!;
    const { kp, kd, effort } = SONIC_JOINTS;
    this.sim.run(this.perTick, () => {
      for (let j = 0; j < 29; j++) {
        const tau = kp[j]! * (this.targets[j]! - d.qpos[this.adr[j]!.qpos]!) - kd[j]! * d.qvel[this.adr[j]!.qvel]!;
        d.ctrl[this.act[j]!] = Math.max(-effort[j]!, Math.min(effort[j]!, tau));
      }
    });
  }

  /**
   * Advances by `seconds` in whole ticks, carrying the rest, at most 0.1 s of carry. A call while a tick
   * runs adds its time to the carry and returns 0. Returns the ticks run; 0 once the robot is disposed.
   */
  async advance(seconds: number): Promise<number> {
    if (this.sim.disposed) return 0;
    const per = 1 / SONIC.hz;
    this.carry = Math.min(this.carry + (Number.isFinite(seconds) ? Math.max(0, seconds) : 0), 0.1);
    if (this.busy) return 0;
    this.busy = true;
    try {
      const n = Math.floor(this.carry / per + 1e-6);
      for (let i = 0; i < n; i++) await this.tick();
      this.carry = Math.max(0, this.carry - n * per);
      return n;
    } finally {
      this.busy = false;
    }
  }
}
