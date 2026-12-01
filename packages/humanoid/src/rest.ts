// Each body's world pose with every joint at qpos0, read from the model's
// body offsets alone: the robot running in MjData is never touched.
import type { MjModel } from "./runtime.js";
import type { Pose } from "./sim.js";

type Q = [number, number, number, number];
type V = [number, number, number];

/** Quaternion product a b, both [w, x, y, z]. */
export function qmul(a: Readonly<Q>, b: Readonly<Q>): Q {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}

/** v turned by the unit quaternion q ([w, x, y, z]). */
export function qrotate(q: Readonly<Q>, v: Readonly<V>): V {
  const [w, x, y, z] = q;
  // t = 2 (q.xyz cross v); v + w t + q.xyz cross t
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

/**
 * Every body's world pose at qpos0 (hinge and slide joints at their reference, a free root
 * where the model places it), from the chain of body offsets. Body 0 is the world.
 */
export function restPoses(model: Pick<MjModel, "nbody" | "body_parentid" | "body_pos" | "body_quat">): Pose[] {
  const out: Pose[] = [{ pos: [0, 0, 0], quat: [1, 0, 0, 0] }];
  for (let i = 1; i < model.nbody; i++) {
    const parent = out[model.body_parentid[i]!]!; // parents come before their children
    const p = model.body_pos, q = model.body_quat;
    const local: Q = [q[i * 4]!, q[i * 4 + 1]!, q[i * 4 + 2]!, q[i * 4 + 3]!];
    const off = qrotate(parent.quat, [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!]);
    out.push({ pos: [parent.pos[0] + off[0], parent.pos[1] + off[1], parent.pos[2] + off[2]], quat: qmul(parent.quat, local) });
  }
  return out;
}
