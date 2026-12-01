// Each body's world pose with every joint at qpos0, read from the model's
// body offsets alone: the robot running in MjData is never touched.
import { qmul, qrotate, type Q } from "./quat.js";
import type { MjModel } from "./runtime.js";
import type { Pose } from "./sim.js";

export { qmul, qrotate };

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
