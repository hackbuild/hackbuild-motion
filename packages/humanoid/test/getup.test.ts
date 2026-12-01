import { describe, expect, test } from "vitest";
import { Humanoid } from "@hackbuild/humanoid";
import { SONIC_JOINTS, Sonic, squat, type Ort } from "@hackbuild/humanoid/sonic";
import { mujoco } from "./robot-fixture.js";

/** A tall box on a free joint over a floor, with a standing keyframe and one position actuator. */
const BOX = `<mujoco><compiler angle="radian"/><worldbody><geom type="plane" size="5 5 0.1"/>
  <body name="pelvis" pos="0 0 0.4"><freejoint/><geom type="box" size="0.15 0.15 0.4" mass="30"/>
    <body name="arm" pos="0.2 0 0.2"><joint name="lift" axis="0 1 0"/><geom type="capsule" fromto="0 0 0 0.2 0 0" size="0.03" mass="0.5"/></body>
  </body></worldbody>
  <actuator><position name="lift" joint="lift" kp="20"/></actuator>
  <keyframe><key name="stand" qpos="0 0 0.4 1 0 0 0 0.3" ctrl="0.3"/></keyframe></mujoco>`;

const tilt = (sim: Humanoid) => {
  const q = sim.pose("pelvis")!.quat;
  return Math.acos(Math.min(1, 1 - 2 * (q[1] * q[1] + q[2] * q[2])));
};

async function lying() {
  const sim = Humanoid.open(await mujoco(), { xml: BOX, assets: new Map() });
  sim.reset("stand");
  // rolled onto its side about its own x axis, that axis turned 0.7 rad about up: getting up keeps that heading
  const yaw: [number, number, number, number] = [Math.cos(0.35), 0, 0, Math.sin(0.35)];
  const roll: [number, number, number, number] = [Math.SQRT1_2, Math.SQRT1_2, 0, 0];
  const side: [number, number, number, number] = [
    yaw[0] * roll[0] - yaw[3] * roll[3], yaw[0] * roll[1] - yaw[3] * roll[2], yaw[0] * roll[2] + yaw[3] * roll[1], yaw[3] * roll[0] + yaw[0] * roll[3],
  ];
  sim.data.qpos.set([0.3, -0.2, 0.15, ...side], 0);
  sim.forward();
  for (let i = 0; i < 50; i++) sim.step(0.02);
  return sim;
}

describe("getting up", () => {
  test("a fallen robot is lifted to its keyframe's height and turned upright, its heading kept, its targets eased in, and then let go", async () => {
    const sim = await lying();
    expect(tilt(sim)).toBeGreaterThan(1.3);
    // the heading of the box's x axis, flattened
    const heading = (q: number[]) => Math.atan2(2 * (q[1]! * q[2]! + q[0]! * q[3]!), 1 - 2 * (q[2]! * q[2]! + q[3]! * q[3]!));
    const before = heading(sim.pose("pelvis")!.quat);
    sim.moveTo({ lift: -0.5 }, 0); // away from the keyframe, so easing back is seen
    sim.getUp({ seconds: 2 });
    expect(sim.gettingUp).toBe(true);
    for (let i = 0; i < 101; i++) sim.step(0.02); // the hand lets go on the first step at or past 2 s
    expect(sim.gettingUp).toBe(false);
    expect(Array.from(sim.data.xfrc_applied).every((v) => v === 0)).toBe(true);
    for (let i = 0; i < 100; i++) sim.step(0.02); // two seconds on its own
    expect(sim.pose("pelvis")!.pos[2]).toBeCloseTo(0.4, 2);
    expect(tilt(sim)).toBeLessThan(0.02);
    expect(sim.targets[0]).toBeCloseTo(0.3, 9);
    expect(before).toBeCloseTo(0.7, 1);
    // the hand turns nothing about up; the floor's grip turns it a little as it rolls up (0.115 rad, measured)
    expect(Math.abs(heading(sim.pose("pelvis")!.quat) - before)).toBeLessThan(0.2);
    sim.dispose();
  });

  test("getUp needs a free joint and a height, and a reset ends it", async () => {
    const fixed = Humanoid.open(await mujoco(), { xml: `<mujoco><worldbody><body name="b"><joint name="j" axis="0 1 0"/><geom type="sphere" size="0.1" mass="1"/></body></worldbody></mujoco>`, assets: new Map() });
    expect(() => fixed.getUp({ height: 1 })).toThrow(/free joint/);
    fixed.dispose();
    const noKey = Humanoid.open(await mujoco(), { xml: `<mujoco><worldbody><body name="b"><freejoint/><geom type="sphere" size="0.1" mass="1"/></body></worldbody></mujoco>`, assets: new Map() });
    expect(() => noKey.getUp()).toThrow(/needs a height/);
    noKey.dispose();
    const sim = await lying();
    sim.getUp();
    sim.reset("stand");
    expect(sim.gettingUp).toBe(false);
    expect(Array.from(sim.data.xfrc_applied).every((v) => v === 0)).toBe(true);
    sim.dispose();
  });
});

