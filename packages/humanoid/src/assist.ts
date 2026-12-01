// A helping hand for a fallen robot: a spring and damper on its root body
// toward a standing height, and a torque toward upright with its heading
// kept, its weight held while it lifts. Plain math on arrays; Humanoid
// applies the result through MuJoCo's xfrc_applied every timestep.
import { qrotate, type Q, type V } from "./quat.js";

/** The root body's state, MuJoCo's world frame (z up), velocities in the world. */
export interface RootState {
  pos: V;
  quat: Q;
  vel: V;
  angVel: V;
}

/** What the hand pulls toward and how hard. */
export interface AssistTarget {
  /** Root height to lift to, meters. */
  height: number;
  /** The robot's mass, kilograms. */
  mass: number;
  /** About how hard it is to turn, kg m2. */
  inertia: number;
  /** 0 to 1: how much of the hand applies now (it fades out as the robot takes its own weight). */
  strength: number;
  /** Natural frequency of the springs, rad/s. Default 5. */
  omega?: number;
}

const G = 9.81;

/**
 * The smallest turn, as a world rotation vector, that brings the body's up axis to the world's: no
 * turn about the vertical, so the heading stays whichever way the robot fell, face down included.
 * Upside down, it turns about the body's own x axis.
 */
export function tiltError(q: Readonly<Q>): V {
  const z = qrotate(q, [0, 0, 1]);
  const axis: V = [z[1], -z[0], 0]; // z cross world up
  const n = Math.hypot(axis[0], axis[1]);
  const angle = Math.acos(Math.max(-1, Math.min(1, z[2])));
  if (n < 1e-9) {
    if (z[2] > 0) return [0, 0, 0];
    const x = qrotate(q, [1, 0, 0]);
    const m = Math.hypot(x[0], x[1]) || 1;
    return [(x[0] / m) * angle, (x[1] / m) * angle, 0];
  }
  return [(axis[0] / n) * angle, (axis[1] / n) * angle, 0];
}

/**
 * The force and torque (world frame, at the root's centre of mass) that lift the root toward
 * `height` and turn it upright: critically damped springs at `omega`, gravity held, sideways
 * sliding damped, all scaled by `strength`.
 */
export function assistWrench(s: RootState, t: AssistTarget): { force: V; torque: V } {
  const w = t.omega ?? 5, k = Math.min(1, Math.max(0, t.strength));
  const kp = t.mass * w * w, kd = 2 * t.mass * w;
  const force: V = [-kd * s.vel[0] * k, -kd * s.vel[1] * k, (t.mass * G + kp * (t.height - s.pos[2]) - kd * s.vel[2]) * k];
  const e = tiltError(s.quat); // the turn from now to upright, world frame
  const kr = t.inertia * w * w, kdr = 2 * t.inertia * w;
  const torque: V = [(kr * e[0] - kdr * s.angVel[0]) * k, (kr * e[1] - kdr * s.angVel[1]) * k, (kr * e[2] - kdr * s.angVel[2]) * k];
  return { force, torque };
}
