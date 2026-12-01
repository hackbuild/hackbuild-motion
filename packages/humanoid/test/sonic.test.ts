import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, test } from "vitest";
import { G1, Humanoid, loadMujoco } from "@hackbuild/humanoid";
import { SONIC_JOINTS, SonicHistory, Sonic, anchorSix, encoderInput, intoBody, referenceFrames, squat, toPolicyOrder, wave, type Ort } from "@hackbuild/humanoid/sonic";

const require = createRequire(import.meta.url);
const mujoco = () => loadMujoco({ factory: async (o) => (await import("@mujoco/mujoco")).default(o), wasm: readFileSync(require.resolve("@mujoco/mujoco/mujoco.wasm")) });

describe("tables", () => {
  test("gains and action scale follow from motor armature at 10 Hz (computed)", () => {
    const w2 = (20 * Math.PI) ** 2;
    expect(SONIC_JOINTS.kp[0]).toBeCloseTo(0.025101925 * w2, 6); // hip pitch, 7520-22
    expect(SONIC_JOINTS.kp[4]).toBeCloseTo(2 * 0.003609725 * w2, 6); // ankle pitch, doubled
    expect(SONIC_JOINTS.kd[0]).toBeCloseTo(2 * 2 * 0.025101925 * 20 * Math.PI, 6);
    expect(SONIC_JOINTS.scale[3]).toBeCloseTo((0.25 * 139) / (0.025101925 * w2), 6); // knee
    for (const t of [SONIC_JOINTS.defaults, SONIC_JOINTS.kp, SONIC_JOINTS.kd, SONIC_JOINTS.scale, SONIC_JOINTS.policyIndex]) expect(t).toHaveLength(29);
    expect(new Set(SONIC_JOINTS.policyIndex).size).toBe(29);
  });

  test("the policy order interleaves left, right and waist", () => {
    const p = toPolicyOrder(G1.joints.map((_, j) => j));
    expect(p.slice(0, 6)).toEqual([0, 6, 12, 1, 7, 13]); // left hip pitch, right hip pitch, waist yaw, left hip roll ...
  });
});

describe("observations", () => {
  test("gravity in the body frame, and the anchor ignores heading but not tilt", () => {
    expect(intoBody([1, 0, 0, 0], [0, 0, -1])).toEqual([0, 0, -1]);
    const yaw = [Math.cos(0.6), 0, 0, Math.sin(0.6)] as [number, number, number, number];
    anchorSix(yaw).forEach((v, k) => expect(v).toBeCloseTo([1, 0, 0, 1, 0, 0][k]!));
    const pitch = [Math.cos(0.1), 0, Math.sin(0.1), 0] as [number, number, number, number];
    expect(Math.abs(anchorSix(pitch)[4]!)).toBeGreaterThan(0.1);
  });

  test("the encoder input puts mode, reference, velocities and anchors where the g1 mode reads them", () => {
    const q = Array.from({ length: 29 }, (_, k) => k + 1);
    const e = encoderInput([{ q }], [1, 2, 3, 4, 5, 6]);
    expect(e).toHaveLength(1762);
    expect(Array.from(e.subarray(0, 4))).toEqual([0, 0, 0, 0]);
    expect(e[4]).toBe(1);
    expect(e[4 + 290 - 1]).toBe(29); // tenth frame, last joint
    expect(e[4 + 290]).toBe(0); // velocities
    expect(Array.from(e.subarray(601, 607))).toEqual([1, 2, 3, 4, 5, 6]);
    expect(e[601 + 60]).toBe(0); // the teleop and smpl parts stay zero
  });

  test("the history keeps ten ticks, oldest first, after the token", () => {
    const h = new SonicHistory();
    const s = (v: number) => ({ angularVelocity: [v, v, v], q: new Array(29).fill(v), dq: new Array(29).fill(v), gravity: [0, 0, v] });
    h.prime(s(0));
    for (let t = 1; t <= 12; t++) h.add(s(t), new Array(29).fill(-t));
    const d = h.decoderInput(new Array(64).fill(9));
    expect(d).toHaveLength(994);
    expect(d[63]).toBe(9);
    expect(d[64]).toBe(3); // oldest of the ten kept angular velocities: tick 3
    expect(d[64 + 27]).toBe(12); // newest
    expect(d[64 + 30]).toBe(3); // joint positions start
    expect(d[64 + 30 + 290 + 290]).toBe(-3); // actions start: the last action that came with tick 3
  });
});

