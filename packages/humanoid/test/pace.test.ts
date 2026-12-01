import { describe, expect, test } from "vitest";
import { Pace } from "@hackbuild/humanoid";

describe("Pace", () => {
  test("a loop that runs all it is asked runs at real time", () => {
    const p = new Pace();
    expect(p.share).toBe(1);
    for (let i = 0; i < 100; i++) p.add(1 / 60, 0);
    expect(p.share).toBe(1);
    expect(p.lost).toBe(0);
  });

  test("a loop that drops a fifth of each frame runs at 0.8, and the dropped time adds up", () => {
    const p = new Pace();
    for (let i = 0; i < 300; i++) p.add(0.05, 0.01);
    expect(p.share).toBeCloseTo(0.8, 9);
    expect(p.lost).toBeCloseTo(3, 9);
  });

  test("the share follows the last window: a slow spell long past no longer counts", () => {
    const p = new Pace(2);
    for (let i = 0; i < 60; i++) p.add(0.05, 0.05); // 3 s dropped whole
    expect(p.share).toBeLessThan(0.01);
    for (let i = 0; i < 400; i++) p.add(0.05, 0); // 20 s at real time
    expect(p.share).toBeGreaterThan(0.99);
  });

  test("odd input is clamped and a reset starts over", () => {
    const p = new Pace();
    p.add(0.1, 5);
    p.add(-1, 1);
    p.add(Number.NaN, 0);
    expect(p.lost).toBeCloseTo(0.1, 12);
    expect(p.share).toBe(0);
    p.reset();
    expect([p.share, p.lost]).toEqual([1, 0]);
    expect(() => new Pace(0)).toThrow(/window/);
  });
});
