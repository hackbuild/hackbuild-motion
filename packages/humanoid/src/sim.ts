/**
 * One robot in MuJoCo: compiled from its files, stepped at the model's own
 * timestep however the page's frames fall, reset to a keyframe, its joint
 * targets written to the position actuators, and its bodies' poses read in
 * MuJoCo's frame (z up, meters, quaternions w x y z). Every handle MuJoCo
 * made is freed by `dispose`.
 */

import { assistWrench } from "./assist.js";
import type { ModelFiles } from "./files.js";
import { qrotate, type Q } from "./quat.js";
import { HumanoidError, type MjData, type MjModel, type Mujoco } from "./runtime.js";

/** A body's world pose: position x y z and quaternion w x y z, in MuJoCo's frame. */
export interface Pose {
  pos: [number, number, number];
  quat: [number, number, number, number];
}

const FREE = 0;
const JOINT = 0;
const isArrayLike = (v: unknown): v is ArrayLike<number> => Array.isArray(v) || ArrayBuffer.isView(v);

/** A robot running in MuJoCo. */
export class Humanoid {
  readonly model: MjModel;
  readonly data: MjData;
  /** Joint names in model order (a free joint included). */
  readonly joints: string[];
  /** The joint each actuator drives, in actuator order (`targets[i]` is that joint's target for a position actuator); "" for an actuator on a tendon or a site. */
  readonly actuated: string[];
  readonly bodies: string[];
  readonly keyframes: string[];
  /** Files the model named that did not arrive. */
  readonly missing: string[];
  /** The model's timestep, seconds. */
  readonly timestep: number;
  private carry = 0;
  private gone = false;
  private ramp: { idx: number[]; from: number[]; to: number[]; t0: number; dur: number } | null = null;
  private motion: { play: (t: number) => ArrayLike<number>; idx: number[]; t0: number } | null = null;
  private assist: { t0: number; dur: number; height: number; mass: number; inertia: number; body: number; dof: number; qadr: number } | null = null;

  private constructor(private mj: Mujoco, model: MjModel, missing: string[]) {
    this.model = model;
    this.data = new mj.MjData(model);
    // names read from the model's name table: the binding's mj_id2name gives a stray string for unnamed objects
    const table = new Uint8Array(model.names.buffer, model.names.byteOffset, model.names.length);
    const dec = new TextDecoder();
    const name = (adr: Int32Array, i: number, kind: string) => {
      const a = adr[i]!;
      let e = a;
      while (e < table.length && table[e] !== 0) e++;
      return e > a ? dec.decode(table.subarray(a, e)) : `${kind} ${i}`;
    };
    this.joints = Array.from({ length: model.njnt }, (_, i) => name(model.name_jntadr, i, "joint"));
    this.bodies = Array.from({ length: model.nbody }, (_, i) => name(model.name_bodyadr, i, "body"));
    this.keyframes = Array.from({ length: model.nkey }, (_, i) => name(model.name_keyadr, i, "keyframe"));
    this.actuated = Array.from({ length: model.nu }, (_, i) => (model.actuator_trntype[i] === JOINT ? (this.joints[model.actuator_trnid[i * 2]!] ?? "") : ""));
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
    this.motion = null;
    this.endAssist();
  }

  /**
   * Eases the targets named (by actuated joint, or an array in actuator order) from where they are to
   * the new values over `seconds` of simulated time, on a smoothstep; others keep theirs. A sudden
   * jump in targets can topple a robot that a ramp of half a second leaves standing (measured on the G1).
   */
  moveTo(targets: Record<string, number> | ArrayLike<number>, seconds = 0.5): void {
    const idx: number[] = [];
    const to: number[] = [];
    if (isArrayLike(targets)) for (let i = 0; i < Math.min(this.data.ctrl.length, targets.length); i++) (idx.push(i), to.push(targets[i]!));
    else
      for (const [name, v] of Object.entries(targets)) {
        const i = this.actuated.indexOf(name);
        if (i < 0) throw new HumanoidError(`no actuator drives ${name}.`);
        idx.push(i);
        to.push(v);
      }
    this.motion = null;
    this.ramp = { idx, from: idx.map((i) => this.data.ctrl[i]!), to, t0: this.data.time, dur: Math.max(0, seconds) };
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
    r.idx.forEach((i, k) => (this.data.ctrl[i] = r.from[k]! + (r.to[k]! - r.from[k]!) * e));
    if (k >= 1) this.ramp = null;
  }