test("face down, getting up keeps the way it faced", async () => {
  const sim = Humanoid.open(await mujoco(), { xml: BOX, assets: new Map() });
  sim.reset("stand");
  // facing 0.7 rad, pitched forward past flat onto its front
  const yaw: [number, number, number, number] = [Math.cos(0.35), 0, 0, Math.sin(0.35)];
  const pitch: [number, number, number, number] = [Math.cos(0.82), 0, Math.sin(0.82), 0]; // 94 degrees
  const q: [number, number, number, number] = [yaw[0] * pitch[0], -yaw[3] * pitch[2], yaw[0] * pitch[2], yaw[3] * pitch[0]];
  sim.data.qpos.set([0, 0, 0.2, ...q], 0);
  sim.forward();
  for (let i = 0; i < 50; i++) sim.step(0.02);
  const facing = (r: number[]) => { const x = 1 - 2 * (r[2]! * r[2]! + r[3]! * r[3]!), y = 2 * (r[1]! * r[2]! + r[0]! * r[3]!); return Math.atan2(y, x); };
  sim.getUp({ seconds: 2 });
  for (let i = 0; i < 200; i++) sim.step(0.02);
  expect(tilt(sim)).toBeLessThan(0.02);
  expect(Math.abs(facing(sim.pose("pelvis")!.quat) - 0.7)).toBeLessThan(0.2);
  sim.dispose();
});

describe("play", () => {
  test("a motion sets the named targets before every step, and moveTo stops it", async () => {
    const sim = Humanoid.open(await mujoco(), { xml: BOX, assets: new Map() });
    sim.reset("stand");
    sim.play((t) => [0.1 + t], ["lift"]);
    expect(sim.playing).toBe(true);
    sim.step(0.1);
    expect(sim.targets[0]).toBeCloseTo(0.1 + 0.1 - sim.timestep, 9); // set before the last step
    sim.moveTo({ lift: 0 }, 0);
    expect(sim.playing).toBe(false);
    expect(sim.targetsOf("stand")).toEqual([0.3]);
    expect(() => sim.play(() => [0], ["nope"])).toThrow(/no actuator drives nope/);
    sim.dispose();
  });
});

describe("the driver gets up", () => {
  test("while the hand lifts, the policy waits and the motors hold the standing angles; then it runs again", async () => {
    const G1_JOINTS = (await import("@hackbuild/humanoid")).G1.joints;
    const joints = G1_JOINTS.map((j, i) => `<body name="b${i}" pos="0 0 ${-0.01 * i}"><joint name="${j}" axis="0 1 0"/><geom type="sphere" size="0.01" mass="0.05"/></body>`).join("");
    const acts = G1_JOINTS.map((j) => `<motor name="${j}" joint="${j}" ctrlrange="-200 200"/>`).join("");
    const xml = `<mujoco><worldbody><geom type="plane" size="5 5 0.1"/><body name="pelvis" pos="0 0 1"><freejoint/><geom type="box" size="0.1 0.1 0.1" mass="5"/>${joints}</body></worldbody><actuator>${acts}</actuator></mujoco>`;
    const sim = Humanoid.open(await mujoco(), { xml, assets: new Map() });
    let encoder = 0;
    const ort: Ort = {
      env: { wasm: {} },
      Tensor: class {
        constructor(_t: string, public data: Float32Array) {}
      } as never,
      InferenceSession: {
        create: async () => ({
          run: async (feeds: Record<string, unknown>) => {
            const n = (feeds.obs_dict as { data: Float32Array }).data.length;
            if (n === 1762) encoder++;
            return n === 1762 ? { encoded_tokens: { data: new Float32Array(64) } } : { action: { data: new Float32Array(29) } };
          },
        }),
      },
    };
    const driver = (await Sonic.load({ ort, encoder: new Uint8Array(1), decoder: new Uint8Array(1) })).drive(sim);
    driver.play(squat());
    driver.getUp(1);
    expect(driver.gettingUp).toBe(true);
    expect(driver.playing).toBe(false);
    expect(driver.reference).toEqual(SONIC_JOINTS.defaults.slice());
    for (let i = 0; i < 25; i++) await driver.advance(0.02);
    expect(encoder).toBe(0); // half a second in: no inference
    for (let i = 0; i < 40; i++) await driver.advance(0.02);
    expect(driver.gettingUp).toBe(false);
    expect(encoder).toBeGreaterThan(0);
    driver.getUp(1);
    driver.reset();
    expect(driver.gettingUp).toBe(false);
    sim.dispose();
  });
});
