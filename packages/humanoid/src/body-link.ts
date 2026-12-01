// What BodyFollow and PoseToRobot share: the map from robot bodies to a
// humanoid body's bones, the body posed once to the robot's zero pose, and
// rotations and positions worked in the body's root space.
import { Quaternion, Vector3, type Object3D } from "three";
import type { FollowMap } from "./follow.js";
import { frameTurn, type Forward } from "./frame.js";
import { restPoses } from "./rest.js";
import type { Humanoid, Pose } from "./sim.js";

/** A body to drive or read: its root and its bones by VRM 1.0 name, as `@hackbuild/avatar` loads one. */
export interface FollowBody {
  root: Object3D;
  bones: Partial<Record<string, Object3D>>;
}

/** A mapped bone: its node, its robot body, that body's rotation at qpos0 inverted, and the bone's rotation in root space once posed. */
export interface LinkEntry {
  bone: string;
  node: Object3D;
  body: number;
  restInv: Quaternion;
  posed: Quaternion;
}

/** The map, the zero pose calibration and the root space helpers. */
export class BodyLink {
  /** Bones of the map the body lacks, robot bodies the robot lacks, and segments that could not be posed for want of either; those are left as they are. */
  readonly missing: string[] = [];
  protected entries: LinkEntry[] = [];
  protected rootEntry: LinkEntry | null = null;
  protected readonly turn: Quaternion;
  protected readonly turnInv: Quaternion;
  protected readonly rest: Pose[];
  protected hipsRest = new Vector3();
  protected bodyRest = new Vector3();
  protected scale = 1;
  private saved = new Map<Object3D, { q: Quaternion; p: Vector3 }>();
  // this link's own scratch
  protected _q = new Quaternion();
  protected _r = new Quaternion();
  protected _p = new Quaternion();
  protected _root = new Quaternion();
  protected _v = new Vector3();
  protected _w = new Vector3();

  constructor(
    protected readonly sim: Humanoid,
    protected readonly body: FollowBody,
    map: FollowMap,
    forward?: Forward,
  ) {
    this.turn = frameTurn(forward);
    this.turnInv = this.turn.clone().invert();
    this.rest = restPoses(sim.model);
    const rest = this.rest;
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

  /** Puts every bone the calibration touched back as it was found. */
  protected restore(): void {
    for (const [node, s] of this.saved) node.quaternion.copy(s.q), node.position.copy(s.p);
    this.body.root.updateMatrixWorld(true);
  }

  private keep(node: Object3D): void {
    if (!this.saved.has(node)) this.saved.set(node, { q: node.quaternion.clone(), p: node.position.clone() });
  }

  /** A node's world rotation in the body's root space. */
  protected rootQuat(node: Object3D, out: Quaternion): Quaternion {
    return node.getWorldQuaternion(out).premultiply(this.body.root.getWorldQuaternion(this._root).invert());
  }

  protected rootPos(node: Object3D, out: Vector3): Vector3 {
    return this.body.root.worldToLocal(node.getWorldPosition(out));
  }

  /** Gives a node a rotation in root space, through its parent's. */
  protected setRootQuat(node: Object3D, q: Quaternion): void {
    const parent = node.parent ? this.rootQuat(node.parent, this._p) : this._p.identity();
    node.quaternion.copy(parent.invert().multiply(q));
    node.updateMatrixWorld(true);
  }

  protected setRootPos(node: Object3D, p: Vector3): void {
    const world = this.body.root.localToWorld(this._w.copy(p));
    node.position.copy(node.parent ? node.parent.worldToLocal(world) : world);
    node.updateMatrixWorld(true);
  }
}
