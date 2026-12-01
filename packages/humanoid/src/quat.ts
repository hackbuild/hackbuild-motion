// Quaternion helpers on plain [w, x, y, z] arrays, MuJoCo's order, for the pure
// modules (rest poses, kinematics) that must not need three.js.

export type Q = [number, number, number, number];
export type V = [number, number, number];

/** Quaternion product a b. */
export function qmul(a: Readonly<Q>, b: Readonly<Q>): Q {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}

/** The inverse of a unit quaternion. */
export const qconj = (q: Readonly<Q>): Q => [q[0], -q[1], -q[2], -q[3]];

/** The turn of `angle` radians about the unit `axis`. */
export function qaxis(axis: Readonly<V>, angle: number): Q {
  const s = Math.sin(angle / 2);
  return [Math.cos(angle / 2), axis[0] * s, axis[1] * s, axis[2] * s];
}

/** v turned by the unit quaternion q. */
export function qrotate(q: Readonly<Q>, v: Readonly<V>): V {
  const [w, x, y, z] = q;
  // t = 2 (q.xyz cross v); v + w t + q.xyz cross t
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

/** The rotation vector of a unit quaternion (axis times angle, the short way round). */
export function qlog(q: Readonly<Q>): V {
  const s = q[0] < 0 ? -1 : 1;
  const w = s * q[0], x = s * q[1], y = s * q[2], z = s * q[3];
  const n = Math.hypot(x, y, z);
  if (n < 1e-12) return [2 * x, 2 * y, 2 * z];
  const k = (2 * Math.atan2(n, w)) / n;
  return [x * k, y * k, z * k];
}
