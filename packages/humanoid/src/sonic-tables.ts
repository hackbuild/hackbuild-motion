// GEAR-SONIC's fixed tables: the pinned policy files, the deploy G1, and the
// deployment's per joint constants (gains from motor armature, action scale,
// default angles, policy order). Data only.
import { G1 } from "./g1.js";

/** The policy files and their terms. */
export const SONIC = {
  name: "gear-sonic, the default g1 controller",
  /** Hugging Face revision the URLs pin. */
  revision: "6733128a3d8a523b1418b06bca3cdf61c8b0987f",
  encoder: "https://huggingface.co/nvidia/GEAR-SONIC/resolve/6733128a3d8a523b1418b06bca3cdf61c8b0987f/model_encoder.onnx",
  decoder: "https://huggingface.co/nvidia/GEAR-SONIC/resolve/6733128a3d8a523b1418b06bca3cdf61c8b0987f/model_decoder.onnx",
  /** Encoder and decoder together, in bytes (vendor: Hugging Face's sizes). */
  bytes: 50_100_513 + 40_900_688,
  hz: 50,
  licence: "gear-sonic weights by nvidia. licensed by nvidia corporation under the nvidia open model license (https://huggingface.co/nvidia/GEAR-SONIC/blob/main/LICENSE). they load at run time and are not part of this library.",
} as const;

/** The G1 model the policy was deployed on: motor actuators, its own joint damping, armature and friction. */
export const G1_SONIC = {
  name: "unitree g1, 29 joints, the gear-sonic deploy model",
  /** The scene, at GR00T-WholeBodyControl commit 2a5e6a1; it includes the robot file beside it. */
  url: "https://raw.githubusercontent.com/NVlabs/GR00T-WholeBodyControl/2a5e6a1b55d9d0205a96e757b86007ec020cf589/gear_sonic_deploy/g1/scene_29dof.xml",
  /** The meshes are in Git LFS; pass this as `assetBase` to `fetchModel`. */
  assetBase: "https://media.githubusercontent.com/media/NVlabs/GR00T-WholeBodyControl/2a5e6a1b55d9d0205a96e757b86007ec020cf589/gear_sonic_deploy/g1/",
  licence: "g1 deploy model from nvidia's gr00t-wholebodycontrol (apache-2.0), meshes copyright unitree robotics (bsd-3-clause). they load at run time and are not part of this library.",
} as const;

// motor constants of the deployment parameters: armature (kg m2), effort limit (N m)
const MOTORS = { m22: [0.025101925, 139], m14: [0.01017752, 88], m5020: [0.003609725, 25], m4010: [0.00425, 5] } as const;
type Motor = keyof typeof MOTORS;
// each joint's motor, in the model's order (G1.joints)
const MOTOR_OF: Motor[] = [
  "m22", "m22", "m14", "m22", "m5020", "m5020", "m22", "m22", "m14", "m22", "m5020", "m5020",
  "m14", "m5020", "m5020",
  "m5020", "m5020", "m5020", "m5020", "m5020", "m4010", "m4010",
  "m5020", "m5020", "m5020", "m5020", "m5020", "m4010", "m4010",
];
// ankles and waist roll and pitch run at twice their motor's gains
const DOUBLED = new Set([4, 5, 10, 11, 13, 14]);
const OMEGA = 10 * 2 * Math.PI;
const ZETA = 2;

/** The deployment's joint tables, each in the model's joint order (`G1.joints`). */
export const SONIC_JOINTS = {
  /** Standing angles, radians. */
  defaults: [-0.312, 0, 0, 0.669, -0.363, 0, -0.312, 0, 0, 0.669, -0.363, 0, 0, 0, 0, 0.2, 0.2, 0, 0.6, 0, 0, 0, 0.2, -0.2, 0, 0.6, 0, 0, 0],
  /** Position gain, N m per rad: armature times (10 Hz in rad/s) squared (computed). */
  kp: MOTOR_OF.map((m, j) => MOTORS[m][0] * OMEGA * OMEGA * (DOUBLED.has(j) ? 2 : 1)),
  /** Velocity gain, N m s per rad: 2 times damping ratio 2 times armature times omega (computed). */
  kd: MOTOR_OF.map((m, j) => 2 * ZETA * MOTORS[m][0] * OMEGA * (DOUBLED.has(j) ? 2 : 1)),
  /** Torque limit, N m. */
  effort: MOTOR_OF.map((m) => MOTORS[m][1]),
  /** Radians per unit of action: 0.25 times effort over stiffness (computed). */
  scale: MOTOR_OF.map((m) => (0.25 * MOTORS[m][1]) / (MOTORS[m][0] * OMEGA * OMEGA)),
  /** The policy's (IsaacLab) index of each joint. */
  policyIndex: [0, 3, 6, 9, 13, 17, 1, 4, 7, 10, 14, 18, 2, 5, 8, 11, 15, 19, 21, 23, 25, 27, 12, 16, 20, 22, 24, 26, 28],
};

/** A model order array (29) in the policy's order. */
export function toPolicyOrder(v: ArrayLike<number>): number[] {
  const out = new Array<number>(29).fill(0);
  for (let j = 0; j < 29; j++) out[SONIC_JOINTS.policyIndex[j]!] = v[j]!;
  return out;
}
