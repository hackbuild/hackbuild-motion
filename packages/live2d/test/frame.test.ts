import { describe, expect, test } from "vitest";
import { Blinker, ExpressionPlayer, Gaze, MotionPlayer, Params, PoseGroups, breathAt, fitMatrix, type CoreParameters, type MotionRef } from "@hackbuild/live2d";

function params(ids: string[], def = 0, lo = -10, hi = 10): CoreParameters {
  const n = ids.length;
  return { count: n, ids, values: new Float32Array(n), defaultValues: new Float32Array(n).fill(def), minimumValues: new Float32Array(n).fill(lo), maximumValues: new Float32Array(n).fill(hi) };
}

const flat = (id: string, v: number, duration: number, loop = false, fade = 0.5) => ({ Meta: { Duration: duration, Loop: loop, FadeInTime: fade, FadeOutTime: fade }, Curves: [{ Target: "Parameter", Id: id, Segments: [0, v, 0, duration, v] }] });
const ref = (group: string, json: unknown, index = 0): MotionRef => ({ group, index, file: `${group}${index}.motion3.json`, json });

describe("params", () => {
  test("a frame resets, layers, holds and clamps", () => {
    const p = params(["A", "B", "C"], 1, 0, 5);
    const P = new Params(p);
    P.reset();
    P.mix("A", 3, 0.5);
    P.add("B", 10);
    P.scale("C", 0);
    P.blend("A", { value: 2, blend: "Multiply" }, 1);
    P.add("nope", 1);
    P.hold("C", 4);
    P.finish();
    expect([...p.values]).toEqual([4, 5, 4]);
    P.hold("C", null);
    P.reset();
    P.finish();
    expect([...p.values]).toEqual([1, 1, 1]);
    expect(P.get("nope")).toBeNaN();
  });
});

describe("players", () => {
  test("a new motion crosses with the one before, and an idle follows a motion's end", () => {
    const m = new MotionPlayer([ref("Idle", flat("P", 1, 4, true)), ref("Tap", flat("P", 9, 2))], () => 0);
    expect(m.idle).toBe("Idle");
    expect(m.counts).toEqual({ Idle: 1, Tap: 1 });
    expect(m.step(0)).toHaveLength(1); // the idle starts on its own
    m.play("Tap", 1);
    const cross = m.step(1.25);
    expect(cross).toHaveLength(2); // the idle fades out under the tap
    expect(cross[0]!.params.get("P")!.weight).toBeCloseTo(0.5);
    expect(cross[1]!.params.get("P")!.weight).toBeCloseTo(0.5);
    m.step(2.6); // the tap begins its fade out at 1.5 s in, and an idle starts under it
    expect(m.playing.motion!.loop).toBe(true);
    expect(m.playing.fading).toBe(1);
    m.step(3.2);
    expect(m.playing.fading).toBe(0);
    expect(m.play("Nope", 4)).toBe(false);
  });

  test("without autoplay nothing starts on its own", () => {
    const m = new MotionPlayer([ref("Idle", flat("P", 1, 4, true))], () => 0, false);
    expect(m.step(0)).toEqual([]);
  });

  test("expressions fade in, and every one replaced fades out", () => {
    const e = new ExpressionPlayer([{ name: "a", json: { FadeInTime: 1, FadeOutTime: 1, Parameters: [] } }, { name: "b", json: { FadeInTime: 1, FadeOutTime: 1, Parameters: [] } }]);
    expect(e.names).toEqual(["a", "b"]);
    expect(e.set("c", 0)).toBe(false);
    e.set("a", 0);
    expect(e.step(0.5)[0]!.weight).toBeCloseTo(0.5);
    e.set("b", 1);
    e.set(null, 1.5);
    const w = e.step(1.5).map((x) => x.weight);
    expect(w).toHaveLength(2); // a and b both fading out
    expect(w[0]).toBeCloseTo(0.5);
    expect(e.step(3)).toEqual([]);
  });

  test("a pose shows one part per group, and a raised part takes over", () => {
    const pose = new PoseGroups({ Groups: [[{ Id: "ArmA" }, { Id: "ArmB" }], [{ Id: "Lone" }]] }, ["ArmA", "ArmB", "Lone"]);
    expect(pose.count).toBe(1);
    const op = new Float32Array([0.3, 0.3, 0.3]);
    pose.apply(op);
    expect([...op]).toEqual([1, 0, 0.30000001192092896]);
    pose.raise(1, 0.4);
    pose.apply(op);
    expect(op[0]).toBe(1);
    pose.raise(1, 0.9);
    pose.apply(op);
    expect([...op.slice(0, 2)]).toEqual([0, 1]);
  });
});

describe("idle", () => {
  test("the blink closes and opens within 0.3 s, then waits", () => {
    const b = new Blinker(() => 0, 0); // first blink at 2 s
    expect(b.open(1)).toBe(1);
    expect(b.open(2)).toBe(1);
    expect(b.open(2.05)).toBeCloseTo(0.5);
    expect(b.open(2.12)).toBe(0);
    expect(b.open(2.4)).toBe(1);
    expect(b.open(3)).toBe(1);
  });

  test("the gaze eases toward its point and clamps it", () => {
    const g = new Gaze();
    g.to(3, 0);
    const first = new Map(g.step(1 / 60));
    expect(first.get("ParamAngleX")!).toBeGreaterThan(0);
    expect(first.get("ParamAngleX")!).toBeLessThan(30);
    for (let i = 0; i < 120; i++) g.step(1 / 60);
    expect(new Map(g.step(1 / 60)).get("ParamAngleX")).toBeCloseTo(30, 1);
  });

  test("the breath sways around its offsets", () => {
    const at0 = new Map(breathAt(0));
    expect(at0.get("ParamAngleX")).toBe(0);
    expect(at0.get("ParamBreath")).toBeCloseTo(0.25);
  });
});

describe("view", () => {
  test("the fit keeps the aspect and the margin", () => {
    const m = fitMatrix({ minX: -1, minY: -2, maxX: 1, maxY: 2 }, 400, 400, 0);
    expect(m[4]).toBeCloseTo(0.5); // the 4 unit tall box fills the 2 clip units
    expect(m[0]).toBeCloseTo(0.5);
    const wide = fitMatrix({ minX: -1, minY: -2, maxX: 1, maxY: 2 }, 800, 400, 0);
    expect(wide[0]).toBeCloseTo(0.25);
  });
});