/** A free base carrying the g1's 29 joint names, on motors or on position servos. */
function g1Like(kind: "motor" | "position"): string {
  const joints = G1.joints.map((j, i) => `<body name="b${i}" pos="0 0 ${-0.01 * i}"><joint name="${j}" axis="0 1 0"/><geom type="sphere" size="0.01" mass="0.05"/></body>`).join("");
  const acts = G1.joints.map((j) => (kind === "motor" ? `<motor name="${j}" joint="${j}" ctrlrange="-200 200"/>` : `<position name="${j}" joint="${j}" kp="50"/>`)).join("");
  return `<mujoco><worldbody><body name="pelvis" pos="0 0 1"><freejoint/><geom type="box" size="0.1 0.1 0.1" mass="5"/>${joints}</body></worldbody><actuator>${acts}</actuator></mujoco>`;
}

describe("driver", () => {
  test("ticks at 50 Hz, turns actions into targets around the defaults and torques within the limits", async () => {
    const sim = Humanoid.open(await mujoco(), { xml: g1Like("motor"), assets: new Map() });
    const seen: number[] = [];
    const ort: Ort = {
      env: { wasm: {} },
      Tensor: class {
        constructor(_t: string, public data: Float32Array) {}
      } as never,
      InferenceSession: {
        create: async () => ({
          run: async (feeds: Record<string, unknown>) => {
            const n = (feeds.obs_dict as { data: Float32Array }).data.length;
            seen.push(n);
            return n === 1762 ? { encoded_tokens: { data: new Float32Array(64) } } : { action: { data: new Float32Array(29).fill(1) } };
          },
        }),
      },
    };
    const sonic = await Sonic.load({ ort, encoder: new Uint8Array(1), decoder: new Uint8Array(1) });
    const driver = sonic.drive(sim);
    expect(await driver.advance(0.05)).toBe(2); // two 20 ms ticks, 10 ms carried
    expect(seen).toEqual([1762, 994, 1762, 994]);
    expect(sim.time).toBeCloseTo(0.04);
    for (let j = 0; j < 29; j++) expect(Math.abs(sim.targets[j]!)).toBeLessThanOrEqual(SONIC_JOINTS.effort[j]! + 1e-9);
    expect(driver.inferenceMs).toBeGreaterThanOrEqual(0);
    expect(driver.pace.share).toBe(1);
    // a frame of 0.3 s on the 10 ms carried runs the 0.1 s the carry holds and drops the other 0.21 s
    const before = sim.time;
    await driver.advance(0.3);
    expect(sim.time - before).toBeCloseTo(0.1, 6);
    expect(driver.pace.lost).toBeCloseTo(0.21, 9);
    const k = Math.exp(-0.3 / driver.pace.window); // the 0.05 s asked before, weighed down
    expect(driver.pace.share).toBeCloseTo((0.05 * k + 0.09) / (0.05 * k + 0.3), 9);
    // the same frame with at most 0.05 s added: two ticks run, 10 ms carried, the other 0.25 s dropped
    const mid = sim.time;
    expect(await driver.advance(0.3, 0.05)).toBe(2);
    expect(sim.time - mid).toBeCloseTo(0.04, 6);
    expect(driver.pace.lost).toBeCloseTo(0.46, 9);
    expect(driver.pace.share).toBeCloseTo(((0.05 * k + 0.09) * k + 0.05) / ((0.05 * k + 0.3) * k + 0.3), 9);
    // a most that is not a number counts as the default
    expect(await driver.advance(0.03, Number.NaN)).toBe(2);
    expect(driver.pace.lost).toBeCloseTo(0.46, 9);
    sim.dispose();
  });

  test("a robot without the g1's joints, or with them on position actuators, is refused", async () => {
    const mj = await mujoco();
    const xml = `<mujoco><worldbody><body><freejoint/><geom type="sphere" size="0.1"/></body></worldbody></mujoco>`;
    const fake = { env: { wasm: {} }, Tensor: class {} as never, InferenceSession: { create: async () => ({ run: async () => ({}) }) } } as Ort;
    const sonic = await Sonic.load({ ort: fake, encoder: new Uint8Array(1), decoder: new Uint8Array(1) });
    expect(() => sonic.drive(Humanoid.open(mj, { xml, assets: new Map() }))).toThrow(/no joint left_hip_pitch_joint/);
    expect(() => sonic.drive(Humanoid.open(mj, { xml: g1Like("position"), assets: new Map() }))).toThrow(/servo actuator, not a motor/);
  });

  test("a reset or a dispose while a tick awaits inference drops that tick's result", async () => {
    const gates: (() => void)[] = [];
    const ort: Ort = {
      env: { wasm: {} },
      Tensor: class {
        constructor(_t: string, public data: Float32Array) {}
      } as never,
      InferenceSession: {
        create: async () => ({
          run: async (feeds: Record<string, unknown>) => {
            const n = (feeds.obs_dict as { data: Float32Array }).data.length;
            if (n === 994) await new Promise<void>((go) => gates.push(go));
            return n === 1762 ? { encoded_tokens: { data: new Float32Array(64) } } : { action: { data: new Float32Array(29).fill(1) } };
          },
        }),
      },
    };
    const sonic = await Sonic.load({ ort, encoder: new Uint8Array(1), decoder: new Uint8Array(1) });
    const sim = Humanoid.open(await mujoco(), { xml: g1Like("motor"), assets: new Map() });
    const driver = sonic.drive(sim);
    const run = driver.advance(0.02);
    await new Promise((r) => setTimeout(r, 0));
    // time given while the tick runs is kept, not dropped
    expect(await driver.advance(0.02)).toBe(0);
    expect(driver.pace.lost).toBe(0);
    // over the carry while the tick runs: 0.04 s held, 0.1 s more, so 0.04 s dropped
    expect(await driver.advance(0.1)).toBe(0);
    expect(driver.pace.lost).toBeCloseTo(0.04, 9);
    driver.reset();
    gates.shift()!();
    await run;
    expect(sim.time).toBe(0); // the stale tick stepped nothing
    const again = driver.advance(0.02);
    await new Promise((r) => setTimeout(r, 0));
    sim.dispose();
    gates.shift()!();
    await expect(again).resolves.toBeGreaterThanOrEqual(0);
    expect(await driver.advance(0.02)).toBe(0);
  });
});

