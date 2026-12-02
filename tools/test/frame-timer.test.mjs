// The demo pages' frame timer: the live readout's rate follows the last 2 s of frames, while the
// stats the checks record keep the longer window (a device that slows shows in the readout at once).
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.location ??= { search: "" };
const { FrameTimer } = await import("../../examples/shared/ui.ts");

test("the recent rate follows the last 2 s; the median keeps the long window", () => {
  const t = new FrameTimer();
  let now = 0;
  const run = (ms, count) => { for (let i = 0; i < count; i++) (now += ms, t.tick(now)); };
  t.tick(now);
  run(1000 / 60, 600); // 10 s at 60
  assert.ok(Math.abs(t.recentFps() - 60) < 0.5);
  run(1000 / 13, 26); // 2 s at 13
  assert.ok(Math.abs(t.recentFps() - 13) < 0.5, `recent ${t.recentFps()}`);
  assert.ok(t.stats().fpsP50 > 59, "the median still reads the long window");
  assert.equal(new FrameTimer().recentFps(), 0);
});

test("a tab back from the background reads its frame rate, not the gap", () => {
  const t = new FrameTimer();
  let now = 0;
  t.tick(now);
  for (let i = 0; i < 300; i++) (now += 1000 / 60, t.tick(now));
  now += 30000; // hidden for 30 s: no frames
  t.tick(now);
  for (let i = 0; i < 3; i++) (now += 1000 / 60, t.tick(now));
  assert.ok(Math.abs(t.recentFps() - 60) < 0.5, `recent ${t.recentFps()}`);
});
