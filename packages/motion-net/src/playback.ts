/**
 * A network prediction played back in time: the pose of the moment, sampled
 * between frames, with the root coming to rest past the predicted window.
 * Everything is in the network frame (left handed, x to the dog's right).
 */

import { BONE_COUNT, FRAME_DT, FRAMES, OUT } from "./layout.js";
import { decay } from "./math.js";

export interface Prediction {
  frames: Float32Array;
  /** Host clock at the request. */
  t0: number;
  /** Request to arrival, s on the host clock. */
  latency: number;
  evalMs: number;
}

export const N = BONE_COUNT * 3;
/** Pose in the root frame of the moment it describes. */
export class Pose {
  pos = new Float64Array(N);
  zax = new Float64Array(N);
  yax = new Float64Array(N);
  vel = new Float64Array(N);
  contacts = new Float64Array(4);
  /** Root velocity in the root frame, m/s, and yaw rate, rad/s (network sign). */
  vx = 0;
  vz = 0;
  w = 0;
  copy(o: Pose): void {
    this.pos.set(o.pos);
    this.zax.set(o.zax);
    this.yax.set(o.yax);
    this.vel.set(o.vel);
    this.contacts.set(o.contacts);
    this.vx = o.vx;
    this.vz = o.vz;
    this.w = o.w;
  }
}

export function sample(p: Prediction, tau: number, out: Pose): void {
  const f = Math.min(Math.max(tau / FRAME_DT, 0), FRAMES - 1);
  const k0 = Math.floor(f);
  const k1 = Math.min(k0 + 1, FRAMES - 1);
  const a = f - k0;
  const F = p.frames;
  const o0 = k0 * OUT.length;
  const o1 = k1 * OUT.length;
  const lerp = (i: number) => F[o0 + i]! + (F[o1 + i]! - F[o0 + i]!) * a;
  for (let i = 0; i < N; i++) {
    out.pos[i] = lerp(OUT.positions + i);
    out.zax[i] = lerp(OUT.axisZ + i);
    out.yax[i] = lerp(OUT.axisY + i);
    out.vel[i] = lerp(OUT.velocities + i);
  }
  for (let i = 0; i < 4; i++) out.contacts[i] = lerp(OUT.contacts + i);
  // frame k1's delta is the motion from frame k0 into k1
  const d = k0 === k1 ? o0 : o1;
  out.vx = F[d + OUT.dx]! / FRAME_DT;
  out.vz = F[d + OUT.dz]! / FRAME_DT;
  out.w = ((F[d + OUT.dyaw]! / FRAME_DT) * Math.PI) / 180;
  // past the window the prediction has nothing more to say: hold the last
  // pose and let the root come to rest with a 0.1 s half life rather than
  // slide a frozen pose along
  const over = tau - (FRAMES - 1) * FRAME_DT;
  if (over > 0) {
    const k = decay(over, 0.1);
    out.vx *= k;
    out.vz *= k;
    out.w *= k;
    for (let i = 0; i < N; i++) out.vel[i]! *= k;
  }
}