describe("motions", () => {
  const D = SONIC_JOINTS.defaults;
  const at = (n: string) => (G1.joints as readonly string[]).indexOf(n);

  test("squat and wave start at the standing angles, move only their own joints, and stay continuous", () => {
    for (const m of [squat(), wave(), wave({ side: "left" })]) {
      expect(m(0)).toEqual(D.slice());
      for (let t = 0; t < 6; t += 0.01) for (const [k, v] of m(t + 0.01).entries()) expect(Math.abs(v - m(t)[k]!)).toBeLessThan(0.04);
    }
    const sq = squat({ period: 2, depth: 0.5 });
    const knee = at("left_knee_joint");
    expect(sq(1)[knee]).toBeCloseTo(D[knee]! + 0.5 * (1.3 - D[knee]!), 9); // half way down at the bottom of the swing
    expect(sq(2)[knee]).toBeCloseTo(D[knee]!, 9);
    const moved = (m: (t: number) => number[]) => G1.joints.filter((_, j) => [0.4, 1.3, 2.9].some((t) => Math.abs(m(t)[j]! - D[j]!) > 1e-9));
    expect(moved(squat()).sort()).toEqual(["left_ankle_pitch_joint", "left_hip_pitch_joint", "left_knee_joint", "right_ankle_pitch_joint", "right_hip_pitch_joint", "right_knee_joint"]);
    expect(moved(wave())).toEqual(["right_shoulder_roll_joint", "right_shoulder_yaw_joint", "right_elbow_joint"]);
    // left mirrors roll and yaw
    expect(wave({ side: "left" })(2)[at("left_shoulder_roll_joint")]).toBeCloseTo(1.3, 9);
    expect(wave()(2)[at("right_shoulder_roll_joint")]).toBeCloseTo(-1.3, 9);
  });

  test("reference frames are 0.1 s apart in policy order, with velocities by difference", () => {
    const m = (t: number) => G1.joints.map((_, j) => j * t); // joint j moves at j rad/s
    const frames = referenceFrames(m, 0.3);
    expect(frames).toHaveLength(10);
    frames.forEach((f, i) => {
      expect(f.q).toEqual(toPolicyOrder(m(0.3 + 0.1 * i)));
      f.dq.forEach((v, k) => expect(v).toBeCloseTo(toPolicyOrder(G1.joints.map((_, j) => j))[k]!, 6));
    });
    // at 0 the difference is one sided: for t squared it reads (0.01^2 - 0) / 0.01, where a central one would read 0
    const sq = (t: number) => G1.joints.map(() => t * t);
    referenceFrames(sq, 0)[0]!.dq.forEach((v) => expect(v).toBeCloseTo(0.01, 9));
  });

  test("a playing motion feeds the encoder its next second and advances one tick a tick; setting the reference or stop ends it", async () => {
    const sim = Humanoid.open(await mujoco(), { xml: g1Like("motor"), assets: new Map() });
    const inputs: Float32Array[] = [];
    const ort: Ort = {
      env: { wasm: {} },
      Tensor: class {
        constructor(_t: string, public data: Float32Array) {}
      } as never,
      InferenceSession: {
        create: async () => ({
          run: async (feeds: Record<string, unknown>) => {
            const d = (feeds.obs_dict as { data: Float32Array }).data;
            if (d.length === 1762) inputs.push(d.slice());
            return d.length === 1762 ? { encoded_tokens: { data: new Float32Array(64) } } : { action: { data: new Float32Array(29) } };
          },
        }),
      },
    };
    const driver = (await Sonic.load({ ort, encoder: new Uint8Array(1), decoder: new Uint8Array(1) })).drive(sim);
    const m = squat({ period: 2 });
    driver.play(m);
    expect(driver.playing).toBe(true);
    await driver.advance(0.06); // three ticks
    expect(driver.motionTime).toBeCloseTo(0.06, 9);
    // the third tick read frames at 0.04, 0.14, ... 0.94 s
    const want = referenceFrames(m, 0.04);
    const e = inputs[2]!;
    for (let f = 0; f < 10; f++) for (let k = 0; k < 29; k++) {
      expect(e[4 + f * 29 + k]).toBeCloseTo(want[f]!.q[k]!, 5);
      expect(e[4 + 290 + f * 29 + k]).toBeCloseTo(want[f]!.dq[k]!, 4);
    }
    expect(driver.reference).toEqual(m(0.06));
    driver.stop();
    expect(driver.playing).toBe(false);
    expect(driver.reference).toEqual(m(0.06)); // held where it was
    driver.play(m);
    driver.reference = SONIC_JOINTS.defaults.slice();
    expect(driver.playing).toBe(false);
    await driver.advance(0.02);
    const still = inputs.at(-1)!;
    for (let f = 0; f < 10; f++) for (let k = 0; k < 29; k++) expect(still[4 + f * 29 + k]).toBeCloseTo(toPolicyOrder(SONIC_JOINTS.defaults)[k]!, 5);
    sim.dispose();
  });
});

