/**
 * Which motions and expressions play, and how they cross. A new motion fades
 * in while the ones before fade out from where they were. A motion that does
 * not loop starts its fade out before its end, and with autoplay an idle
 * motion starts then, so the two cross instead of dipping to the defaults.
 * Every motion or expression replaced fades out from the weight it had
 * reached. Time is passed in, so both test without the core.
 */

import type { MotionRef } from "./files.js";
import { ease, parseExpression, parseMotion, sampleMotion, type Expression, type Motion, type MotionFrame } from "./motion.js";
import type { PoseGroups } from "./pose.js";

interface Playing {
  m: Motion;
  start: number;
  /** Seconds after start when its fade out began, or null while it plays. */
  outAt: number | null;
}

const faded = (p: Playing, now: number) => p.outAt !== null && now - p.start - p.outAt >= p.m.fadeOut;
/** When a motion that does not loop starts to fade out: its fade out before its end, but never before it has played its fade in or its whole length if shorter; a motion with no length never ends on its own. */
const endOf = (m: Motion) => (m.duration > 0 ? Math.max(m.duration - m.fadeOut, Math.min(m.duration, m.fadeIn)) : Infinity);

/** A model's motions by group, and the ones playing now. */
export class MotionPlayer {
  private groups = new Map<string, Motion[]>();
  private cur: Playing | null = null;
  private fading: Playing[] = [];
  /** The first group whose name holds "idle", or null. */
  readonly idle: string | null;

  /** `auto` starts an idle motion whenever nothing plays. */
  constructor(refs: MotionRef[], private rng: () => number, private auto = true) {
    for (const r of refs) {
      if (!r.json) continue;
      const fades = { ...(r.fadeIn !== undefined ? { fadeIn: r.fadeIn } : {}), ...(r.fadeOut !== undefined ? { fadeOut: r.fadeOut } : {}) };
      const list = this.groups.get(r.group) ?? [];
      list.push(parseMotion(r.json, fades));
      this.groups.set(r.group, list);
    }
    this.idle = [...this.groups.keys()].find((g) => /idle/i.test(g)) ?? null;
  }

  /** Motion groups and how many motions each holds that loaded. */
  get counts(): Record<string, number> {
    return Object.fromEntries([...this.groups].map(([g, l]) => [g, l.length]));
  }

  /** The motion playing now, and how many are fading out. */
  get playing(): { motion: Motion | null; fading: number } {
    return { motion: this.cur?.m ?? null, fading: this.fading.length };
  }

  /** Starts a motion of a group, by index or at random; false when the group has none. */
  play(group: string, now: number, index?: number): boolean {
    const list = this.groups.get(group);
    if (!list?.length) return false;
    const m = list[index ?? Math.floor(this.rng() * list.length)] ?? list[0]!;
    this.retire(now);
    this.cur = { m, start: now, outAt: null };
    return true;
  }

  /** Advances to `now` and returns what to apply, oldest first, the playing motion last. */
  step(now: number): MotionFrame[] {
    const c = this.cur;
    if (c && !c.m.loop && now - c.start >= endOf(c.m)) {
      this.retire(now);
      if (this.auto && this.idle) this.play(this.idle, now);
    }
    if (!this.cur && this.auto && this.idle) this.play(this.idle, now);
    this.fading = this.fading.filter((p) => !faded(p, now));
    const out = this.fading.map((p) => sampleMotion(p.m, now - p.start, 1, p.outAt));
    if (this.cur) out.push(sampleMotion(this.cur.m, now - this.cur.start, 1, null));
    return out;
  }

  private retire(now: number) {
    if (!this.cur) return;
    this.fading.push({ ...this.cur, outAt: now - this.cur.start });
    this.cur = null;
  }
}

/** A model's expressions by name, the one shown and the ones fading out. */
export class ExpressionPlayer {
  private byName: Map<string, Expression>;
  private on: { e: Expression; start: number } | null = null;
  /** Expressions fading out, each from the weight it had reached. */
  private off: { e: Expression; start: number; from: number }[] = [];

  constructor(list: { name: string; json: unknown }[]) {
    this.byName = new Map(list.map((e) => [e.name, parseExpression(e.json)]));
  }

  get names(): string[] {
    return [...this.byName.keys()];
  }

  /** Fades to an expression by name, or back to none; false for a name the model lacks. */
  set(name: string | null, now: number): boolean {
    const e = name === null ? null : this.byName.get(name);
    if (e === undefined) return false;
    if (this.on) this.off.push({ e: this.on.e, start: now, from: this.weightOn(now) });
    this.on = e ? { e, start: now } : null;
    return true;
  }

  /** The expressions to apply at `now` with their weights, the ones fading out first. */
  step(now: number): { e: Expression; weight: number }[] {
    const left = (x: { e: Expression; start: number; from: number }) => x.from * (1 - ease(x.e.fadeOut > 0 ? (now - x.start) / x.e.fadeOut : 1));
    this.off = this.off.filter((x) => left(x) > 0);
    const out = this.off.map((x) => ({ e: x.e, weight: left(x) }));
    if (this.on) out.push({ e: this.on.e, weight: this.weightOn(now) });
    return out;
  }

  private weightOn(now: number): number {
    const on = this.on;
    return on ? ease(on.e.fadeIn > 0 ? (now - on.start) / on.e.fadeIn : 1) : 0;
  }
}

/**
 * Applies motion frames, oldest first: parameter curves at their weights;
 * part opacities and the EyeBlink and LipSync factors blended by each
 * frame's fade, so an idle starting under a motion takes over as it fades
 * in; a part raised in a pose group switches it only while its motion is
 * more than half in. Returns the blink and lip factors, 1 when no motion
 * sets them.
 */
export function applyMotions(
  frames: MotionFrame[],
  t: { params: { mix(id: string, v: number, w: number): void }; opacities: Float32Array; parts: Map<string, number>; pose: Pick<PoseGroups, "raise"> },
): { eye: number; lip: number } {
  let eye = 1;
  let lip = 1;
  for (const f of frames) {
    for (const [id, { value, weight }] of f.params) t.params.mix(id, value, weight);
    for (const [id, v] of f.parts) {
      const k = t.parts.get(id);
      if (k === undefined) continue;
      t.opacities[k] = t.opacities[k]! * (1 - f.fade) + v * f.fade;
      if (f.fade >= 0.5) t.pose.raise(k, v);
    }
    const eb = f.groups.get("EyeBlink");
    if (eb !== undefined) eye = eye * (1 - f.fade) + eb * f.fade;
    const ls = f.groups.get("LipSync");
    if (ls !== undefined) lip = lip * (1 - f.fade) + ls * f.fade;
  }
  return { eye, lip };
}
