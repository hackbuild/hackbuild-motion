/**
 * The inverse of BodyFollow: reads a humanoid body's pose (a VRM or GLB
 * person, as a clip or a pose tool leaves it) as the robot's joint angles.
 * Each mapped bone's turn since the robot's zero pose gives the rotation its
 * robot body should have; then, from the pelvis outward, each chain's hinges
 * are solved to reach it inside their ranges, starting from the last read.
 * The robot is never stepped or moved: only its model is read.
 */

import { BodyLink, type FollowBody } from "./body-link.js";
import { G1_FOLLOW, type FollowMap } from "./follow.js";
import type { Forward } from "./frame.js";
import { G1 } from "./g1.js";
import { Kinematics } from "./kinematics.js";
import { qmul, type Q } from "./quat.js";
import type { Humanoid } from "./sim.js";

/** Options for {@link PoseToRobot}. */
export interface PoseToRobotOptions {
  /** Robot bodies to humanoid bones. Default {@link G1_FOLLOW}. */
  map?: FollowMap;
  /** The axis the robot faces in its model, as {@link HumanoidView} takes it. Default "x". */
  forward?: Forward;
  /** The joints `read` returns, in this order. Default `G1.joints`. */
  joints?: readonly string[];
}

/** The map with each `read` substitute in its bone's place, keeping the order. */
function readMap(map: FollowMap, body: FollowBody): FollowMap {
  if (!map.read) return map;
  const bones: Record<string, string> = {};
  let root = map.root;
  for (const [bone, link] of Object.entries(map.bones)) {
    const use = map.read[bone]?.find((b) => body.bones[b]) ?? bone;
    bones[use] = link;
    if (bone === map.root) root = use;
  }
  return { ...map, bones, root };
}

/** Reads a humanoid body's pose as robot joint angles. */
export class PoseToRobot extends BodyLink {
  private kin: Kinematics;
  private angles: Float64Array;
  private out: number[];
  /** Each entry's nearest mapped robot body above it, or the robot's root body. */
  private above: number[];
  /** The angle left between each mapped robot body and its bone after the last read, radians. */
  readonly residual: Record<string, number> = {};

  constructor(sim: Humanoid, body: FollowBody, o: PoseToRobotOptions = {}) {
    super(sim, body, readMap(o.map ?? G1_FOLLOW, body), o.forward);
    this.restore(); // read the body as it is; the calibration only measured the zero pose
    this.kin = new Kinematics(sim.model);
    this.angles = new Float64Array(sim.model.njnt);
    for (let j = 0; j < sim.model.njnt; j++) this.angles[j] = sim.model.qpos0[sim.model.jnt_qposadr[j]!]!;
    this.out = (o.joints ?? G1.joints).map((name) => {
      const j = sim.joints.indexOf(name);
      if (j < 0) this.missing.push(name);
      return j;
    });
    const mapped = new Set(this.entries.map((e) => e.body));
    const root = sim.rootBody ? sim.bodies.indexOf(sim.rootBody) : 0;
    this.above = this.entries.map((e) => {
      for (let b = sim.model.body_parentid[e.body]!; b > 0; b = sim.model.body_parentid[b]!) if (mapped.has(b)) return b;
      return root;
    });
  }

  /**
   * The joint angles, in the order of `joints`, that turn each mapped robot body as its bone is
   * turned now (radians, absolute, inside each joint's range). A joint no mapped body moves keeps
   * its last value; a joint the robot lacks reads 0.
   */
  read(): number[] {
    this.body.root.updateMatrixWorld(true);
    const want = new Map<number, Q>();
    for (const e of this.entries) {
      // the bone's turn since the zero pose, carried into MuJoCo's frame, onto the body's qpos0 rotation
      const d = this.rootQuat(e.node, this._q).multiply(this._r.copy(e.posed).invert());
      const m = this._p.copy(this.turnInv).multiply(d).multiply(this.turn).multiply(this._r.copy(e.restInv).invert());
      want.set(e.body, [m.w, m.x, m.y, m.z]);
    }
    const world = new Map<number, Q>();
    const rootBody = this.rootEntry?.body ?? -1;
    if (this.rootEntry) world.set(rootBody, want.get(rootBody)!);
    this.entries.forEach((e, i) => {
      if (e.body === rootBody) return;
      const from = this.above[i]!;
      const fromWorld = world.get(from) ?? this.restWorld(from);
      this.residual[e.bone] = this.kin.solve(from, e.body, fromWorld, want.get(e.body)!, this.angles);
      world.set(e.body, qmul(fromWorld, this.kin.turn(from, e.body, this.angles)));
    });
    return this.out.map((j) => (j < 0 ? 0 : this.angles[j]!));
  }

  private restWorld(body: number): Q {
    const q = this.rest[body]?.quat ?? [1, 0, 0, 0];
    return [q[0], q[1], q[2], q[3]];
  }
}
