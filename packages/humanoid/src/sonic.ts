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
import { Pace } from "./pace.js";
import { HumanoidError } from "./runtime.js";
import type { Humanoid } from "./sim.js";
import { SonicHistory, anchorSix, encoderInput, intoBody, type SonicState } from "./sonic-obs.js";
import { referenceFrames, type Motion } from "./sonic-motion.js";
import { SONIC, SONIC_JOINTS, toPolicyOrder } from "./sonic-tables.js";

type Q = [number, number, number, number];

export { G1_SONIC, SONIC, SONIC_JOINTS, toPolicyOrder } from "./sonic-tables.js";
export { SonicHistory, anchorSix, encoderInput, intoBody, type SonicState } from "./sonic-obs.js";
export { motionFromFrames, referenceFrames, squat, wave, type FramesOptions, type Motion, type ReferenceFrame, type SquatOptions, type WaveOptions } from "./sonic-motion.js";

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
  private still: number[] = SONIC_JOINTS.defaults.slice();
  private motion: Motion | null = null;
  private clock = 0;
  /** Bumped by play, so a tick that awaited inference across a restart does not move the new clock. */
  private plays = 0;
  /** True while getUp lifts the robot and the policy waits. */
  private lifting = false;
  /** Milliseconds the last tick's inference took (measured). */
  inferenceMs = 0;
  /**
   * The share of the time given to {@link advance} that ran: under 1 when inference outruns the
   * frames and time over the 0.1 s carry is dropped, so the robot moves slower than real time.
   */
  readonly pace = new Pace();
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

  /**
   * The reference pose the policy tracks, absolute angles in the model's joint order: the standing
   * angles by default, or where a playing motion is now. Setting it ends a motion.
   */
  get reference(): number[] {
    return this.motion ? this.motion(this.clock) : this.still;
  }
  set reference(pose: number[]) {
    this.motion = null;
    this.still = pose;
  }

  /**
   * Plays a moving reference from its start: each tick the encoder reads its next second as ten
   * frames 0.1 s apart, with velocities. On the G1 a squat tracks within 2.8 degrees on average and a
   * wave's elbow swings about 70 percent of its range (measured). Setting `reference` or `stop` ends it.
   */
  play(motion: Motion): void {
    this.motion = motion;
    this.clock = 0;
    this.plays++;
  }

  /** Ends a motion, holding the pose it had reached. */
  stop(): void {
    if (this.motion) this.reference = this.motion(this.clock);
  }

  /**
   * Gets the robot back up after a fall: the policy pauses and the motors hold the standing angles
   * while Humanoid.getUp lifts the robot to standing height and turns it upright over `seconds`;
   * then the policy takes over again from a fresh history. A playing motion ends; the reference goes
   * back to the standing angles.
   */
  getUp(seconds = 2.5): void {
    if (this.sim.disposed) return;
    this.reference = SONIC_JOINTS.defaults.slice();
    this.sim.getUp({ key: false, height: 0.79, seconds });
    this.lifting = true;
  }

  /** True while {@link getUp} lifts the robot and the policy waits. */
  get gettingUp(): boolean {
    return this.lifting;
  }

  /** Whether a motion is playing. */
  get playing(): boolean {
    return this.motion !== null;
  }

  /** Seconds into the playing motion, 0 when none plays. */
  get motionTime(): number {
    return this.motion ? this.clock : 0;
  }

  /** The robot back at the standing angles, upright at the origin, and the history primed. A playing motion ends there, the reference back at the standing angles; a still reference is kept. */
  reset(): void {
    const { sim } = this;
    if (sim.disposed) return;
    if (this.motion) this.reference = SONIC_JOINTS.defaults.slice();
    this.generation++;
    this.lifting = false;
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
    if (this.lifting) {
      if (this.sim.gettingUp) return this.pd(SONIC_JOINTS.defaults);
      // standing again: the policy starts from a history of this pose, not of the fall
      this.lifting = false;
      this.last.fill(0);
      this.history.prime(this.state());
    }
    const d = this.sim.data;
    const gen = this.generation;
    const t0 = performance.now();
    this.history.add(this.state(), this.last);
    const anchor = anchorSix([d.qpos[3]!, d.qpos[4]!, d.qpos[5]!, d.qpos[6]!]);
    const motion = this.motion, plays = this.plays;
    const ref = motion ? referenceFrames(motion, this.clock) : [{ q: toPolicyOrder(this.still) }];
    const a = await this.sonic.act(encoderInput(ref, anchor), this.history);
    if (gen !== this.generation || this.sim.disposed || this.lifting) return;
    if (motion && this.plays === plays && this.motion === motion) this.clock += 1 / SONIC.hz;
    this.inferenceMs = performance.now() - t0;
    this.last = Float32Array.from(a);
    const pi = SONIC_JOINTS.policyIndex;
    const targets = SONIC_JOINTS.defaults.map((v, j) => v + a[pi[j]!]! * SONIC_JOINTS.scale[j]!);
    this.pd(targets);
  }

  /** One tick of timesteps with the motors on a PD loop toward `targets` (the model's joint order). */
  private pd(targets: readonly number[]): void {
    const d = this.sim.data;
    for (let j = 0; j < 29; j++) this.targets[j] = targets[j]!;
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
   * `most` is the most of `seconds` one call adds (default 0.1 s): a page on a slow device that would
   * rather keep its frame rate passes less, such as 0.05, and the time it leaves out counts as dropped
   * in {@link pace}.
   */
  async advance(seconds: number, most = 0.1): Promise<number> {
    if (this.sim.disposed) return 0;
    const per = 1 / SONIC.hz;
    const asked = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
    const take = Math.min(asked, most >= 0 ? most : 0.1); // not a number or under 0: the default
    const over = Math.max(0, this.carry + take - 0.1);
    this.carry = Math.min(this.carry + take, 0.1);
    this.pace.add(asked, asked - take + over);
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
