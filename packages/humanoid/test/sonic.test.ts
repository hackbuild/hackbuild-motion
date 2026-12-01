import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, test } from "vitest";
import { G1, Humanoid, loadMujoco } from "@hackbuild/humanoid";
import { SONIC_JOINTS, SonicHistory, Sonic, anchorSix, encoderInput, intoBody, toPolicyOrder, type Ort } from "@hackbuild/humanoid/sonic";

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
