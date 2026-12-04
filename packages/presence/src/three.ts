// three.js adapter: clips from AnimationClip tracks, poses onto bones, gaze
// onto neck, head and eyes, and world space aiming for point and reach.
// Bones are expected in the normalized humanoid space (rest rotations that
// keep +Y up and +Z forward), the space @hackbuild/avatar loads into.
import { type AnimationClip, type KeyframeTrack, type Object3D, Quaternion, Vector3 } from "three";
import { type Clip, type Pose } from "./clip.js";
import { RELAXED } from "./stance.js";
import { type GazeOutput } from "./gaze.js";

/** Frame rate, loop flag, root bone and rest rotations for `clipFromThree`. */
export interface ClipFromThreeOptions {
  fps?: number;
  loop?: boolean;
  /** Bone whose position track becomes the clip root. */
  rootBone?: string;
  /** Rest rotations for bones the clip has no track for. */
  rest?: readonly (Object3D | null)[];
}

interface Sampler {
  evaluate(t: number): ArrayLike<number>;
}
// createInterpolant is set on every track at runtime (slerp for quaternion
// tracks) but is missing from the type declarations
const interpolant = (track: KeyframeTrack): Sampler => (track as unknown as { createInterpolant(): Sampler }).createInterpolant();

/** Samples a three.js AnimationClip into a flat Clip over the given bone names. */
export function clipFromThree(clip: AnimationClip, bones: readonly string[], opts: ClipFromThreeOptions = {}): Clip {
  const fps = opts.fps ?? 30;
  const frames = Math.max(2, Math.round(clip.duration * fps) + 1);
  const rotations = new Float32Array(frames * bones.length * 4);
  const tracks = new Map(clip.tracks.map((t) => [t.name, t]));
  const value = new Float32Array(4);
  bones.forEach((name, b) => {
    const track = tracks.get(`${name}.quaternion`);
    const rest = opts.rest?.[b]?.quaternion;
    const interp = track ? interpolant(track) : undefined;
    for (let f = 0; f < frames; f++) {
      const o = (f * bones.length + b) * 4;
      if (interp) value.set(interp.evaluate(Math.min(f / fps, clip.duration)));
      else if (rest) value.set([rest.x, rest.y, rest.z, rest.w]);
      else value.set([0, 0, 0, 1]);
      rotations.set(value, o);
    }
  });
  const out: Clip = { name: clip.name, fps, frames, bones: bones.length, loop: opts.loop ?? true, rotations };
  const rootTrack = opts.rootBone ? tracks.get(`${opts.rootBone}.position`) : undefined;
  if (rootTrack) {
    const interp = interpolant(rootTrack);
    const root = new Float32Array(frames * 3);
    for (let f = 0; f < frames; f++) root.set(interp.evaluate(Math.min(f / fps, clip.duration)), f * 3);
    out.root = root;
  }
  return out;
}

/** Writes a pose onto bones (same order as the clip). `root` gets the root position when given. */
export function applyPose(pose: Pose, bones: readonly (Object3D | null)[], root?: Object3D | null): void {
  bones.forEach((b, i) => {
    if (b) b.quaternion.fromArray(pose.rotations, i * 4);
  });
  if (root) root.position.fromArray(pose.root);
}

// scratch objects are made per call: module scope ones are shared by every
// caller of the module and get overwritten across systems
function yawPitchQuat(yaw: number, pitch: number, out: Quaternion): Quaternion {
  // pitch up is a turn about -X when +Z is forward
  return out.setFromAxisAngle(new Vector3(0, 1, 0), yaw).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -pitch));
}

/**
 * Rest frames for gaze on a rig whose bones do not rest in the normalized
 * space: for the neck, the head and the eyes, the rest world rotation of
 * the bone's parent relative to the character root, and each eye's rest
 * local rotation. Take it with `captureGazeRest` while the rig is in its
 * bind pose. Without it, `applyGaze` assumes identity rest frames.
 */
export interface GazeRest {
  neckParent?: Quaternion;
  headParent: Quaternion;
  leftEyeParent?: Quaternion;
  rightEyeParent?: Quaternion;
  leftEye?: Quaternion;
  rightEye?: Quaternion;
}

/** The neck, head and eye bones that `applyGaze` writes to, and the eye bone limits. */
export interface GazeRig {
  neck?: Object3D | null;
  head: Object3D;
  leftEye?: Object3D | null;
  rightEye?: Object3D | null;
  /**
   * Eye bone limits, degrees: sideways, then up and down. Default 12 and 8
   * (vendor): eye bones of non VRM rigs are not authored for wider turns,
   * which show the socket.
   */
  eyeLimitDeg?: readonly [number, number];
  /** Rest frames from `captureGazeRest`, for rigs that do not rest upright and facing +Z. */
  rest?: GazeRest;
}

// a bone's parent's world rotation relative to the character root
const parentInRoot = (bone: Object3D, rootInv: Quaternion): Quaternion =>
  bone.parent ? rootInv.clone().multiply(bone.parent.getWorldQuaternion(new Quaternion())) : rootInv.clone();

/**
 * Reads the rest frames `applyGaze` needs from a rig in its bind pose:
 * call it once, before any pose is written. `root` is the character root
 * (its +Y up and +Z forward are the gaze's), the head's topmost ancestor
 * when omitted.
 */
