// three.js adapter: map a loaded model's bones, find limb chains, analyse
// and fix the rest pose.
import { Group, Object3D, Quaternion, Vector3 } from "three";
import type { HumanBone } from "./bones.js";
import { type LimbChain, type RestReport, type RigMapReport, type Vec3, analyzeRest, limbChains, mapRig } from "./index.js";

/** The result of `mapObject3D`: the map report, the scene object of each humanoid bone, and the nodes in report order. */
export interface MappedObject {
  report: RigMapReport;
  /** Humanoid bone to scene object. */
  bones: Partial<Record<HumanBone, Object3D>>;
  nodes: Object3D[];
}

function collect(root: Object3D, bonesOnly: boolean): Object3D[] {
  const nodes: Object3D[] = [];
  root.traverse((o) => {
    if (!bonesOnly || (o as Object3D & { isBone?: boolean }).isBone) nodes.push(o);
  });
  return nodes;
}

/**
 * Maps the bones under `root`. Only `Bone` objects are considered when the
 * model has any; otherwise every named node.
 */
export function mapObject3D(root: Object3D): MappedObject {
  const hasBones = collect(root, true).length > 0;
  const nodes = collect(root, hasBones);
  const index = new Map(nodes.map((o, i) => [o, i]));
  const report = mapRig(nodes.map((o) => ({ name: o.name, parent: o.parent ? (index.get(o.parent) ?? null) : null })));
  const bones: Partial<Record<HumanBone, Object3D>> = {};
  for (const [b, i] of Object.entries(report.byBone) as [HumanBone, number][]) bones[b] = nodes[i]!;
  return { report, bones, nodes };
}

/** Limb chains under `root` with poles measured from the current world pose. */
export function chainsOf(root: Object3D): { chains: LimbChain[]; nodes: Object3D[] } {
  root.updateMatrixWorld(true);
  const hasBones = collect(root, true).length > 0;
  const nodes = collect(root, hasBones);
  const index = new Map(nodes.map((o, i) => [o, i]));
  const v = new Vector3();
  const rest = nodes.map((o) => o.getWorldPosition(v).toArray() as Vec3);
  const chains = limbChains(
    nodes.map((o) => ({ name: o.name, parent: o.parent ? (index.get(o.parent) ?? null) : null })),
    rest,
  );
  return { chains, nodes };
}

/**
 * Rest analysis of mapped bones at their current positions, in world space or,
 * given `space`, in that object's local space. `applyRestFix` needs the report
 * in the space of the model's parent.
 */
export function restOf(bones: Partial<Record<HumanBone, Object3D>>, space: Object3D | null = null): RestReport | null {
  const v = new Vector3();
  const pos: Partial<Record<HumanBone, Vec3>> = {};
  space?.updateWorldMatrix(true, false);
  for (const [b, o] of Object.entries(bones) as [HumanBone, Object3D][]) {
    o.updateWorldMatrix(true, false);
    o.getWorldPosition(v);
    if (space) space.worldToLocal(v);
    pos[b] = v.toArray() as Vec3;
  }
  return analyzeRest(pos);
}

/** Options of `applyRestFix`. */
export interface RestFixOptions {
  /** Target height for the head joint in meters; default keeps the measured size. */
  headHeight?: number;
  /** Lift A pose arms into the T pose. Default true. */
  tPoseArms?: boolean;
  /** Straighten splayed legs. Default false. */
  straightLegs?: boolean;
}

/** Rotation of `o` in the space of `top`'s parent, from local rotations alone: a world rotation read from a matrix is wrong under a non uniform scale. */
function rotationUnder(o: Object3D, top: Object3D): Quaternion {
  const q = new Quaternion();
  for (let n: Object3D | null = o; n; n = n.parent) {
    q.premultiply(n.quaternion);
    if (n === top) break;
  }
  return q;
}

/** Rotation `q`, given in the space of `top`'s parent, applied to `o` (a node under `top`), keeping its parent. */
function rotateIn(o: Object3D, q: Quaternion, top: Object3D): void {
  const turned = rotationUnder(o, top).premultiply(q);
  const parent = o !== top && o.parent ? rotationUnder(o.parent, top) : new Quaternion();
  o.quaternion.copy(parent.invert().multiply(turned));
  o.updateMatrixWorld(true);
}

/**
 * Wraps `root` in a group that faces it +Z, scales it to meters and puts its
 * feet on y = 0 in the space of its parent, then lifts A pose arms into the T
 * pose. `report` is measured in that space: `restOf(bones, root.parent)`.
 * Returns the group.
 */
export function applyRestFix(root: Object3D, bones: Partial<Record<HumanBone, Object3D>>, report: RestReport, opts: RestFixOptions = {}): Group {
  const group = new Group();
  group.name = "restFix";
  const parent = root.parent;
  if (parent) parent.add(group);
  group.add(root);
  let scale = report.scale;
  if (opts.headHeight) scale = opts.headHeight / report.height;
  group.quaternion.fromArray(report.fix);
  group.scale.setScalar(scale);
  group.updateMatrixWorld(true);
  const floor = (report.floor / report.scale) * scale;
  group.position.y -= floor;
  group.updateMatrixWorld(true);
  // the arm and leg fixes are given in the parent's space
  const lift = (b: HumanBone | undefined, q: [number, number, number, number]) => {
    const o = b && bones[b];
    if (o) rotateIn(o, new Quaternion().fromArray(q), group);
  };
  if (opts.tPoseArms !== false) {
    lift("leftUpperArm", report.armFix[0]);
    lift("rightUpperArm", report.armFix[1]);
  }
  if (opts.straightLegs) {
    lift("leftUpperLeg", report.legFix[0]);
    lift("rightUpperLeg", report.legFix[1]);
    // straight legs reach lower than splayed ones: stand the feet on y = 0 again
    const v = new Vector3();
    let low = Number.POSITIVE_INFINITY;
    parent?.updateWorldMatrix(true, false);
    for (const b of ["leftToes", "rightToes", "leftFoot", "rightFoot"] as const) {
      const o = bones[b];
      if (!o) continue;
      o.getWorldPosition(v);
      if (parent) parent.worldToLocal(v);
      low = Math.min(low, v.y);
    }
    if (Number.isFinite(low)) {
      group.position.y -= low;
      group.updateMatrixWorld(true);
    }
  }
  return group;
}
