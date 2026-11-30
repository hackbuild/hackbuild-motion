import { describe, expect, test } from "vitest";
import { Physics, normalizePhysicsInput, type PhysicsParams } from "@hackbuild/live2d";

/** One chain like a lock of hair: a root and one particle 8 units below it, driven by the head's x turn and z tilt. */
const HAIR = {
  PhysicsSettings: [
    {
      Input: [
        { Source: { Target: "Parameter", Id: "AngleX" }, Weight: 60, Type: "X", Reflect: false },
        { Source: { Target: "Parameter", Id: "AngleZ" }, Weight: 60, Type: "Angle", Reflect: false },
      ],
      Output: [{ Destination: { Target: "Parameter", Id: "Hair" }, VertexIndex: 1, Scale: 1.8, Weight: 100, Type: "Angle", Reflect: false }],
      Vertices: [
        { Position: { X: 0, Y: 0 }, Mobility: 1, Delay: 1, Acceleration: 1, Radius: 0 },
        { Position: { X: 0, Y: 8 }, Mobility: 0.95, Delay: 0.8, Acceleration: 1.5, Radius: 8 },
      ],
      Normalization: { Position: { Minimum: -10, Default: 0, Maximum: 10 }, Angle: { Minimum: -10, Default: 0, Maximum: 10 } },
    },
  ],
};

function params(values: Record<string, number>): PhysicsParams & { v: Record<string, number> } {
  const ranges: Record<string, { min: number; max: number; def: number }> = { AngleX: { min: -30, max: 30, def: 0 }, AngleZ: { min: -30, max: 30, def: 0 }, Hair: { min: -1, max: 1, def: 0 } };
  const v: Record<string, number> = { Hair: 0, AngleX: 0, AngleZ: 0, ...values };
  return { v, range: (id) => ranges[id] ?? null, get: (id) => v[id] ?? 0, mix: (id, x, w) => { v[id] = (v[id] ?? 0) * (1 - w) + x * w; } };
}

const run = (ph: Physics, P: ReturnType<typeof params>, seconds: number) => {
  const out: number[] = [];
  for (let i = 0; i < seconds * 60; i++) { P.v.Hair = 0; ph.update(1 / 60, P); out.push(P.v.Hair); }
  return out;
};

describe("physics", () => {
  test("inputs map from the parameter's range onto the setting's, each side of the default on its own", () => {
    const to = { min: -10, def: 0, max: 10 };
    expect(normalizePhysicsInput(30, { min: -30, def: 0, max: 30 }, to)).toBe(10);
    expect(normalizePhysicsInput(-15, { min: -30, def: 0, max: 30 }, to)).toBe(-5);
    expect(normalizePhysicsInput(0.75, { min: 0, def: 0.5, max: 1 }, to)).toBe(5);
    expect(normalizePhysicsInput(99, { min: -30, def: 0, max: 30 }, to)).toBe(10);
  });

  test("a still head leaves the chain at rest and the output at 0", () => {
    const ph = new Physics(HAIR);
    expect(ph.count).toBe(1);
    expect(Math.max(...run(ph, params({}), 2).map(Math.abs))).toBeLessThan(1e-9);
  });

  test("a head turn swings the hair, which settles back to 0", () => {
    const ph = new Physics(HAIR);
    const P = params({});
    run(ph, P, 0.5);
    P.v.AngleX = 30;
    const out = run(ph, P, 4);
    expect(Math.max(...out.slice(0, 60).map(Math.abs))).toBeGreaterThan(0.3);
    expect(Math.abs(out[out.length - 1]!)).toBeLessThan(0.02);
    // it overshoots: the swing changes sign before it settles
    expect(out.some((x) => x > 0.05) && out.some((x) => x < -0.05)).toBe(true);
  });

  test("a held tilt settles at a steady angle against the head, and Reflect flips the sign", () => {
    const tilt = (reflect: boolean) => {
      const j = structuredClone(HAIR);
      j.PhysicsSettings[0]!.Input[1]!.Reflect = reflect;
      const ph = new Physics(j);
      const P = params({ AngleZ: 30 });
      const out = run(ph, P, 6);
      return out[out.length - 1]!;
    };
    // 30 of 30 degrees maps to 10, at weight 0.6: 6 degrees, 0.105 rad, times scale 1.8 (computed)
    expect(tilt(false)).toBeCloseTo(0.188, 2);
    expect(tilt(true)).toBeCloseTo(-0.188, 2);
  });

  test("a file with no chains, or none at all, does nothing", () => {
    expect(new Physics(null).count).toBe(0);
    expect(new Physics({ PhysicsSettings: [{ Vertices: [{ Position: { X: 0, Y: 0 } }] }] }).count).toBe(0);
  });
});
