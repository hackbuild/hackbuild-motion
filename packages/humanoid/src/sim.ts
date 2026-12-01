/**
 * One robot in MuJoCo: compiled from its files, stepped at the model's own
 * timestep however the page's frames fall, reset to a keyframe, its joint
 * targets written to the position actuators, and its bodies' poses read in
 * MuJoCo's frame (z up, meters, quaternions w x y z). Every handle MuJoCo
 * made is freed by `dispose`.
 */

import type { ModelFiles } from "./files.js";
import { HumanoidError, type MjData, type MjModel, type Mujoco } from "./runtime.js";

/** A body's world pose: position x y z and quaternion w x y z, in MuJoCo's frame. */
export interface Pose {
  pos: [number, number, number];
  quat: [number, number, number, number];
}

const FREE = 0;
const isArrayLike = (v: unknown): v is ArrayLike<number> => Array.isArray(v) || ArrayBuffer.isView(v);

/** A robot running in MuJoCo. */
export class Humanoid {
  readonly model: MjModel;
  readonly data: MjData;
  /** Joint names in model order (a free joint included). */
  readonly joints: string[];
  /** The joint each actuator drives, in actuator order: `targets[i]` is that joint's target for a position actuator. */
  readonly actuated: string[];
  readonly bodies: string[];
  readonly keyframes: string[];
  /** Files the model named that did not arrive. */
  readonly missing: string[];
  /** The model's timestep, seconds. */
  readonly timestep: number;
  private carry = 0;
  private gone = false;
  private ramp: { from: Float64Array; to: Float64Array; t0: number; dur: number } | null = null;

  private constructor(private mj: Mujoco, model: MjModel, missing: string[]) {
    this.model = model;
    this.data = new mj.MjData(model);
    const name = (type: string, i: number) => mj.mj_id2name(model, mj.mjtObj[type]!.value, i) || `${type.replace("mjOBJ_", "").toLowerCase()} ${i}`;
    this.joints = Array.from({ length: model.njnt }, (_, i) => name("mjOBJ_JOINT", i));
    this.bodies = Array.from({ length: model.nbody }, (_, i) => name("mjOBJ_BODY", i));
    this.keyframes = Array.from({ length: model.nkey }, (_, i) => name("mjOBJ_KEY", i));
    this.actuated = Array.from({ length: model.nu }, (_, i) => this.joints[model.actuator_trnid[i * 2]!] ?? `actuator ${i}`);
    this.timestep = model.opt.timestep;
    this.missing = missing;
    mj.mj_forward(model, this.data);
  }

