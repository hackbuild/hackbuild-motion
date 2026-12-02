/**
 * A loaded model placed in the normalized humanoid space: VRM bone names,
 * T pose, +Z forward, meters, feet at y = 0.
 */

import { type Group, type Object3D, Vector3 } from "three";
import type { HumanBone } from "@hackbuild/rig/bones";
import type { RestReport, RigMapReport } from "@hackbuild/rig";
import { applyRestFix, mapObject3D, restOf } from "@hackbuild/rig/three";
import { bakeScale } from "../bake.js";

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
  // measured where the wrapper will sit: the model's parent's space
  const rest = restOf(mapped.bones, model.parent);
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
  if (root.parent) root.parent.worldToLocal(head);
  return { root, model, bones: mapped.bones, report: mapped.report, rest, headHeight: head.y };
}
