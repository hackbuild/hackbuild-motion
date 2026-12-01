import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Bone, Euler, Object3D, Quaternion, Vector3 } from "three";
import { describe, expect, test } from "vitest";
import { G1_FOLLOW, Humanoid, loadMujoco, restPoses } from "@hackbuild/humanoid";
import { BodyFollow } from "@hackbuild/humanoid/three";

const require = createRequire(import.meta.url);
const mujoco = () => loadMujoco({ factory: async (o) => (await import("@mujoco/mujoco")).default(o), wasm: readFileSync(require.resolve("@mujoco/mujoco/mujoco.wasm")) });

const g = `<geom type="sphere" size="0.02" mass="0.1"/>`;
/** A small robot with the G1's body names: x forward, y left, z up; the elbow and ankle frames turned, so the rest chain must carry rotations. */
function robot(): string {
  const side = (s: "left" | "right", y: number) => `
    <body name="${s}_hip_roll_link" pos="0 ${0.1 * y} -0.05"><joint name="${s}_hr" axis="1 0 0"/>${g}
      <body name="${s}_hip_yaw_link"><joint name="${s}_hy" axis="0 0 1"/><joint name="${s}_hp" axis="0 1 0"/>${g}
        <body name="${s}_knee_link" pos="0 0 -0.45"><joint name="${s}_k" axis="0 1 0"/>${g}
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
  return `<mujoco><option gravity="0 0 0"/><worldbody>
    <body name="pelvis" pos="0 0 1"><freejoint/>${g}
      <body name="torso_link" pos="0 0 0.1"><joint name="waist" axis="0 0 1"/>${g}</body>
      ${side("left", 1)}${side("right", -1)}
    </body></worldbody></mujoco>`;
}

/** A T pose skeleton facing +Z, its left at +X, under a root that is moved and turned. */
function skeleton(skip: string[] = []) {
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

const inRoot = (root: Object3D, o: Object3D) => root.worldToLocal(o.getWorldPosition(new Vector3()));
const dir = (root: Object3D, a: Object3D, b: Object3D) => inRoot(root, b).sub(inRoot(root, a)).normalize();
/** MuJoCo frame to humanoid space for x forward: (x, y, z) to (y, z, x). */
const toHumanoid = (v: ArrayLike<number>) => new Vector3(v[1]!, v[2]!, v[0]!);
const near = (a: Vector3, b: Vector3, eps = 1e-6) => expect(a.distanceTo(b)).toBeLessThan(eps);

describe("rest poses", () => {
  test("the chain of body offsets gives every body's pose at qpos0, as MuJoCo computes it", async () => {
    const sim = Humanoid.open(await mujoco(), { xml: robot(), assets: new Map() });
    sim.reset();
    const rest = restPoses(sim.model);
    expect(rest.length).toBe(sim.model.nbody);
    for (let i = 0; i < sim.model.nbody; i++) {
      const p = sim.pose(i)!;
      for (let k = 0; k < 3; k++) expect(rest[i]!.pos[k]).toBeCloseTo(p.pos[k]!, 9);
      const dot = rest[i]!.quat.reduce((a, v, k) => a + v * p.quat[k]!, 0);
      expect(Math.abs(dot)).toBeCloseTo(1, 9);
    }
    // the turned elbow frame still puts the wrist straight ahead of the elbow
    const e = rest[sim.bodies.indexOf("left_elbow_link")]!.pos, w = rest[sim.bodies.indexOf("left_wrist_roll_link")]!.pos;
    expect([w[0] - e[0], w[1] - e[1], w[2] - e[2]].map((v) => +v.toFixed(9))).toEqual([0.25, 0, 0]);
    sim.dispose();
  });
});

describe("body follow", () => {
  test("a T pose body is posed to the robot's zero pose: arms down at the sides, forearms forward, legs straight", async () => {
    const sim = Humanoid.open(await mujoco(), { xml: robot(), assets: new Map() });
    sim.reset();
    const { root, bones } = skeleton();
    const follow = new BodyFollow(sim, { root, bones });
    expect(follow.missing).toEqual([]);
    for (const s of ["left", "right"]) {
      near(dir(root, bones[`${s}UpperArm`]!, bones[`${s}LowerArm`]!), new Vector3(0, -1, 0));
      near(dir(root, bones[`${s}LowerArm`]!, bones[`${s}Hand`]!), new Vector3(0, 0, 1));
      near(dir(root, bones[`${s}UpperLeg`]!, bones[`${s}LowerLeg`]!), new Vector3(0, -1, 0));
    }
    sim.dispose();
  });

  test("each limb then points as the robot's does, and the hips travel with the pelvis at the body's scale", async () => {
    const sim = Humanoid.open(await mujoco(), { xml: robot(), assets: new Map() });
    sim.reset();
    const { root, bones } = skeleton();
    const follow = new BodyFollow(sim, { root, bones });
    const hips0 = inRoot(root, bones.hips!);
    const posed = Object.fromEntries(Object.entries(bones).map(([k, b]) => [k, b.getWorldQuaternion(new Quaternion()).premultiply(root.getWorldQuaternion(new Quaternion()).invert())]));
    const set = (joint: string, v: number) => (sim.data.qpos[sim.address(joint)!.qpos] = v);
    // the pelvis 0.2 m forward, 0.1 m down, turned 0.5 rad about its up axis and 0.2 about its forward one
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.5).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.2));
    sim.data.qpos.set([0.2, 0, 0.9, q.w, q.x, q.y, q.z], 0);
    for (const [j, v] of [["left_hp", -0.6], ["left_k", 1.1], ["left_hy", 0.3], ["right_hr", -0.2], ["right_k", 0.4], ["left_sp", -1.2], ["left_sr", 0.4], ["left_e", 0.7], ["right_sy", 0.5], ["right_e", -0.3], ["right_wy", 0.6], ["left_ar", 0.3], ["waist", 0.4]] as const) set(j, v);
    sim.forward();
    follow.update();
    const pos = (name: string) => toHumanoid(sim.pose(name)!.pos);
    for (const s of G1_FOLLOW.segments) {
      const want = pos(s.to).sub(pos(s.from)).normalize();
      near(dir(root, bones[s.bone]!, bones[s.child]!), want, 1e-5);
    }
    // bones with no segment to check by direction: each turned by its robot body's turn since qpos0
    const turn = new Quaternion().setFromEuler(new Euler(0, -Math.PI / 2, 0)).multiply(new Quaternion().setFromEuler(new Euler(-Math.PI / 2, 0, 0)));
    const wq = (a: number[]) => new Quaternion(a[1], a[2], a[3], a[0]);
    const rest = restPoses(sim.model);
    for (const [bone, link] of [["hips", "pelvis"], ["spine", "torso_link"], ["leftFoot", "left_ankle_roll_link"], ["rightHand", "right_wrist_yaw_link"]] as const) {
      const i = sim.bodies.indexOf(link);
      const delta = turn.clone().multiply(wq(sim.pose(i)!.quat)).multiply(wq(rest[i]!.quat).invert()).multiply(turn.clone().invert());
      const now = bones[bone]!.getWorldQuaternion(new Quaternion()).premultiply(root.getWorldQuaternion(new Quaternion()).invert());
      expect(now.angleTo(delta.multiply(posed[bone]!))).toBeLessThan(1e-6);
      expect(delta.angleTo(new Quaternion())).toBeGreaterThan(0.1); // each of them did turn
    }
    // hips: rest height 0.95 over a pelvis at 1.0 m, so 0.95 m of body per metre of robot
    near(inRoot(root, bones.hips!).sub(hips0), new Vector3(0, -0.1, 0.2).multiplyScalar(0.95), 1e-9);
    sim.dispose();
  });

  test("travel false turns the hips in place", async () => {
    const sim = Humanoid.open(await mujoco(), { xml: robot(), assets: new Map() });
    sim.reset();
    const { root, bones } = skeleton();
    const follow = new BodyFollow(sim, { root, bones }, { travel: false });
    const hips0 = inRoot(root, bones.hips!);
    sim.data.qpos.set([0.5, 0.3, 0.7], 0);
    sim.forward();
    follow.update();
    near(inRoot(root, bones.hips!), hips0);
    sim.dispose();
  });

  test("reset puts back every bone it turned or moved", async () => {
    const sim = Humanoid.open(await mujoco(), { xml: robot(), assets: new Map() });
    sim.reset();
    const { root, bones } = skeleton();
    const before = Object.fromEntries(Object.entries(bones).map(([k, b]) => [k, [b.quaternion.clone(), b.position.clone()] as const]));
    const follow = new BodyFollow(sim, { root, bones });
    sim.data.qpos.set([0.3, 0, 0.8], 0);
    sim.forward();
    follow.update();
    follow.reset();
    for (const [k, [q, p]] of Object.entries(before)) {
      expect(bones[k]!.quaternion.angleTo(q)).toBeLessThan(1e-12);
      near(bones[k]!.position, p, 1e-12);
    }
    sim.dispose();
  });

  test("bones the body lacks and bodies the robot lacks are listed and left alone", async () => {
    const sim = Humanoid.open(await mujoco(), { xml: robot(), assets: new Map() });
    sim.reset();
    const { root, bones } = skeleton(["leftHand"]);
    const map = { ...G1_FOLLOW, bones: { ...G1_FOLLOW.bones, head: "head_link" } };
    const follow = new BodyFollow(sim, { root, bones }, { map });
    expect(follow.missing).toEqual(["leftHand", "head", "head_link", "leftLowerArm to leftHand segment"]);
    sim.data.qpos[sim.address("right_k")!.qpos] = 0.9;
    sim.forward();
    expect(() => follow.update()).not.toThrow();
    sim.dispose();
  });

  test("update does nothing once the robot is disposed", async () => {
    const sim = Humanoid.open(await mujoco(), { xml: robot(), assets: new Map() });
    sim.reset();
    const { root, bones } = skeleton();
    const follow = new BodyFollow(sim, { root, bones });
    const q = bones.leftUpperArm!.quaternion.clone();
    sim.dispose();
    follow.update();
    expect(bones.leftUpperArm!.quaternion.equals(q)).toBe(true);
  });
});