  /** Compiles a robot from its files; a model MuJoCo cannot compile is an error with MuJoCo's reason. */
  static open(mj: Mujoco, files: Pick<ModelFiles, "xml" | "assets"> & { missing?: string[] }): Humanoid {
    const vfs = new mj.MjVFS();
    try {
      for (const [path, bytes] of files.assets) vfs.addBuffer(path, bytes);
      let model: MjModel;
      try {
        model = mj.MjModel.from_xml_string(files.xml, vfs);
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e);
        throw new HumanoidError(`mujoco could not compile the model: ${why}${files.missing?.length ? `. files it names that did not arrive: ${files.missing.slice(0, 3).join(", ")}` : ""}`);
      }
      return new Humanoid(mj, model, files.missing ?? []);
    } finally {
      vfs.delete();
    }
  }

  /** Seconds simulated so far. */
  get time(): number {
    return this.data.time;
  }

  /** The actuators' controls: targets in radians for position actuators, a view on the model's data. */
  get targets(): Float64Array {
    return this.data.ctrl;
  }

  /** Back to a keyframe by name or index (its controls too), or to the model's rest state. */
  reset(key?: string | number): void {
    const k = typeof key === "string" ? this.keyframes.indexOf(key) : key;
    if (typeof key === "string" && k! < 0) throw new HumanoidError(`the model has no keyframe ${key}; it has ${this.keyframes.join(", ") || "none"}.`);
    if (k === undefined) this.mj.mj_resetData(this.model, this.data);
    else this.mj.mj_resetDataKeyframe(this.model, this.data, k);
    this.mj.mj_forward(this.model, this.data);
    this.carry = 0;
    this.ramp = null;
  }

  /**
   * Eases the targets named (by actuated joint, or an array in actuator order) from where they are to
   * the new values over `seconds` of simulated time, on a smoothstep; others keep theirs. A sudden
   * jump in targets can topple a robot that a ramp of half a second leaves standing (measured on the G1).
   */
  moveTo(targets: Record<string, number> | ArrayLike<number>, seconds = 0.5): void {
    const from = Float64Array.from(this.data.ctrl);
    const to = Float64Array.from(from);
    if (isArrayLike(targets)) for (let i = 0; i < Math.min(to.length, targets.length); i++) to[i] = targets[i]!;
    else
      for (const [name, v] of Object.entries(targets)) {
        const i = this.actuated.indexOf(name);
        if (i < 0) throw new HumanoidError(`no actuator drives ${name}.`);
        to[i] = v;
      }
    this.ramp = { from, to, t0: this.data.time, dur: Math.max(0, seconds) };
    if (seconds <= 0) this.applyRamp();
  }

  /** True while a {@link moveTo} is still easing. */
  get moving(): boolean {
    return this.ramp !== null;
  }

  private applyRamp() {
    const r = this.ramp;
    if (!r) return;
    const k = r.dur > 0 ? Math.min(1, (this.data.time - r.t0) / r.dur) : 1;
    const e = k * k * (3 - 2 * k);
    for (let i = 0; i < r.to.length; i++) this.data.ctrl[i] = r.from[i]! + (r.to[i]! - r.from[i]!) * e;
    if (k >= 1) this.ramp = null;
  }

  /** Each actuated joint's target set to where the joint is now: the body holds its pose. */
  hold(): void {
    const { model, data } = this;
    for (let i = 0; i < model.nu; i++) {
      const j = model.actuator_trnid[i * 2]!;
      data.ctrl[i] = data.qpos[model.jnt_qposadr[j]!]!;
    }
  }

  /** Advances by `seconds` in steps of the model's timestep, carrying the remainder; at most `max` seconds a call (default 0.1). Returns the steps run. */
  step(seconds: number, max = 0.1): number {
    if (this.gone) return 0;
    this.carry = Math.min(this.carry + Math.max(0, seconds), max);
    // counted by division, so float drift in the carry never drops a step
    const n = Math.floor(this.carry / this.timestep + 1e-6);
    for (let i = 0; i < n; i++) {
      this.applyRamp();
      this.mj.mj_step(this.model, this.data);
    }
    this.carry = Math.max(0, this.carry - n * this.timestep);
    return n;
  }

  /** Runs `n` timesteps, calling `control` before each so a controller can set the actuators every step (a PD loop on motor actuators). */
  run(n: number, control?: (sim: Humanoid) => void): void {
    if (this.gone) return;
    for (let i = 0; i < n; i++) {
      control?.(this);
      this.applyRamp();
      this.mj.mj_step(this.model, this.data);
    }
  }

  /** Where a hinge or slide joint keeps its position in qpos and its velocity in qvel, or null for a name the model lacks. */
  address(joint: string): { qpos: number; qvel: number } | null {
    const j = this.joints.indexOf(joint);
    return j < 0 ? null : { qpos: this.model.jnt_qposadr[j]!, qvel: this.model.jnt_dofadr[j]! };
  }

  /** A body's world pose, or null for a name the model lacks. */
  pose(body: string | number): Pose | null {
    const i = typeof body === "number" ? body : this.bodies.indexOf(body);
    if (i < 0 || i >= this.model.nbody) return null;
    const p = this.data.xpos, q = this.data.xquat;
    return { pos: [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!], quat: [q[i * 4]!, q[i * 4 + 1]!, q[i * 4 + 2]!, q[i * 4 + 3]!] };
  }

  /** The body carried by the first free joint (a robot's pelvis), or null when the robot is fixed to the world. */
  get rootBody(): string | null {
    for (let j = 0; j < this.model.njnt; j++) if (this.model.jnt_type[j] === FREE) return this.bodies[this.model.jnt_bodyid[j]!] ?? null;
    return null;
  }

  /** A shove: adds a velocity in m/s, in MuJoCo's world frame, to the body on the first free joint. False when there is none. */
  push(vx: number, vy: number, vz = 0): boolean {
    for (let j = 0; j < this.model.njnt; j++) {
      if (this.model.jnt_type[j] !== FREE) continue;
      const d = this.model.jnt_dofadr[j]!;
      this.data.qvel[d]! += vx;
      this.data.qvel[d + 1]! += vy;
      this.data.qvel[d + 2]! += vz;
      return true;
    }
    return false;
  }

  /** A hinge or slide joint's position and velocity, or null for a name the model lacks. */
  joint(name: string): { q: number; dq: number } | null {
    const j = this.joints.indexOf(name);
    if (j < 0) return null;
    return { q: this.data.qpos[this.model.jnt_qposadr[j]!]!, dq: this.data.qvel[this.model.jnt_dofadr[j]!]! };
  }

  /** Frees the model and its data. */
  dispose(): void {
    if (this.gone) return;
    this.gone = true;
    this.data.delete();
    this.model.delete();
  }
}