  /** Each actuated joint's target set to where the joint is now: the body holds its pose. Stops a running {@link moveTo}. */
  hold(): void {
    const { model, data } = this;
    this.ramp = null;
    this.motion = null;
    for (let i = 0; i < model.nu; i++) {
      if (model.actuator_trntype[i] !== JOINT) continue;
      const j = model.actuator_trnid[i * 2]!;
      data.ctrl[i] = data.qpos[model.jnt_qposadr[j]!]!;
    }
  }

  /** Advances by `seconds` in steps of the model's timestep, carrying the remainder; at most `max` seconds a call (default 0.1). Returns the steps run. */
  step(seconds: number, max = 0.1): number {
    if (this.gone) return 0;
    this.carry = Math.min(this.carry + (Number.isFinite(seconds) ? Math.max(0, seconds) : 0), max);
    // counted by division, so float drift in the carry never drops a step
    const n = Math.floor(this.carry / this.timestep + 1e-6);
    for (let i = 0; i < n; i++) {
      this.beforeStep();
      this.mj.mj_step(this.model, this.data);
    }
    this.carry = Math.max(0, this.carry - n * this.timestep);
    return n;
  }

  /** Runs `n` timesteps, calling `control` before each so a controller can set the actuators every step (a PD loop on motor actuators). */
  run(n: number, control?: (sim: Humanoid) => void): void {
    if (this.gone) return;
    for (let i = 0; i < n; i++) {
      // the ramp, a motion and the hand first, so a controller's output is what steps
      this.beforeStep();
      control?.(this);
      this.mj.mj_step(this.model, this.data);
    }
  }

  /**
   * Plays a motion on the position actuators: before each step the targets of `joints` are set from
   * `motion(t)`, t in seconds since play, values in the order of `joints`. moveTo, hold, reset and
   * getUp stop it.
   */
  play(motion: (t: number) => ArrayLike<number>, joints: readonly string[]): void {
    const idx = joints.map((j) => {
      const i = this.actuated.indexOf(j);
      if (i < 0) throw new HumanoidError(`no actuator drives ${j}.`);
      return i;
    });
    // a ramp on other joints (a get up's) carries on; on these the motion wins
    this.motion = { play: motion, idx, t0: this.data.time };
  }

  /** A keyframe's controls (the actuators' targets) by name or index, a copy in actuator order, to pass to moveTo. */
  targetsOf(key: string | number): number[] {
    const k = typeof key === "string" ? this.keyframes.indexOf(key) : key;
    if (k < 0 || k >= this.model.nkey) throw new HumanoidError(`the model has no keyframe ${key}; it has ${this.keyframes.join(", ") || "none"}.`);
    return Array.from(this.model.key_ctrl.subarray(k * this.model.nu, (k + 1) * this.model.nu));
  }

  /** True while a {@link play} runs. */
  get playing(): boolean {
    return this.motion !== null;
  }

