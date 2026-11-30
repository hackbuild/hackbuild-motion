/**
 * Expressions bound to a model's morph targets by VRM expression name,
 * set by weight each frame.
 */

import { Mesh, type Object3D } from "three";
import { type ResolvedExpression, resolveExpressions, type VrmExpression } from "@hackbuild/rig/expressions";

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
