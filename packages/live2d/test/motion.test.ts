import { describe, expect, test } from "vitest";
import { blendExpression, curveValue, ease, parseExpression, parseMotion, sampleMotion } from "@hackbuild/live2d";

describe("motions and expressions", () => {
  // points (0, 0); linear to (1, 10); bezier to (2, 20); stepped to (3, 30); inverse stepped to (4, 40)
  const motion = parseMotion({
    Meta: { Duration: 4, Loop: false, FadeInTime: 0.5, FadeOutTime: 0.5, AreBeziersRestricted: true },
    Curves: [
      { Target: "Parameter", Id: "P", Segments: [0, 0, 0, 1, 10, 1, 1.33, 13.3, 1.66, 16.6, 2, 20, 2, 3, 30, 3, 4, 40] },
      { Target: "PartOpacity", Id: "PartArmA", Segments: [0, 1, 0, 4, 1] },
      { Target: "Model", Id: "EyeBlink", Segments: [0, 1, 0, 4, 0] },
    ],
  });

  test("each segment type evaluates as the format describes", () => {
    const c = motion.curves[0]!;
    expect(curveValue(c, -1)).toBe(0);
    expect(curveValue(c, 0.5)).toBeCloseTo(5);
    expect(curveValue(c, 1.5, true)).toBeCloseTo(15, 0);
    expect(curveValue(c, 2.5)).toBe(20); // stepped holds the start until the end
    expect(curveValue(c, 3)).toBe(30);
    expect(curveValue(c, 3.2)).toBe(40); // inverse stepped jumps to the end
    expect(curveValue(c, 9)).toBe(40);
  });

  test("a free bezier solves time on its control points", () => {
    const m = parseMotion({ Curves: [{ Id: "Q", Segments: [0, 0, 1, 0.9, 0, 1, 0, 1, 1] }] });
    // controls pull time late: at t 0.5 the curve is still near its start, below a straight line
    expect(curveValue(m.curves[0]!, 0.5)).toBeLessThan(0.5);
  });

  test("fades in and out on the half cosine, and targets split by kind", () => {
    expect(ease(0.5)).toBeCloseTo(0.5);
    const early = sampleMotion(motion, 0.25);
    expect(early.params.get("P")!.weight).toBeCloseTo(0.5);
    expect(sampleMotion(motion, 1).params.get("P")!.weight).toBe(1);
    expect(sampleMotion(motion, 3.75, 1, 3.5).params.get("P")!.weight).toBeCloseTo(0.5);
    expect(early.parts.get("PartArmA")).toBe(1);
    expect(early.groups.get("EyeBlink")).toBeCloseTo(0.94, 1);
  });

  test("a looping motion wraps", () => {
    const m = parseMotion({ Meta: { Duration: 2, Loop: true }, Curves: [{ Id: "L", Segments: [0, 0, 0, 2, 2] }] });
    expect(sampleMotion(m, 3).params.get("L")!.value).toBeCloseTo(1);
  });

  test("expressions add, multiply and overwrite with their weight", () => {
    const e = parseExpression({ FadeInTime: 0.2, Parameters: [{ Id: "A", Value: 1 }, { Id: "B", Value: 2, Blend: "Multiply" }, { Id: "C", Value: 5, Blend: "Overwrite" }] });
    expect(e.fadeIn).toBe(0.2);
    expect(blendExpression(0.5, e.params[0]!, 0.5)).toBeCloseTo(1);
    expect(blendExpression(3, e.params[1]!, 1)).toBeCloseTo(6);
    expect(blendExpression(1, e.params[2]!, 0.5)).toBeCloseTo(3);
  });
});
