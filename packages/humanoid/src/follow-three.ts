/**
 * A humanoid body (a VRM, a GLB person, any rig with VRM 1.0 bone names)
 * that follows a robot in MuJoCo. Once, it turns the body's limbs to the
 * robot's zero pose (a T pose's arms come down to the sides, the forearms
 * forward); then each frame it gives every mapped bone the rotation its
 * robot body has made since that pose, and moves the hips with the pelvis,
 * scaled to the body's height. Rotations are worked in the body's root
 * space, so the body may stand anywhere, turned any way.
 */

import { Quaternion, Vector3, type Object3D } from "three";
import { G1_FOLLOW, type FollowMap } from "./follow.js";
import { frameTurn, type Forward } from "./frame.js";
import { restPoses } from "./rest.js";
import type { Humanoid } from "./sim.js";

/** A body to drive: its root and its bones by VRM 1.0 name, as `@hackbuild/avatar` loads one. */
export interface FollowBody {
  root: Object3D;
  bones: Partial<Record<string, Object3D>>;
}

/** Options for {@link BodyFollow}. */
export interface BodyFollowOptions {
  /** Robot bodies to humanoid bones. Default {@link G1_FOLLOW}. */
  map?: FollowMap;
  /** The axis the robot faces in its model, as {@link HumanoidView} takes it. Default "x". */
  forward?: Forward;
  /** Move the hips with the robot's root body, scaled to the body's hip height. Default true; false turns the body in place. */
  travel?: boolean;
}

interface Entry {
  bone: string;
  node: Object3D;
  body: number;
  /** The robot body's rotation at qpos0, inverted, in three's [x, y, z, w]. */
  restInv: Quaternion;
  /** The bone's rotation in root space once posed to the robot's zero pose. */
  posed: Quaternion;
}

/** Drives a humanoid body from a {@link Humanoid}: call `update` after each step. */
export class BodyFollow {
  /** Bones of the map the body lacks, robot bodies the robot lacks, and segments that could not be posed for want of either; those are left as they are. */
  readonly missing: string[] = [];
  private entries: Entry[] = [];
  private saved = new Map<Object3D, { q: Quaternion; p: Vector3 }>();
  private turn: Quaternion;
  private turnInv: Quaternion;
  private rootEntry: Entry | null = null;
  private hipsRest = new Vector3();
  private bodyRest = new Vector3();
  private scale = 1;
  private travel: boolean;
  // this follower's own scratch
  private _q = new Quaternion();
  private _r = new Quaternion();
  private _p = new Quaternion();
  private _root = new Quaternion();
  private _v = new Vector3();
  private _w = new Vector3();

  constructor(
    private sim: Humanoid,
    private body: FollowBody,
    o: BodyFollowOptions = {},
  ) {
    const map = o.map ?? G1_FOLLOW;
    this.travel = o.travel ?? true;
    this.turn = frameTurn(o.forward);
    this.turnInv = this.turn.clone().invert();
    const rest = restPoses(sim.model);
    const id = (name: string) => sim.bodies.indexOf(name);
    for (const [bone, link] of Object.entries(map.bones)) {
      const node = body.bones[bone], i = id(link);
      if (!node) this.missing.push(bone);
      if (i < 0) this.missing.push(link);
      if (!node || i < 0) continue;
      const [w, x, y, z] = rest[i]!.quat;
      this.entries.push({ bone, node, body: i, restInv: new Quaternion(x, y, z, w).invert(), posed: new Quaternion() });
    }
    for (const s of map.segments) for (const b of [s.bone, s.child]) if (body.bones[b]) this.keep(body.bones[b]!);
    for (const e of this.entries) this.keep(e.node);

    // pose the limbs to the robot's zero pose, parents first
    body.root.updateMatrixWorld(true);
    for (const s of map.segments) {
      const node = body.bones[s.bone], child = body.bones[s.child], a = id(s.from), b = id(s.to);
      if (!node || !child || a < 0 || b < 0) {
        if (node) this.missing.push(`${s.bone} to ${s.child} segment`); // the bone keeps its own rest pose
        continue;
      }
      const pa = rest[a]!.pos, pb = rest[b]!.pos;
      const want = this._w.set(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]).applyQuaternion(this.turn).normalize();
      const have = this.rootPos(child, this._v).sub(this.rootPos(node, new Vector3())).normalize();
      if (have.lengthSq() === 0 || want.lengthSq() === 0) continue;
      this.setRootQuat(node, this._q.setFromUnitVectors(have, want).multiply(this.rootQuat(node, this._r)));
    }
    for (const e of this.entries) this.rootQuat(e.node, e.posed);

    this.rootEntry = this.entries.find((e) => e.bone === map.root) ?? null;
    if (this.rootEntry) {
      this.rootPos(this.rootEntry.node, this.hipsRest);
      const p = rest[this.rootEntry.body]!.pos;
      this.bodyRest.set(p[0], p[1], p[2]).applyQuaternion(this.turn);
      this.scale = this.bodyRest.y > 0 ? this.hipsRest.y / this.bodyRest.y : 1;
    }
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
    for (const [node, s] of this.saved) node.quaternion.copy(s.q), node.position.copy(s.p);
    this.body.root.updateMatrixWorld(true);
  }

  private keep(node: Object3D): void {
    if (!this.saved.has(node)) this.saved.set(node, { q: node.quaternion.clone(), p: node.position.clone() });
  }

  /** A node's world rotation in the body's root space. */
  private rootQuat(node: Object3D, out: Quaternion): Quaternion {
    return node.getWorldQuaternion(out).premultiply(this.body.root.getWorldQuaternion(this._root).invert());
  }

  private rootPos(node: Object3D, out: Vector3): Vector3 {
    return this.body.root.worldToLocal(node.getWorldPosition(out));
  }

  /** Gives a node a rotation in root space, through its parent's. */
  private setRootQuat(node: Object3D, q: Quaternion): void {
    const parent = node.parent ? this.rootQuat(node.parent, this._p) : this._p.identity();
    node.quaternion.copy(parent.invert().multiply(q));
    node.updateMatrixWorld(true);
  }

  private setRootPos(node: Object3D, p: Vector3): void {
    const world = this.body.root.localToWorld(this._w.copy(p));
    node.position.copy(node.parent ? node.parent.worldToLocal(world) : world);
    node.updateMatrixWorld(true);
  }
}
