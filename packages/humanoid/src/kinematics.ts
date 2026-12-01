// Orientation only kinematics of a MuJoCo robot from its model arrays: a
// body's world rotation is its parent's, then its own offset, then each of
// its hinges turned by its angle less its reference, in order. Where a joint
// sits never changes a rotation, so no position is read. On top of it, a
// chain's hinge angles are solved so a body turns as asked, inside the
// joints' ranges.
import { qaxis, qconj, qlog, qmul, type Q, type V } from "./quat.js";
import type { MjModel } from "./runtime.js";

const HINGE = 3;

type Model = Pick<MjModel, "nbody" | "njnt" | "body_parentid" | "body_quat" | "jnt_type" | "jnt_bodyid" | "jnt_axis" | "jnt_qposadr" | "jnt_range" | "jnt_limited" | "qpos0">;

/** One hinge: its body, axis, reference and range (infinite when unlimited). */
interface Hinge {
  body: number;
  axis: V;
  ref: number;
  lo: number;
  hi: number;
}

/** Orientation kinematics over a model's hinges; angles are indexed by joint. */
export class Kinematics {
  private readonly parent: number[];
  private readonly offset: Q[];
  /** Hinge joints of each body, in the model's order; other joint types are left out. */
  private readonly hingesOf: number[][];
  private readonly hinges: (Hinge | null)[];

  constructor(model: Model) {
    this.parent = Array.from(model.body_parentid);
    this.offset = Array.from({ length: model.nbody }, (_, b) => {
      const q = model.body_quat;
      return [q[b * 4]!, q[b * 4 + 1]!, q[b * 4 + 2]!, q[b * 4 + 3]!] as Q;
    });
    this.hingesOf = Array.from({ length: model.nbody }, () => []);
    this.hinges = Array.from({ length: model.njnt }, (_, j) => {
      if (model.jnt_type[j] !== HINGE) return null;
      const body = model.jnt_bodyid[j]!, a = model.jnt_axis;
      const limited = !!model.jnt_limited[j];
      this.hingesOf[body]!.push(j);
      return {
        body,
        axis: [a[j * 3]!, a[j * 3 + 1]!, a[j * 3 + 2]!] as V,
        ref: model.qpos0[model.jnt_qposadr[j]!]!,
        lo: limited ? model.jnt_range[j * 2]! : -Infinity,
        hi: limited ? model.jnt_range[j * 2 + 1]! : Infinity,
      };
    });
  }

  /** The hinge joints between body `from` (left out) and body `to` (kept), from the top down; null when `from` is not above `to`. */
  chain(from: number, to: number): number[] | null {
    const bodies: number[] = [];
    for (let b = to; b !== from; b = this.parent[b]!) {
      if (b === 0) return null;
      bodies.unshift(b);
    }
    return bodies.flatMap((b) => this.hingesOf[b]!);
  }

  /** The rotation a chain's bodies add on top of the rotation of the body above them, at these angles. */
  turn(from: number, to: number, angles: ArrayLike<number>): Q {
    const bodies: number[] = [];
    for (let b = to; b !== from && b !== 0; b = this.parent[b]!) bodies.unshift(b);
    let r: Q = [1, 0, 0, 0];
    for (const b of bodies) {
      r = qmul(r, this.offset[b]!);
      for (const j of this.hingesOf[b]!) {
        const h = this.hinges[j]!;
        r = qmul(r, qaxis(h.axis, angles[j]! - h.ref));
      }
    }
    return r;
  }

  /** The joint's range as [lower, upper], infinite when it has none; null for a joint that is not a hinge. */
  range(joint: number): [number, number] | null {
    const h = this.hinges[joint];
    return h ? [h.lo, h.hi] : null;
  }

  /**
   * Sets the chain's angles (in `angles`, by joint index, started from their values there) so body
   * `to` turns to `target` in the world, given the world rotation of body `from`. Damped Gauss
   * Newton on the rotation error, each step held inside the joints' ranges. Returns the angle left
   * between the body and its target, radians. The error takes the short way round, so a hinge with
   * more than pi of range asked for a turn more than pi from where it starts may stop at the near
   * stop (the G1's hinges have less).
   */
  solve(from: number, to: number, fromWorld: Readonly<Q>, target: Readonly<Q>, angles: Float64Array, iterations = 20): number {
    const joints = this.chain(from, to);
    if (!joints || joints.length === 0) return Math.hypot(...qlog(qmul(qconj(qmul(fromWorld, this.turn(from, to, angles))), target)));
    const want = qmul(qconj(fromWorld), target); // the turn the chain must add
    const err = (): V => qlog(qmul(qconj(this.turn(from, to, angles)), want));
    let e = err();
    const n = joints.length, h = 1e-6;
    let lambda = 1e-3;
    for (let it = 0; it < iterations && Math.hypot(...e) > 1e-10; it++) {
      // J[k] = d err / d angle k, by forward difference
      const J = joints.map((j) => {
        const keep = angles[j]!;
        angles[j] = keep + h;
        const e2 = err();
        angles[j] = keep;
        return [(e2[0] - e[0]) / h, (e2[1] - e[1]) / h, (e2[2] - e[2]) / h];
      });
      const JtJ = Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => J[r]!.reduce((s, v, k) => s + v * J[c]![k]!, 0)));
      const g = J.map((col) => -(col[0]! * e[0] + col[1]! * e[1] + col[2]! * e[2]));
      const before = Math.hypot(...e);
      const keep = joints.map((j) => angles[j]!);
      let accepted = false;
      // Levenberg Marquardt: damp harder after a step that does not help, less after one that does
      for (let tries = 0; tries < 10 && !accepted; tries++) {
        const A = JtJ.map((row, r) => row.map((v, c) => v + (r === c ? lambda * (1 + v) : 0)));
        const d = solveLinear(A, g);
        joints.forEach((j, k) => {
          const hg = this.hinges[j]!;
          angles[j] = Math.min(hg.hi, Math.max(hg.lo, keep[k]! + d[k]!));
        });
        const e2 = err();
        if (Math.hypot(...e2) < before) {
          e = e2;
          lambda = Math.max(lambda / 10, 1e-12);
          accepted = true;
        } else {
          joints.forEach((j, k) => (angles[j] = keep[k]!));
          lambda *= 10;
        }
      }
      if (!accepted) break;
    }
    return Math.hypot(...e);
  }
}

/** Solves A x = b for a small square system by Gaussian elimination with partial pivoting. */
function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length, M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    [M[c], M[p]] = [M[p]!, M[c]!];
    const piv = M[c]![c]!;
    if (Math.abs(piv) < 1e-15) continue;
    for (let r = c + 1; r < n; r++) {
      const f = M[r]![c]! / piv;
      for (let k = c; k <= n; k++) M[r]![k]! -= f * M[c]![k]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    const piv = M[r]![r]!;
    if (Math.abs(piv) < 1e-15) continue;
    let s = M[r]![n]!;
    for (let k = r + 1; k < n; k++) s -= M[r]![k]! * x[k]!;
    x[r] = s / piv;
  }
  return x;
}
