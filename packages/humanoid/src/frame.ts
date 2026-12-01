// The turn from MuJoCo's frame (z up, the robot facing its forward axis) to
// the family's humanoid space (y up, facing +Z), shared by the view and the
// body follower so both put the robot the same way round.
import { Euler, Quaternion } from "three";

/** The axis a robot faces in its model. */
export type Forward = "x" | "-x" | "y" | "-y";

/** Turn about +Y that brings each forward axis to +Z, after z up becomes y up. */
export const TURN = { x: -Math.PI / 2, "-x": Math.PI / 2, y: Math.PI, "-y": 0 } as const;

/** MuJoCo world to humanoid space as one rotation: z up to y up, then the forward axis to +Z. */
export function frameTurn(forward: Forward = "x"): Quaternion {
  return new Quaternion().setFromEuler(new Euler(0, TURN[forward], 0)).multiply(new Quaternion().setFromEuler(new Euler(-Math.PI / 2, 0, 0)));
}