describe("motions across an awaited tick", () => {
  /** A stand in runtime whose encoder waits until released. */
  async function gated() {
    const sim = Humanoid.open(await mujoco(), { xml: g1Like("motor"), assets: new Map() });
    let open: (() => void) | null = null;
    const ort: Ort = {
      env: { wasm: {} },
      Tensor: class {
        constructor(_t: string, public data: Float32Array) {}
      } as never,
      InferenceSession: {
        create: async () => ({
          run: async (feeds: Record<string, unknown>) => {
            const d = (feeds.obs_dict as { data: Float32Array }).data;
            if (d.length === 1762) await new Promise<void>((r) => (open = r));
            return d.length === 1762 ? { encoded_tokens: { data: new Float32Array(64) } } : { action: { data: new Float32Array(29) } };
          },
        }),
      },
    };
    const driver = (await Sonic.load({ ort, encoder: new Uint8Array(1), decoder: new Uint8Array(1) })).drive(sim);
    const release = async () => {
      while (!open) await new Promise((r) => setTimeout(r, 1));
      const o = open as () => void;
      open = null;
      o();
    };
    return { sim, driver, release };
  }

  test("play again, with the same motion, while a tick awaits: the new clock starts at 0", async () => {
    const { sim, driver, release } = await gated();
    const m = squat();
    driver.play(m);
    const t = driver.advance(0.02);
    await new Promise((r) => setTimeout(r, 5));
    driver.play(m);
    await release();
    await t;
    expect(driver.motionTime).toBe(0);
    sim.dispose();
  });

  test("stop while a tick awaits holds the pose at the clock then; the clock does not move it", async () => {
    const { sim, driver, release } = await gated();
    const m = squat();
    driver.play(m);
    const first = driver.advance(0.02);
    await release();
    await first;
    const t = driver.advance(0.02);
    await new Promise((r) => setTimeout(r, 5));
    driver.stop();
    await release();
    await t;
    expect(driver.playing).toBe(false);
    expect(driver.reference).toEqual(m(0.02));
    sim.dispose();
  });

  test("reset ends a playing motion, back to the standing angles; a still reference is kept", async () => {
    const { sim, driver } = await gated();
    driver.play(wave());
    driver.reset();
    expect(driver.playing).toBe(false);
    expect(driver.reference).toEqual(SONIC_JOINTS.defaults.slice());
    const pose = SONIC_JOINTS.defaults.map((v) => v + 0.1);
    driver.reference = pose;
    driver.reset();
    expect(driver.reference).toEqual(pose);
    sim.dispose();
  });

  test("a period or rate that is not positive is refused, and the swing stays inside the elbow's range", () => {
    expect(() => squat({ period: 0 })).toThrow(/period must be a positive/);
    expect(() => wave({ hz: Number.NaN })).toThrow(/hz must be a positive/);
    const elbow = (G1.joints as readonly string[]).indexOf("right_elbow_joint");
    const m = wave({ swing: 5 });
    for (let t = 0; t < 3; t += 0.01) expect(m(t)[elbow]).toBeGreaterThanOrEqual(-1.0472);
  });
});
