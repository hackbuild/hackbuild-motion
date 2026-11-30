/**
 * A model's parameter values for one frame, by id. Each frame starts from
 * the defaults, each layer mixes, adds, scales or blends onto them, then
 * values held by hand win and every value is clamped to its range. It works
 * on the core's arrays or on plain ones, so it tests without the core.
 */

import type { CoreParameters } from "./core.js";
import { blendExpression, type ExpressionBlend } from "./motion.js";

/** The parameter values of one model, addressed by id; unknown ids are ignored. */
export class Params {
  private index: Map<string, number>;
  private defaults: Float32Array;
  private holds = new Map<number, number>();

  constructor(private p: CoreParameters) {
    this.index = new Map(p.ids.map((id, i) => [id, i]));
    this.defaults = Float32Array.from(p.defaultValues);
  }

  /** Parameter ids, in the model's order. */
  get ids(): string[] {
    return [...this.p.ids];
  }

  has(id: string): boolean {
    return this.index.has(id);
  }

  /** The current value, or NaN for an id the model does not have. */
  get(id: string): number {
    const i = this.index.get(id);
    return i === undefined ? NaN : this.p.values[i]!;
  }

  /** A parameter's range and default, or null for an id the model lacks. */
  range(id: string): { min: number; max: number; def: number } | null {
    const i = this.index.get(id);
    return i === undefined ? null : { min: this.p.minimumValues[i]!, max: this.p.maximumValues[i]!, def: this.defaults[i]! };
  }

  /** Every value back to its default: the start of a frame. */
  reset(): void {
    this.p.values.set(this.defaults);
  }

  /** Moves a value toward v by w, 0 to 1: a motion curve at its fade weight. */
  mix(id: string, v: number, w: number): void {
    const i = this.index.get(id);
    if (i !== undefined) this.p.values[i] = this.p.values[i]! * (1 - w) + v * w;
  }

  add(id: string, v: number): void {
    const i = this.index.get(id);
    if (i !== undefined) this.p.values[i]! += v;
  }

  /** Scales a value: 1 keeps it, 0 zeroes it, as the blink closes an open eye. */
  scale(id: string, f: number): void {
    const i = this.index.get(id);
    if (i !== undefined) this.p.values[i]! *= f;
  }

  /** Applies one expression parameter at weight w. */
  blend(id: string, e: { value: number; blend: ExpressionBlend }, w: number): void {
    const i = this.index.get(id);
    if (i !== undefined) this.p.values[i] = blendExpression(this.p.values[i]!, e, w);
  }

  /** Holds a value until it is set to null; held values win over every layer. */
  hold(id: string, v: number | null): void {
    const i = this.index.get(id);
    if (i === undefined) return;
    if (v === null) this.holds.delete(i);
    else this.holds.set(i, v);
  }

  /** The end of a frame: held values, then each value clamped to its range. */
  finish(): void {
    const { values, minimumValues: lo, maximumValues: hi } = this.p;
    for (const [i, v] of this.holds) values[i] = v;
    for (let i = 0; i < this.p.count; i++) values[i] = Math.min(hi[i]!, Math.max(lo[i]!, values[i]!));
  }
}