export function captureGazeRest(rig: GazeRig, root?: Object3D): GazeRest {
  let top: Object3D = rig.head;
  while (top.parent) top = top.parent;
  const r = root ?? top;
  r.updateWorldMatrix(true, true);
  const rootInv = r.getWorldQuaternion(new Quaternion()).invert();
  const rest: GazeRest = { headParent: parentInRoot(rig.head, rootInv) };
  if (rig.neck) rest.neckParent = parentInRoot(rig.neck, rootInv);
  if (rig.leftEye) {
    rest.leftEyeParent = parentInRoot(rig.leftEye, rootInv);
    rest.leftEye = rig.leftEye.quaternion.clone();
  }
  if (rig.rightEye) {
    rest.rightEyeParent = parentInRoot(rig.rightEye, rootInv);
    rest.rightEye = rig.rightEye.quaternion.clone();
  }
  return rest;
}

// a turn given in the character's frame, expressed in a parent whose rest frame is c: c^-1 r c
const inParent = (r: Quaternion, c: Quaternion | undefined): Quaternion => (c ? c.clone().invert().multiply(r).multiply(c) : r);

/** Default eye bone limits of `applyGaze`, degrees (vendor). */
export const EYE_BONE_LIMIT_DEG = [12, 8] as const;

/**
 * Adds a gaze frame onto the rig after the pose is written: head angles are
 * split between neck and head (`neckShare` to the neck), eye angles set the
 * eye bones inside `rig.eyeLimitDeg`. Call after `applyPose` each frame.
 */
export function applyGaze(g: GazeOutput, rig: GazeRig, neckShare = 0.35): void {
  const share = rig.neck ? neckShare : 0;
  const qa = new Quaternion();
  const rest = rig.rest;
  if (rig.neck) rig.neck.quaternion.premultiply(inParent(yawPitchQuat(g.headYaw * share, g.headPitch * share, qa), rest?.neckParent));
  rig.head.quaternion.premultiply(inParent(yawPitchQuat(g.headYaw * (1 - share), g.headPitch * (1 - share), qa), rest?.headParent));
  const [ly, lp] = (rig.eyeLimitDeg ?? EYE_BONE_LIMIT_DEG).map((d) => (d * Math.PI) / 180) as [number, number];
  const ey = Math.max(-ly, Math.min(ly, g.eyeYaw));
  const ep = Math.max(-lp, Math.min(lp, g.eyePitch));
  // an eye turns from its own rest; with no rest given it rests at identity
  const eyes: [Object3D | null | undefined, Quaternion | undefined, Quaternion | undefined][] = [
    [rig.leftEye, rest?.leftEyeParent, rest?.leftEye],
    [rig.rightEye, rest?.rightEyeParent, rest?.rightEye],
  ];
  for (const [eye, parent, still] of eyes) {
    if (!eye) continue;
    const turn = inParent(yawPitchQuat(ey, ep, new Quaternion()), parent);
    eye.quaternion.copy(still ? turn.multiply(still) : turn);
  }
}

/**
 * Turns `bone` in world space so the direction to `child` swings toward
 * `target` by `weight` (0 to 1). The bone keeps its twist.
 */
export function aimBone(bone: Object3D, child: Object3D, target: Vector3, weight: number): void {
  if (weight <= 0) return;
  const [va, vb, vc] = [new Vector3(), new Vector3(), new Vector3()];
  const [qa, qw, qp] = [new Quaternion(), new Quaternion(), new Quaternion()];
  bone.updateWorldMatrix(true, false);
  child.updateWorldMatrix(false, false);
  const p = bone.getWorldPosition(va);
  const from = child.getWorldPosition(vb).sub(p).normalize();
  const to = vc.copy(target).sub(p).normalize();
  if (from.lengthSq() < 1e-12 || to.lengthSq() < 1e-12) return;
  const delta = qa.setFromUnitVectors(from, to);
  qa.slerp(qw.identity(), 1 - Math.min(1, weight));
  bone.getWorldQuaternion(qw);
  const parent = bone.parent;
  const parentWorld = parent ? parent.getWorldQuaternion(qp) : qp.identity();
  // new world = delta * world; local = parent^-1 * new world
  bone.quaternion.copy(parentWorld.invert().multiply(delta.multiply(qw)));
  bone.updateWorldMatrix(false, true);
}

/** The upper arm, forearm and hand bones that `reachArm` swings toward a target. */
export interface ArmChain {
  upper: Object3D;
  lower: Object3D;
  hand: Object3D;
}

/** Point or reach: the upper arm, then the forearm, swing toward the target. */
export function reachArm(arm: ArmChain, target: Vector3, weight: number): void {
  aimBone(arm.upper, arm.lower, target, 0.85 * weight);
  aimBone(arm.lower, arm.hand, target, 0.8 * weight);
}

/**
 * The rest stance over posed bones (same order as `names`) from their
 * current rotations: each arm turn is applied about the body's forward
 * axis in world space, then expressed in the bone's local frame, so rigs
 * whose bones rest in other frames still lower their arms. `root` is the
 * body's root; its world rotation sets the forward axis.
 */
export function restStanceFromThree(bones: readonly Object3D[], names: readonly string[], root?: Object3D | null): Clip {
  const n = bones.length;
  const rotations = new Float32Array(n * 8);
  const frame = root ? root.getWorldQuaternion(new Quaternion()) : new Quaternion();
  const fwd = new Vector3(0, 0, 1).applyQuaternion(frame);
  const parentQ = new Quaternion();
  const d = new Quaternion();
  bones.forEach((b, i) => {
    const q = b.quaternion.clone();
    const a = RELAXED[names[i] ?? ""];
    if (a !== undefined) {
      if (b.parent) b.parent.getWorldQuaternion(parentQ);
      else parentQ.identity();
      // local = parent^-1 * D * parent * rest
      d.setFromAxisAngle(fwd, a);
      q.premultiply(parentQ.clone().invert().multiply(d).multiply(parentQ));
    }
    q.toArray(rotations, i * 4);
    q.toArray(rotations, (n + i) * 4);
  });
  return { name: "rest stance", fps: 30, frames: 2, bones: n, loop: true, rotations };
}
