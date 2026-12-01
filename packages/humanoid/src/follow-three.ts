/**
 * A humanoid body (a VRM, a GLB person, any rig with VRM 1.0 bone names)
 * that follows a robot in MuJoCo. Once, it turns the body's limbs to the
 * robot's zero pose (a T pose's arms come down to the sides, the forearms
 * forward); then each frame it gives every mapped bone the rotation its
 * robot body has made since that pose, and moves the hips with the pelvis,
 * scaled to the body's height. Rotations are worked in the body's root
 * space, so the body may stand anywhere, turned any way.
 */

import { BodyLink, type FollowBody } from "./body-link.js";
import { G1_FOLLOW, type FollowMap } from "./follow.js";
import type { Forward } from "./frame.js";
import type { Humanoid } from "./sim.js";

export type { FollowBody };

/** Options for {@link BodyFollow}. */
export interface BodyFollowOptions {
  /** Robot bodies to humanoid bones. Default {@link G1_FOLLOW}. */
  map?: FollowMap;
  /** The axis the robot faces in its model, as {@link HumanoidView} takes it. Default "x". */
  forward?: Forward;
  /** Move the hips with the robot's root body, scaled to the body's hip height. Default true; false turns the body in place. */
  travel?: boolean;
}

/** Drives a humanoid body from a {@link Humanoid}: call `update` after each step. */
export class BodyFollow extends BodyLink {
  private travel: boolean;

  constructor(sim: Humanoid, body: FollowBody, o: BodyFollowOptions = {}) {
    super(sim, body, o.map ?? G1_FOLLOW, o.forward);
    this.travel = o.travel ?? true;
  }

  /** Poses the body from the robot's last step; does nothing once the robot is disposed. */
  update(): void {
    if (this.sim.disposed) return;
    this.body.root.updateMatrixWorld(true);
    const q = this.sim.data.xquat;
    for (const e of this.entries) {
      const k = e.body * 4;
      // the robot body's turn since qpos0, carried into root space: T q q0^-1 T^-1
      this._q.set(q[k + 1]!, q[k + 2]!, q[k + 3]!, q[k]!);
      this._q.premultiply(this.turn).multiply(e.restInv).multiply(this.turnInv);
      this.setRootQuat(e.node, this._q.multiply(e.posed));
      if (e === this.rootEntry && this.travel) {
        const x = this.sim.data.xpos, b = e.body * 3;
        this._v.set(x[b]!, x[b + 1]!, x[b + 2]!).applyQuaternion(this.turn).sub(this.bodyRest).multiplyScalar(this.scale).add(this.hipsRest);
        this.setRootPos(e.node, this._v);
      }
    }
  }

  /** Puts every bone this follower touched back as it found it. */
  reset(): void {
    this.restore();
  }
}
