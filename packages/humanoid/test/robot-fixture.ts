// The small robot with the G1's body names and the T pose skeleton the follow and pose tests share.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Bone, Object3D } from "three";
import { loadMujoco } from "@hackbuild/humanoid";

const require = createRequire(import.meta.url);
export const mujoco = () => loadMujoco({ factory: async (o) => (await import("@mujoco/mujoco")).default(o), wasm: readFileSync(require.resolve("@mujoco/mujoco/mujoco.wasm")) });

const g = `<geom type="sphere" size="0.02" mass="0.1"/>`;
/** A small robot with the G1's body names: x forward, y left, z up; the elbow and ankle frames turned, so the rest chain must carry rotations. */
export function robot(): string {
  const side = (s: "left" | "right", y: number) => `
    <body name="${s}_hip_roll_link" pos="0 ${0.1 * y} -0.05"><joint name="${s}_hr" axis="1 0 0"/>${g}
      <body name="${s}_hip_yaw_link"><joint name="${s}_hy" axis="0 0 1"/><joint name="${s}_hp" axis="0 1 0"/>${g}
        <body name="${s}_knee_link" pos="0 0 -0.45"><joint name="${s}_k" axis="0 1 0" limited="true" range="-0.5 2.5"/>${g}
          <body name="${s}_ankle_pitch_link" pos="0 0 -0.45"><joint name="${s}_ap" axis="0 1 0"/>${g}
            <body name="${s}_ankle_roll_link" quat="0.9238795 0 0.3826834 0"><joint name="${s}_ar" axis="1 0 0"/>${g}</body>
          </body>
        </body>
      </body>
    </body>
    <body name="${s}_shoulder_roll_link" pos="0 ${0.2 * y} 0.45"><joint name="${s}_sr" axis="1 0 0"/>${g}
      <body name="${s}_shoulder_yaw_link"><joint name="${s}_sy" axis="0 0 1"/><joint name="${s}_sp" axis="0 1 0"/>${g}
        <body name="${s}_elbow_link" pos="0 0 -0.3" quat="0.7071068 0 0 0.7071068"><joint name="${s}_e" axis="1 0 0"/>${g}
          <body name="${s}_wrist_roll_link" pos="0 -0.25 0"><joint name="${s}_wr" axis="0 1 0"/>${g}
            <body name="${s}_wrist_yaw_link"><joint name="${s}_wy" axis="0 0 1"/>${g}</body>
          </body>
        </body>
      </body>
    </body>`;
  return `<mujoco><compiler angle="radian"/><option gravity="0 0 0"/><worldbody>
    <body name="pelvis" pos="0 0 1"><freejoint/>${g}
      <body name="torso_link" pos="0 0 0.1"><joint name="waist" axis="0 0 1"/>${g}</body>
      ${side("left", 1)}${side("right", -1)}
    </body></worldbody></mujoco>`;
}

/** A T pose skeleton facing +Z, its left at +X, under a root that is moved and turned. */
export function skeleton(skip: string[] = []) {
  const root = new Object3D();
  root.position.set(2, 0, 1);
  root.rotation.y = 0.7;
  const bones: Record<string, Bone> = {};
  const add = (name: string, parent: Object3D, x: number, y: number, z: number) => {
    const b = new Bone();
    b.name = name;
    b.position.set(x, y, z);
    parent.add(b);
    if (!skip.includes(name)) bones[name] = b;
    return b;
  };
  const hips = add("hips", root, 0, 0.95, 0);
  const spine = add("spine", hips, 0, 0.1, 0);
  for (const [s, x] of [["left", 1], ["right", -1]] as const) {
    const shoulder = add(`${s}Shoulder`, spine, 0.05 * x, 0.33, 0);
    const upper = add(`${s}UpperArm`, shoulder, 0.13 * x, 0, 0);
    const lower = add(`${s}LowerArm`, upper, 0.28 * x, 0, 0);
    add(`${s}Hand`, lower, 0.25 * x, 0, 0);
    const thigh = add(`${s}UpperLeg`, hips, 0.09 * x, -0.05, 0);
    const shin = add(`${s}LowerLeg`, thigh, 0, -0.42, 0);
    add(`${s}Foot`, shin, 0, -0.42, 0);
  }
  root.updateMatrixWorld(true);
  return { root, bones };
}

