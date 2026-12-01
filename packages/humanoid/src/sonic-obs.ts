// GEAR-SONIC's observations: gravity in the body frame, the anchor without
// heading, the encoder's g1 mode input and the decoder's ten tick history.
// Pure functions over arrays.

type Q = [number, number, number, number];

/** Rotates world vector v into the frame of quaternion q (w x y z): R(q) transposed times v. */
export function intoBody(q: Q, v: [number, number, number]): [number, number, number] {
  const [w, x, y, z] = q;
  const r = [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
  return [0, 1, 2].map((i) => r[0]![i]! * v[0] + r[1]![i]! * v[1] + r[2]![i]! * v[2]) as [number, number, number];
}

/**
 * The anchor observation for an upright reference: the base's tilt with its heading removed (heading is
 * the normalized (w, 0, 0, z) of the quaternion), as the first two columns of the rotation from base to
 * reference, read row by row.
 */
export function anchorSix(base: Q): number[] {
  const [w, x, y, z] = base;
  const n = Math.max(Math.hypot(w, z), 1e-9);
  const hw = w / n, hz = z / n;
  // base without heading: conj(h) * q; the relative rotation is its conjugate
  const rw = hw * w + hz * z, rx = -(hw * x + hz * y), ry = -(hw * y - hz * x), rz = -(hw * z - hz * w);
  const r00 = 1 - 2 * (ry * ry + rz * rz), r01 = 2 * (rx * ry - rw * rz);
  const r10 = 2 * (rx * ry + rw * rz), r11 = 1 - 2 * (rx * rx + rz * rz);
  const r20 = 2 * (rx * rz - rw * ry), r21 = 2 * (ry * rz + rw * rx);
  return [r00, r01, r10, r11, r20, r21];
}

/**
 * The encoder's 1762 inputs in its g1 mode: mode 0, then ten reference frames 0.1 s apart of joint
 * angles (absolute, policy order) and velocities, then ten anchor observations; the other modes' parts
 * stay zero. `ref` holds 10 frames, or 1 repeated.
 */
export function encoderInput(ref: { q: ArrayLike<number>; dq?: ArrayLike<number> }[], anchor: number[]): Float32Array {
  const e = new Float32Array(1762);
  const frame = (f: number) => ref[Math.min(f, ref.length - 1)]!;
  let o = 4; // mode id 0, three zeros
  for (let f = 0; f < 10; f++) for (let k = 0; k < 29; k++) e[o++] = frame(f).q[k]!;
  for (let f = 0; f < 10; f++) for (let k = 0; k < 29; k++) e[o++] = frame(f).dq?.[k] ?? 0;
  o += 10 + 1 + 6; // root height windows and the single anchor belong to other modes
  for (let f = 0; f < 10; f++) for (let k = 0; k < 6; k++) e[o++] = anchor[k]!;
  return e;
}

/** One control tick of robot state, in the policy's order. */
export interface SonicState {
  angularVelocity: number[];
  /** Joint angles minus the default angles. */
  q: number[];
  dq: number[];
  gravity: number[];
}

/** Ten ticks of state and actions, oldest first, laid out as the decoder reads them. */
export class SonicHistory {
  private av: number[][] = [];
  private q: number[][] = [];
  private dq: number[][] = [];
  private act: number[][] = [];
  private g: number[][] = [];

  /** Fills all ten ticks with one state and zero actions. */
  prime(s: SonicState): void {
    for (const k of ["av", "q", "dq", "act", "g"] as const) this[k] = [];
    for (let i = 0; i < 10; i++) this.add(s, new Array(29).fill(0));
  }

  /** Adds a tick's state, with the actions the last tick produced. */
  add(s: SonicState, lastAction: ArrayLike<number>): void {
    const keep = (a: number[][], v: number[]) => {
      a.push(v);
      if (a.length > 10) a.shift();
    };
    keep(this.av, s.angularVelocity);
    keep(this.q, s.q);
    keep(this.dq, s.dq);
    keep(this.act, Array.from(lastAction));
    keep(this.g, s.gravity);
  }

  /** The decoder's 994 inputs: the token, then each history oldest first. */
  decoderInput(token: ArrayLike<number>): Float32Array {
    const d = new Float32Array(994);
    let p = 0;
    for (let k = 0; k < 64; k++) d[p++] = token[k]!;
    for (const h of [this.av, this.q, this.dq, this.act, this.g]) for (const tick of h) for (const v of tick) d[p++] = v;
    return d;
  }
}
