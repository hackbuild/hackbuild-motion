import { describe, expect, test } from "vitest";
import { Humanoid, Kinematics } from "@hackbuild/humanoid";
import { SONIC_JOINTS, motionFromFrames } from "@hackbuild/humanoid/sonic";
import { BodyFollow, PoseToRobot } from "@hackbuild/humanoid/three";
import { mujoco, robot, skeleton } from "./robot-fixture.js";

/** The small robot's hinges, by name. */
const HINGES = ["waist", ...["left", "right"].flatMap((s) => ["hr", "hy", "hp", "k", "ap", "ar", "sr", "sy", "sp", "e", "wr", "wy"].map((j) => `${s}_${j}`))];
/** A seeded generator, so the poses are the same every run. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const angleBetween = (a: ArrayLike<number>, b: ArrayLike<number>) => 2 * Math.acos(Math.min(1, Math.abs(a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]! + a[3]! * b[3]!)));

async function open() {
  const sim = Humanoid.open(await mujoco(), { xml: robot(), assets: new Map() });
  sim.reset();
  const set = (q: Record<string, number>) => {
    for (const [j, v] of Object.entries(q)) sim.data.qpos[sim.address(j)!.qpos] = v;
    sim.forward();
  };
  return { sim, set };
}

describe("kinematics", () => {
  test("every body's world rotation equals MuJoCo's, two hinges on one body and turned frames included", async () => {
    const { sim, set } = await open();
    const kin = new Kinematics(sim.model);
    const r = rng(7);
    const pose = Object.fromEntries(HINGES.map((j) => [j, (r() - 0.5) * 1.6]));
    set(pose);
    const angles = new Float64Array(sim.model.njnt);
    HINGES.forEach((j) => (angles[sim.joints.indexOf(j)] = pose[j]!));
    const pelvis = sim.bodies.indexOf("pelvis");
    for (let b = 1; b < sim.model.nbody; b++) {
      if (b === pelvis) continue;
      const turn = kin.turn(pelvis, b, angles);
      const p = sim.pose(pelvis)!.quat, want = sim.pose(b)!.quat;
      const w = [p[0] * turn[0] - p[1] * turn[1] - p[2] * turn[2] - p[3] * turn[3], p[0] * turn[1] + p[1] * turn[0] + p[2] * turn[3] - p[3] * turn[2], p[0] * turn[2] - p[1] * turn[3] + p[2] * turn[0] + p[3] * turn[1], p[0] * turn[3] + p[1] * turn[2] - p[2] * turn[1] + p[3] * turn[0]];
      expect(angleBetween(w, want)).toBeLessThan(1e-6); // acos near 1 resolves about 1e-8
    }
    sim.dispose();
  });

  test("solve finds a chain's angles from its end body's rotation, and holds a joint at its limit", async () => {
    const { sim, set } = await open();
    const kin = new Kinematics(sim.model);
    const pelvis = sim.bodies.indexOf("pelvis"), thigh = sim.bodies.indexOf("left_hip_yaw_link"), shin = sim.bodies.indexOf("left_knee_link");
    const pose = { left_hr: 0.3, left_hy: -0.4, left_hp: -0.7, left_k: 1.1 };
    set(pose);
    const angles = new Float64Array(sim.model.njnt);
    const p = sim.pose(pelvis)!.quat as [number, number, number, number];
    expect(kin.solve(pelvis, thigh, p, sim.pose(thigh)!.quat as [number, number, number, number], angles)).toBeLessThan(1e-7);
    for (const j of ["left_hr", "left_hy", "left_hp"] as const) expect(angles[sim.joints.indexOf(j)]).toBeCloseTo(pose[j], 6);
    expect(kin.solve(thigh, shin, sim.pose(thigh)!.quat as [number, number, number, number], sim.pose(shin)!.quat as [number, number, number, number], angles)).toBeLessThan(1e-7);
    expect(angles[sim.joints.indexOf("left_k")]).toBeCloseTo(1.1, 6);
    // a knee asked past its 2.5 rad stop ends at the stop
    set({ left_k: 2.9 });
    kin.solve(thigh, shin, sim.pose(thigh)!.quat as [number, number, number, number], sim.pose(shin)!.quat as [number, number, number, number], angles);
    expect(angles[sim.joints.indexOf("left_k")]).toBeCloseTo(2.5, 9);
    expect(kin.range(sim.joints.indexOf("left_k"))).toEqual([-0.5, 2.5]);
    expect(kin.range(0)).toBeNull(); // the free joint
    sim.dispose();
  });
});

test("a hinge with a reference angle turns its body by its angle less the reference, as MuJoCo does", async () => {
  const g = `<geom type="sphere" size="0.02" mass="0.1"/>`;
  const xml = `<mujoco><compiler angle="radian"/><worldbody><body name="base"><freejoint/>${g}<body name="b"><joint name="a" axis="1 0 0" ref="0.4"/><joint name="c" axis="0 1 0" ref="-0.7"/><joint name="d" axis="0 0 1" ref="0.2"/>${g}</body></body></worldbody></mujoco>`;
  const sim = Humanoid.open(await mujoco(), { xml, assets: new Map() });
  sim.reset();
  for (const [j, v] of [["a", 1.1], ["c", -0.2], ["d", 0.9]] as const) sim.data.qpos[sim.address(j)!.qpos] = v;
  sim.forward();
  const kin = new Kinematics(sim.model);
  const angles = new Float64Array(sim.model.njnt);
  angles[1] = 1.1, angles[2] = -0.2, angles[3] = 0.9;
  const base = sim.bodies.indexOf("base"), b = sim.bodies.indexOf("b");
  const t = kin.turn(base, b, angles), p = sim.pose(base)!.quat, want = sim.pose(b)!.quat;
  const w = [p[0] * t[0] - p[1] * t[1] - p[2] * t[2] - p[3] * t[3], p[0] * t[1] + p[1] * t[0] + p[2] * t[3] - p[3] * t[2], p[0] * t[2] - p[1] * t[3] + p[2] * t[0] + p[3] * t[1], p[0] * t[3] + p[1] * t[2] - p[2] * t[1] + p[3] * t[0]];
  expect(angleBetween(w, want)).toBeLessThan(1e-6);
  sim.dispose();
});

describe("pose to robot", () => {
  test("a body the follower posed from the robot reads back as the robot's angles", async () => {
    const { sim, set } = await open();
    const body = skeleton();
    const reader = new PoseToRobot(sim, body, { joints: HINGES }); // made with the body at rest, as the follower is
    const follow = new BodyFollow(sim, body);
    expect(reader.missing).toEqual([]);
    const r = rng(11);
    for (let trial = 0; trial < 5; trial++) {
      // moderate angles, away from the gimbal lock of three hinges on one point
      const pose = Object.fromEntries(HINGES.map((j) => [j, (r() - 0.5) * (j.endsWith("_k") ? 1.2 : 0.9) + (j.endsWith("_k") ? 0.8 : 0)]));
      set(pose);
      follow.update();
      const got = reader.read();
      HINGES.forEach((j, k) => expect(got[k]).toBeCloseTo(pose[j]!, 4));
      for (const v of Object.values(reader.residual)) expect(v).toBeLessThan(1e-5);
    }
    sim.dispose();
  });

  test("the torso reads the top of the spine the body has, so a chest turned on its own reaches the waist", async () => {
    const { sim } = await open();
    const body = skeleton();
    const chest = new (body.bones.spine!.constructor as new () => import("three").Bone)();
    // move the shoulders under a chest bone above the spine
    body.bones.spine!.add(chest);
    for (const s of ["left", "right"]) chest.attach(body.bones.spine!.children.find((c) => c.name === `${s}Shoulder`)!);
    body.root.updateMatrixWorld(true);
    const reader = new PoseToRobot(sim, { root: body.root, bones: { ...body.bones, chest } }, { joints: ["waist"] });
    chest.rotateY(0.5);
    expect(reader.read()[0]).toBeCloseTo(0.5, 4); // the small robot's waist turns about its up axis
    sim.dispose();
  });

  test("the reader leaves the body as it found it, lists what is missing, and reads 0 for a joint the robot lacks", async () => {
    const { sim } = await open();
    const body = skeleton(["leftHand"]);
    const before = body.bones.leftUpperArm!.quaternion.clone();
    const reader = new PoseToRobot(sim, body, { joints: ["left_e", "no_such_joint"] });
    expect(body.bones.leftUpperArm!.quaternion.angleTo(before)).toBeLessThan(1e-12);
    expect(reader.missing).toEqual(["leftHand", "leftLowerArm to leftHand segment", "no_such_joint"]);
    expect(reader.read()[1]).toBe(0);
    sim.dispose();
  });
});

describe("motion from frames", () => {
  const D = SONIC_JOINTS.defaults;
  const frames = [D.map((v) => v + 0.1), D.map((v) => v + 0.3), D.map((v) => v - 0.1)];

  test("interpolates between frames, loops, holds the last frame when asked, and eases in from the standing angles", () => {
    const m = motionFromFrames(frames, 10, { ease: 0 });
    expect(m(0)[0]).toBeCloseTo(D[0]! + 0.1, 12);
    expect(m(0.05)[0]).toBeCloseTo(D[0]! + 0.2, 12); // half way between the first two
    expect(m(0.25)[0]).toBeCloseTo(D[0]! + 0.0, 12); // half way from the last back to the first
    expect(m(0.3)[0]).toBeCloseTo(m(0)[0]!, 12);
    const held = motionFromFrames(frames, 10, { loop: false, ease: 0 });
    expect(held(5)[0]).toBeCloseTo(D[0]! - 0.1, 12);
    const eased = motionFromFrames(frames, 10);
    expect(eased(0)).toEqual(D.slice());
    expect(eased(0.6)[0]).toBeCloseTo(m(0.6)[0]!, 12);
  });

  test("a looping clip sampled at both ends drops its closing frame, so the loop lasts the clip's length", () => {
    const closed = [...frames, frames[0]!];
    const m = motionFromFrames(closed, 10, { ease: 0 });
    expect(m(0.3)[0]).toBeCloseTo(m(0)[0]!, 12); // three frames a loop, not four
    expect(m(0.25)[0]).toBeCloseTo(D[0]! + 0.0, 12);
  });

  test("no frames, or a rate that is not positive, is refused", () => {
    expect(() => motionFromFrames([], 30)).toThrow(/at least one frame/);
    expect(() => motionFromFrames(frames, 0)).toThrow(/fps must be a positive/);
  });
});
