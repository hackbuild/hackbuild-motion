/**
 * Clips on flat arrays: local bone rotations per frame (quaternions x y z w,
 * bones as indices into the caller's bone list), an optional root track and
 * face tracks; sampling, loop seams that blend a loop's last seconds into
 * its start, and pose blends with an optional bone mask.
 */

import { minimumJerk } from "@hackbuild/organic";
import { quatAngle, slerpInto } from "./quat.js";

/** A clip on flat arrays: local bone rotations per frame, an optional root track and optional face tracks. */
export interface Clip {
  name: string;
  fps: number;
  frames: number;
  bones: number;
  loop: boolean;
  /** frames * bones * 4 local rotations. */
  rotations: Float32Array;
  /** frames * 3 root (hips) positions, optional. */
  root?: Float32Array;
  /** Expression tracks, one weight per frame each, handed to the face rather than written to bones. */
  faces?: ClipFace[];
}

/** One expression track of a clip, a weight per frame. */
export interface ClipFace {
  /** Expression or morph name. */
  name: string;
  /** frames weights, 0 to 1. */
  weights: Float32Array;
}

/** A face track's weight at time `t` seconds, linear between frames, clamped to the ends. */
export function sampleFace(c: Clip, face: ClipFace, t: number): number {
  const n = Math.min(c.frames, face.weights.length);
  if (n === 0) return 0;
  const f = Math.max(0, Math.min(n - 1, t * c.fps));
  const i = Math.floor(f);
  const a = face.weights[i]!;
  const b = face.weights[Math.min(n - 1, i + 1)]!;
  return a + (b - a) * (f - i);
}

/** A pose on flat arrays: local rotations per bone, x y z w, and the root position. */
export interface Pose {
  rotations: Float32Array;
  root: Float32Array;
}

/** Length of a clip in seconds, from its frame count and rate. */
export const clipDuration = (c: Clip): number => Math.max(0, c.frames - 1) / c.fps;

/** A pose of the given bone count with every rotation at identity and the root at the origin. */
export function createPose(bones: number): Pose {
  const rotations = new Float32Array(bones * 4);
  for (let i = 0; i < bones; i++) rotations[i * 4 + 3] = 1;
  return { rotations, root: new Float32Array(3) };
}

/** Copies the rotations and root of one pose into another of the same size. */
export function copyPose(from: Pose, to: Pose): void {
  to.rotations.set(from.rotations);
  to.root.set(from.root);
}

/** Largest bone rotation difference between the first and last frame, degrees. */
export function seamDegrees(c: Clip): number {
  const last = (c.frames - 1) * c.bones * 4;
  let worst = 0;
  for (let b = 0; b < c.bones; b++) worst = Math.max(worst, quatAngle(c.rotations, b * 4, c.rotations, last + b * 4));
  return (worst * 180) / Math.PI;
}

/** Samples a clip at clip time `t` (clamped), slerping between frames. */
export function sampleClip(c: Clip, t: number, out: Pose, mask?: Uint8Array): void {
  const f = Math.min(Math.max(t * c.fps, 0), c.frames - 1);
  const i0 = Math.floor(f);
  const i1 = Math.min(i0 + 1, c.frames - 1);
  const u = f - i0;
  const n = c.bones * 4;
  for (let b = 0; b < c.bones; b++) {
    if (mask && !mask[b]) continue;
    slerpInto(c.rotations, i0 * n + b * 4, c.rotations, i1 * n + b * 4, u, out.rotations, b * 4);
  }
  if (c.root) for (let k = 0; k < 3; k++) out.root[k] = c.root[i0 * 3 + k]! * (1 - u) + c.root[i1 * 3 + k]! * u;
}

/** When a loop seam gets a blend, and how many seconds are blended. */
export interface SeamOptions {
  /** Seams wider than this (degrees) get the blend. Default 2. */
  thresholdDeg?: number;
  /** Seconds blended at the end. Default 0.4. */
  blend?: number;
}

/** How a loop wraps: the blend window and the time it restarts from. */
export interface LoopPlan {
  blend: number;
  restart: number;
  seamDeg: number;
}

/** How a loop wraps: the seam width in degrees, the blend window and the restart time. */
export function planLoop(c: Clip, opts: SeamOptions = {}): LoopPlan {
  const seamDeg = seamDegrees(c);
  const d = clipDuration(c);
  const w = Math.min(opts.blend ?? 0.4, d / 3);
  if (seamDeg <= (opts.thresholdDeg ?? 2) || w <= 0) return { blend: 0, restart: 0, seamDeg };
  return { blend: w, restart: w, seamDeg };
}

const scratch = new Map<number, Pose>();
function scratchPose(bones: number, slot: number): Pose {
  const key = bones * 8 + slot;
  let p = scratch.get(key);
  if (!p) {
    p = createPose(bones);
    scratch.set(key, p);
  }
  return p;
}

/**
 * Samples a loop at play time `t` (seconds since it started). With a seam
 * blend the last `blend` seconds slerp toward the frames at the start of
 * the clip, and every cycle after the first restarts at `blend`, where the
 * blended end lands, so the wrap has no jump.
 */
export function sampleLoop(c: Clip, plan: LoopPlan, t: number, out: Pose, mask?: Uint8Array): void {
  const d = clipDuration(c);
  if (d <= 0) return sampleClip(c, 0, out, mask);
  let ct: number;
  if (t < d) ct = t;
  else {
    const span = d - plan.restart;
    ct = plan.restart + ((((t - d) % span) + span) % span);
  }
  sampleClip(c, ct, out, mask);
  if (plan.blend > 0 && ct > d - plan.blend) {
    const u = (ct - (d - plan.blend)) / plan.blend;
    const head = scratchPose(c.bones, 0);
    // start from this frame's output, so a field the clip does not write
    // (a root on a clip with no root track) blends with itself, never with
    // what an earlier clip left in the shared scratch pose
    copyPose(out, head);
    sampleClip(c, ct - (d - plan.blend), head, mask);
    blendPose(out, head, minimumJerk(u), out, mask);
  }
}

/** out = slerp(a, b, w) per bone, root lerped. `out` may alias `a`. */
export function blendPose(a: Pose, b: Pose, w: number, out: Pose, mask?: Uint8Array): void {
  if (w <= 0) {
    if (out !== a) copyPose(a, out);
    return;
  }
  const n = a.rotations.length / 4;
  for (let i = 0; i < n; i++) {
    if (mask && !mask[i]) continue;
    slerpInto(a.rotations, i * 4, b.rotations, i * 4, Math.min(1, w), out.rotations, i * 4);
  }
  if (!mask) for (let k = 0; k < 3; k++) out.root[k] = a.root[k]! + (b.root[k]! - a.root[k]!) * Math.min(1, w);
}
