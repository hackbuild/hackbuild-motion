// Moving references for the GEAR-SONIC driver: a motion is absolute joint
// angles over time in the G1's joint order, and the encoder reads its next
// second as ten frames 0.1 s apart with their velocities. Plain functions,
// no runtime; SonicDriver.play feeds them.
import { G1 } from "./g1.js";
import { HumanoidError } from "./runtime.js";
import { SONIC_JOINTS, toPolicyOrder } from "./sonic-tables.js";

/** Absolute joint angles in the model's joint order (`G1.joints`) at `t` seconds since the motion started. */
export type Motion = (t: number) => number[];

/** Frames the encoder reads, policy order: angles and velocities. */
export interface ReferenceFrame {
  q: number[];
  dq: number[];
}

const positive = (name: string, v: number) => {
  if (!(Number.isFinite(v) && v > 0)) throw new HumanoidError(`${name} must be a positive number; it was ${v}.`);
  return v;
};
const at = (name: string) => (G1.joints as readonly string[]).indexOf(name);
/** Smoothstep from 0 to 1 over `seconds`, so a motion starts from the standing angles without a jump. */
const ease = (t: number, seconds: number) => {
  const x = Math.min(1, Math.max(0, t / seconds));
  return x * x * (3 - 2 * x);
};

/**
 * The encoder's ten reference frames for a motion at time `t`: angles at t, t + step, and so on,
 * with velocities by central difference (one sided at 0), both in policy order.
 */
export function referenceFrames(motion: Motion, t: number, step = 0.1, count = 10): ReferenceFrame[] {
  const h = 0.01;
  return Array.from({ length: count }, (_, f) => {
    const tf = t + step * f;
    const lo = Math.max(0, tf - h), hi = tf + h;
    const a = motion(hi), b = motion(lo);
    return { q: toPolicyOrder(motion(tf)), dq: toPolicyOrder(a.map((v, k) => (v - b[k]!) / (hi - lo))) };
  });
}

/** Options for {@link squat}. */
export interface SquatOptions {
  /** Seconds for one squat, down and up. Default 3. */
  period?: number;
  /** How far down, 0 to 1 of the crouch the policy holds (hips -0.7, knees 1.3, ankles -0.6 rad). Default 1. */
  depth?: number;
}

/** Squats from the standing angles to the crouch and back, again and again. */
export function squat(o: SquatOptions = {}): Motion {
  const period = positive("period", o.period ?? 3), depth = Math.min(1, Math.max(0, o.depth ?? 1));
  const low: [string, number][] = [["hip_pitch", -0.7], ["knee", 1.3], ["ankle_pitch", -0.6]];
  return (t) => {
    const s = depth * (1 - Math.cos((2 * Math.PI * t) / period)) / 2;
    const q = SONIC_JOINTS.defaults.slice();
    for (const side of ["left", "right"]) for (const [joint, v] of low) {
      const j = at(`${side}_${joint}_joint`);
      q[j] = q[j]! + s * (v - q[j]!);
    }
    return q;
  };
}

/** Options for {@link wave}. */
export interface WaveOptions {
  /** Which arm. Default "right". */
  side?: "left" | "right";
  /** Waves a second. Default 1. */
  hz?: number;
  /** Elbow swing either way, radians, at most 1 (inside the elbow's range). Default 0.6; the G1 under the policy swings about 70 percent of it (measured). */
  swing?: number;
}

/**
 * Raises one arm out to the side with the forearm up over 0.8 s, then waves it by the elbow.
 * On the G1 a negative shoulder roll takes the right arm out, a negative shoulder yaw then turns
 * its forearm up, and the elbow tips the forearm out and in; the left arm mirrors roll and yaw.
 */
export function wave(o: WaveOptions = {}): Motion {
  const s = o.side ?? "right", sign = s === "right" ? -1 : 1;
  // the deploy model's elbow stops at -1.0472 rad
  const hz = positive("hz", o.hz ?? 1), swing = Math.min(1, Math.max(0, o.swing ?? 0.6));
  const roll = at(`${s}_shoulder_roll_joint`), yaw = at(`${s}_shoulder_yaw_joint`), elbow = at(`${s}_elbow_joint`);
  return (t) => {
    const e = ease(t, 0.8), q = SONIC_JOINTS.defaults.slice();
    q[roll] = q[roll]! + e * (sign * 1.3 - q[roll]!);
    q[yaw] = q[yaw]! + e * (sign * 1.5 - q[yaw]!);
    q[elbow] = q[elbow]! + e * (swing * Math.sin(2 * Math.PI * hz * Math.max(0, t - 0.8)) - q[elbow]!);
    return q;
  };
}

/** Options for {@link motionFromFrames}. */
export interface FramesOptions {
  /** Start again after the last frame. Default true; false holds the last frame. */
  loop?: boolean;
  /** Seconds to ease in from the standing angles, so the reference does not jump. Default 0.6. */
  ease?: number;
}

/**
 * A motion from frames of absolute joint angles (the model's joint order) sampled `fps` times a
 * second, such as a clip read through PoseToRobot: linear between frames, looping or holding
 * the last, and eased in from the standing angles over its first `ease` seconds. A looping clip
 * sampled at both ends repeats its first frame at the end; that closing frame is dropped, so a loop
 * lasts the clip's own length.
 */
export function motionFromFrames(frames: readonly (readonly number[])[], fps: number, o: FramesOptions = {}): Motion {
  if (frames.length === 0) throw new HumanoidError("a motion needs at least one frame.");
  positive("fps", fps);
  const loop = o.loop ?? true, easeFor = Math.max(0, o.ease ?? 0.6);
  const closed = loop && frames.length > 1 && frames[0]!.every((v, k) => Math.abs(v - frames[frames.length - 1]![k]!) < 1e-6);
  const n = closed ? frames.length - 1 : frames.length;
  return (t) => {
    let x = Math.max(0, t) * fps;
    if (loop) x %= n;
    else x = Math.min(x, n - 1);
    const i = Math.floor(x), u = x - i;
    const a = frames[i]!, b = frames[loop ? (i + 1) % n : Math.min(i + 1, n - 1)]!;
    const e = easeFor > 0 ? ease(t, easeFor) : 1;
    return SONIC_JOINTS.defaults.map((d, k) => d + e * (a[k]! + u * (b[k]! - a[k]!) - d));
  };
}
