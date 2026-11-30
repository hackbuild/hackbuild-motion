/**
 * First person renders: the head hidden from one camera, and the bounds of
 * a posed skeleton.
 */

import { Box3, type Camera, type Object3D, type Scene, Vector3 } from "three";
import type { HumanBone } from "@hackbuild/rig/bones";

/**
 * Hides the head for a first person render by scaling the head bone to
 * 0.001 for that render only, then restores it. Hair, hats and glasses
 * parented or skinned to the head go with it; the body still casts its
 * shadow in the other renders.
 */
export class HeadHider {
  private saved = new Vector3(1, 1, 1);
  private hidden = false;

  constructor(
    readonly head: Object3D,
    readonly scale = 0.001,
  ) {}

  hide(): void {
    if (this.hidden) return;
    this.saved.copy(this.head.scale);
    this.head.scale.setScalar(this.scale);
    this.head.updateMatrixWorld(true);
    this.hidden = true;
  }

  restore(): void {
    if (!this.hidden) return;
    this.head.scale.copy(this.saved);
    this.head.updateMatrixWorld(true);
    this.hidden = false;
  }

  /** Runs `draw` with the head hidden and restores it even when `draw` throws. */
  during<T>(draw: () => T): T {
    this.hide();
    try {
      return draw();
    } finally {
      this.restore();
    }
  }

  /** One render of `scene` from `camera` without the head. */
  render(renderer: { render(scene: Scene, camera: Camera): void }, scene: Scene, camera: Camera): void {
    this.during(() => renderer.render(scene, camera));
  }
}

/** World bounds of the posed skeleton plus a margin, for camera framing; skinned bounds stay at rest size. */
export function posedBounds(bones: Partial<Record<HumanBone, Object3D>>, margin = 0.12): Box3 {
  const box = new Box3();
  const v = new Vector3();
  for (const o of Object.values(bones)) if (o) box.expandByPoint(o.getWorldPosition(v));
  return box.expandByScalar(margin);
}
