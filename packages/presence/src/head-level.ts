/**
 * Head level for mocap idles that hold the head low.
 */

import { spring, springState } from "@hackbuild/organic";
import { quatPitch } from "./quat.js";
import type { Pose } from "./clip.js";

/**
 * Head level: mocap idles hold the head 10 to 20 degrees down, which reads
 * as a glare once the eyes aim at a face. The clip's head pitch is low
 * passed (1.2 s halflife) and the head lifted by the slow part only, up to
 * `maxLift` (10 degrees), so nods still pass and a slump still reads.
 */
export class HeadLevel {
  private readonly avg = springState();
  private primed = false;
  constructor(
    public maxLift = (10 * Math.PI) / 180,
    public halflife = 1.2,
  ) {}
  /** Takes the head pitch the clip produced (radians, up positive) and returns the lift to add. */
  update(dt: number, clipPitch: number): number {
    if (!this.primed) {
      this.avg.x = clipPitch;
      this.primed = true;
    }
    spring(this.avg, clipPitch, this.halflife, dt);
    return Math.min(this.maxLift, Math.max(0, -this.avg.x));
  }
  /** Reads the head pitch from a pose and lifts it in place, about the parent X axis. */
  apply(dt: number, pose: Pose, head: number): number {
    const lift = this.update(dt, quatPitch(pose.rotations, head * 4));
    if (lift > 0) {
      const s = Math.sin(-lift / 2);
      const c = Math.cos(-lift / 2);
      const r = pose.rotations;
      const o = head * 4;
      const x = r[o]!, y = r[o + 1]!, z = r[o + 2]!, w = r[o + 3]!;
      // q' = qx(-lift) * q
      r[o] = c * x + s * w;
      r[o + 1] = c * y - s * z;
      r[o + 2] = c * z + s * y;
      r[o + 3] = c * w - s * x;
    }
    return lift;
  }
}
