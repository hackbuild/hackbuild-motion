/**
 * The locomotion contract, structurally the same as @hackbuild/gait's, so
 * this package does not depend on that one.
 */

import type { StyleLabel } from "./layout.js";
import type { RawPrediction } from "./engine.js";

// The locomotion contract, structurally the same as @hackbuild/gait's, so
// this package does not depend on that one.
/** What drives a locomotion backend. */
export type MotorSource = "procedural" | "neural" | "motion-match" | "clip" | "other";
/** Stride phase, duty and paw contacts of the host, in the shape @hackbuild/gait uses. */
export interface MotorState {
  source: MotorSource;
  phase: number;
  duty: number;
  strideFrequency: number;
  contacts: boolean[];
}
/** What a locomotion backend can do. */
export interface Capabilities {
  turnInPlace: boolean;
  minStopDistance: number;
  headPitchBias: number;
}
/** Root position, facing and velocity on the ground after one update: meters, radians, m/s and rad/s. */
export interface RootMotion {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  turnRate: number;
}
/** A locomotion command: forward speed, turn rate and an optional posture blend. */
export interface GaitCommand {
  /** Forward speed, m/s. */
  speed: number;
  /** Turn rate, rad/s, positive to the left. */
  turnRate: number;
  posture?: { sit?: number; down?: number; bow?: number; reach?: number };
}
/** The locomotion backend contract shared with @hackbuild/gait, so the host stands in for the procedural gait. */
export interface LocomotionBackend {
  readonly capabilities: Capabilities;
  update(dt: number, cmd: GaitCommand): RootMotion;
  motorState(): MotorState;
}

/** A host command: a gait command plus an optional world velocity, facing and style. */
export interface HostCommand extends GaitCommand {
  /** World planar velocity, m/s; overrides `speed` and lets the dog move sideways. */
  velocity?: { x: number; z: number };
  /** World facing to turn toward, radians; overrides `turnRate`. */
  facing?: number;
  /** A style label to hold, or "auto" (the default) to choose by speed. */
  style?: StyleLabel | "auto";
}

/** Anything that evaluates the network, usually a `Predictor`; a stand in for tests. */
export interface Predicts {
  predict(input: Float32Array): Promise<RawPrediction>;
}
