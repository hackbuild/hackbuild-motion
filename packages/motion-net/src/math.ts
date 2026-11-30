/**
 * Small vector and rotation helpers of the gait host: half life decay,
 * three vectors, the shortest arc rotation and a quaternion from axes.
 */

const LN2 = Math.LN2;
export const decay = (dt: number, halflife: number) => Math.exp((-LN2 * dt) / Math.max(halflife, 1e-6));
export const finite = (x: number) => (Number.isFinite(x) ? x : 0);

/** Rotation quaternion (x, y, z, w) from orthonormal columns X, Y, Z. */
export function quatFromAxes(X: number[], Y: number[], Z: number[], q: Float32Array, o: number): void {
  const [m00, m10, m20] = X as [number, number, number];
  const [m01, m11, m21] = Y as [number, number, number];
  const [m02, m12, m22] = Z as [number, number, number];
  const tr = m00 + m11 + m22;
  let x: number, y: number, z: number, w: number;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    w = 0.25 * s;
    x = (m21 - m12) / s;
    y = (m02 - m20) / s;
    z = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    w = (m21 - m12) / s;
    x = 0.25 * s;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = 0.25 * s;
    z = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = 0.25 * s;
  }
  const n = Math.hypot(x, y, z, w) || 1;
  q[o] = x / n;
  q[o + 1] = y / n;
  q[o + 2] = z / n;
  q[o + 3] = w / n;
}

export type V3 = [number, number, number];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V3) => Math.sqrt(dot(a, a));
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => {
  const l = len(a);
  return l > 1e-9 ? scale(a, 1 / l) : [0, 0, 1];
};
/** Rotates v by the shortest arc that takes unit a to unit b. */
export function rotateArc(v: V3, a: V3, b: V3): V3 {
  const c = dot(a, b);
  const k = cross(a, b);
  if (c < -0.9999) return v;
  // Rodrigues with the unnormalized axis: v c + (k x v) + k (k.v) / (1 + c)
  return add(add(scale(v, c), cross(k, v)), scale(k, dot(k, v) / (1 + c)));
}
