/**
 * A lip sync frame written to a face: Oculus visemes, VRM vowels or ARKit
 * blendshapes, through the one table in @hackbuild/rig.
 */

import { ARKIT_COMPOSITES, OCULUS_VISEMES, oculusMorph, type OculusViseme, VISEME_ARKIT, VRM_VOWELS } from "@hackbuild/rig/expressions";
import type { LipFrame } from "./driver.js";

/** Anything with `setValue(name, weight)`: an avatar ExpressionRig or a three-vrm expression manager. */
export interface ExpressionSink {
  setValue(name: string, weight: number): void;
}

/** The expression set `drive` writes to: VRM vowels, Oculus visemes or ARKit blendshapes. */
export type MouthTarget = "vrm" | "oculus" | "arkit";

/**
 * Writes a frame to a face: VRM vowel presets, `viseme_*` morphs (Ready
 * Player Me style), or ARKit blendshapes built from the vowel composites
 * plus `mouthClose` for lip closures.
 */
export function drive(sink: ExpressionSink, frame: LipFrame, target: MouthTarget = "vrm"): void {
  if (target === "vrm") {
    for (const k of VRM_VOWELS) sink.setValue(k, frame.vowels[k]);
  } else if (target === "oculus") {
    OCULUS_VISEMES.forEach((v, i) => sink.setValue(oculusMorph(v), frame.visemes[i]!));
  } else {
    const sum = new Map<string, number>();
    for (const k of VRM_VOWELS) for (const b of ARKIT_COMPOSITES[k]) sum.set(b.morph, (sum.get(b.morph) ?? 0) + b.weight * frame.vowels[k]);
    for (const [v, shapes] of Object.entries(VISEME_ARKIT) as [OculusViseme, readonly { shape: string; weight: number }[]][]) {
      const x = frame.visemes[OCULUS_VISEMES.indexOf(v)]!;
      for (const s of shapes) sum.set(s.shape, Math.max(sum.get(s.shape) ?? 0, x * s.weight));
    }
    for (const [m, w] of sum) sink.setValue(m, Math.min(1, w));
  }
}