  /**
   * Gets a fallen robot back on its feet over `seconds` (default 2.5): a spring and damper on the
   * root body lift it toward `height` and turn it upright, heading kept, holding its weight; the hand
   * lets go over the last 40 percent, on that timer, standing or not (the G1 stands by then in every
   * fall measured). With a keyframe (`key`, default the first) its controls ease in
   * on the actuators over the first 60 percent and `height` defaults to its root height; pass
   * `key: false` to leave the actuators to a controller (a policy on motors). Stops a motion or a move.
   */
  getUp(o: { key?: string | number | false; height?: number; seconds?: number } = {}): void {
    const { model, data } = this;
    let j = -1;
    for (let k = 0; k < model.njnt; k++) if (model.jnt_type[k] === FREE) (j = k), (k = model.njnt);
    if (j < 0) throw new HumanoidError("getting up needs a robot on a free joint.");
    const k = o.key === false ? -1 : typeof o.key === "string" ? this.keyframes.indexOf(o.key) : (o.key ?? (model.nkey > 0 ? 0 : -1));
    if (typeof o.key === "string" && k < 0) throw new HumanoidError(`the model has no keyframe ${o.key}; it has ${this.keyframes.join(", ") || "none"}.`);
    const qadr = model.jnt_qposadr[j]!;
    const height = o.height ?? (k >= 0 ? model.key_qpos[k * model.nq + qadr + 2]! : NaN);
    if (!Number.isFinite(height)) throw new HumanoidError("getting up needs a height: pass one, or a keyframe to read it from.");
    const seconds = Math.max(0.5, o.seconds ?? 2.5);
    this.motion = null;
    if (k >= 0) this.moveTo(this.targetsOf(k), seconds * 0.6);
    // the robot's own mass: the root body and everything below it, not props in the scene
    const root = model.jnt_bodyid[j]!;
    let mass = 0;
    for (let b = 1; b < model.nbody; b++) {
      let a = b;
      while (a > 0 && a !== root) a = model.body_parentid[a]!;
      if (a === root) mass += model.body_mass[b]!;
    }
    // a rod of the standing height turned about its end, as a fallen body pivots on the floor
    const inertia = (mass * height * height) / 3;
    this.assist = { t0: data.time, dur: seconds, height, mass, inertia, body: model.jnt_bodyid[j]!, dof: model.jnt_dofadr[j]!, qadr };
  }

  /** True while {@link getUp} still holds the robot. */
  get gettingUp(): boolean {
    return this.assist !== null;
  }

  private beforeStep(): void {
    this.applyRamp();
    const m = this.motion;
    if (m) {
      const v = m.play(this.data.time - m.t0);
      m.idx.forEach((i, k) => (this.data.ctrl[i] = v[k]!));
    }
    const a = this.assist;
    if (!a) return;
    const { data } = this;
    const u = (data.time - a.t0) / a.dur;
    if (u >= 1) return this.endAssist();
    const p = a.qadr, d = a.dof, q: Q = [data.qpos[p + 3]!, data.qpos[p + 4]!, data.qpos[p + 5]!, data.qpos[p + 6]!];
    // a free joint's angular velocity is in the body's frame; the hand works in the world's
    const w = qrotate(q, [data.qvel[d + 3]!, data.qvel[d + 4]!, data.qvel[d + 5]!]);
    const strength = u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4;
    const { force, torque } = assistWrench(
      { pos: [data.qpos[p]!, data.qpos[p + 1]!, data.qpos[p + 2]!], quat: q, vel: [data.qvel[d]!, data.qvel[d + 1]!, data.qvel[d + 2]!], angVel: w },
      { height: a.height, mass: a.mass, inertia: a.inertia, strength },
    );
    data.xfrc_applied.set([...force, ...torque], a.body * 6);
  }

  private endAssist(): void {
    if (this.assist && !this.gone) this.data.xfrc_applied.fill(0, this.assist.body * 6, this.assist.body * 6 + 6);
    this.assist = null;
  }

  /** Recomputes positions and poses from qpos without stepping time: call it after writing qpos by hand. */
  forward(): void {
    if (!this.gone) this.mj.mj_forward(this.model, this.data);
  }

  /** True once {@link dispose} ran; the data's arrays must not be read after that. */
  get disposed(): boolean {
    return this.gone;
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
    this.assist = null;
    this.motion = null;
    this.gone = true;
    this.data.delete();
    this.model.delete();
  }
}
