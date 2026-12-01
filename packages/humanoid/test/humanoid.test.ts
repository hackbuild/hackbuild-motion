import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, test } from "vitest";
import { G1, Humanoid, HumanoidError, filesFrom, loadMujoco, referencedFiles } from "@hackbuild/humanoid";
import { HumanoidView } from "@hackbuild/humanoid/three";

const require = createRequire(import.meta.url);
const mujoco = () =>
  loadMujoco({
    factory: async (o) => (await import("@mujoco/mujoco")).default(o),
    wasm: readFileSync(require.resolve("@mujoco/mujoco/mujoco.wasm")),
  });

/** A binary STL tetrahedron, made here so no fixture ships. */
function tetra(): Uint8Array {
  const tris = [[[0, 0, 0], [0.1, 0, 0], [0, 0.1, 0]], [[0, 0, 0], [0, 0, 0.1], [0.1, 0, 0]], [[0, 0, 0], [0, 0.1, 0], [0, 0, 0.1]], [[0.1, 0, 0], [0, 0, 0.1], [0, 0.1, 0]]];
  const b = new DataView(new ArrayBuffer(84 + tris.length * 50));
  b.setUint32(80, tris.length, true);
  tris.forEach((t, i) => t.forEach((v, k) => v.forEach((c, j) => b.setFloat32(84 + i * 50 + 12 + k * 12 + j * 4, c, true))));
  return new Uint8Array(b.buffer);
}

// a scene that includes a robot file, like the menagerie: a free body, a mesh, one hinge on a position actuator, a keyframe
const ROBOT = `<mujoco><compiler angle="radian" meshdir="parts"/><asset><mesh file="tip.stl"/></asset>
<worldbody><body name="base" pos="0 0 1"><freejoint name="root"/><geom type="box" size="0.1 0.1 0.1" mass="2"/>
<body name="arm"><joint name="elbow" axis="0 1 0" range="-2 2"/><geom type="capsule" fromto="0 0 0 0.4 0 0" size="0.03" mass="0.5"/><geom type="mesh" mesh="tip" group="2" contype="0" conaffinity="0"/><geom type="box" size="0.02 0.02 0.02" group="3"/></body></body></worldbody>
<actuator><position name="elbow" joint="elbow" kp="60" dampratio="1"/></actuator>
<keyframe><key name="lifted" qpos="0 0 2 1 0 0 0 0.5" ctrl="0.5"/></keyframe></mujoco>`;
const SCENE = `<mujoco><include file="robot.xml"/><worldbody><geom name="floor" type="plane" size="0 0 0.05"/></worldbody></mujoco>`;
const files = () => ({ xml: SCENE, assets: new Map([["robot.xml", new TextEncoder().encode(ROBOT)], ["parts/tip.stl", tetra()]]) });

describe("files", () => {
  test("an mjcf's references join onto its compiler's directories, includes apart", () => {
    expect(referencedFiles(SCENE)).toEqual({ includes: ["robot.xml"], files: [] });
    expect(referencedFiles(ROBOT)).toEqual({ includes: [], files: ["parts/tip.stl"] });
    expect(referencedFiles(`<mujoco><compiler assetdir="a" texturedir="t"/><asset><texture name="x" file="w.png"/><mesh file="m.obj"/><texture builtin="checker"/></asset></mujoco>`).files).toEqual(["t/w.png", "a/m.obj"]);
  });

  test("dropped files find the main mjcf, its include and its mesh, and list what is missing", async () => {
    const f = (path: string, body: string | Uint8Array) => Object.assign(new File([body as BlobPart], path.split("/").pop()!), { webkitRelativePath: path });
    const got = await filesFrom([f("bot/scene.xml", SCENE), f("bot/robot.xml", ROBOT), f("bot/readme.md", "x")]);
    expect(got.xml).toBe(SCENE);
    expect([...got.assets.keys()]).toEqual(["robot.xml"]);
    expect(got.missing).toEqual(["parts/tip.stl"]);
    await expect(filesFrom([f("x/readme.md", "x")])).rejects.toThrow(HumanoidError);
  });
});

describe("sim", () => {
  test("compiles through the virtual files, names its parts and falls under gravity", async () => {
    const sim = Humanoid.open(await mujoco(), files());
    expect(sim.joints).toEqual(["root", "elbow"]);
    expect(sim.actuated).toEqual(["elbow"]);
    expect(sim.bodies).toEqual(["world", "base", "arm"]);
    expect(sim.keyframes).toEqual(["lifted"]);
    expect(sim.rootBody).toBe("base");
    expect(sim.timestep).toBeCloseTo(0.002);
    const z0 = sim.pose("base")!.pos[2];
    // frames of uneven length still step at the model's timestep
    let steps = 0;
    for (const dt of [0.016, 0.033, 0.05, 0.4]) steps += sim.step(dt);
    expect(steps).toBe(Math.floor((0.016 + 0.033 + 0.05 + 0.1) / 0.002 + 1e-9));
    expect(sim.pose("base")!.pos[2]).toBeLessThan(z0);
    sim.dispose();
  });

  test("a keyframe sets the pose and controls, and the actuator holds its target", async () => {
    const sim = Humanoid.open(await mujoco(), files());
    sim.reset("lifted");
    expect(sim.pose("base")!.pos[2]).toBeCloseTo(2);
    expect(sim.targets[0]).toBeCloseTo(0.5);
    expect(sim.joint("elbow")!.q).toBeCloseTo(0.5);
    sim.targets[0] = 1.2;
    for (let i = 0; i < 60; i++) sim.step(1 / 60);
    expect(Math.abs(sim.joint("elbow")!.q - 1.2)).toBeLessThan(0.15);
    // a ramp eases the target over simulated time, halfway at half time on its smoothstep
    sim.moveTo({ elbow: 0.2 }, 0.4);
    expect(sim.moving).toBe(true);
    for (let i = 0; i < 10; i++) sim.step(0.02); // one call runs at most 0.1 s
    expect(sim.targets[0]).toBeCloseTo(0.7, 1);
    for (let i = 0; i < 15; i++) sim.step(0.02);
    expect(sim.targets[0]).toBeCloseTo(0.2);
    expect(sim.moving).toBe(false);
    expect(() => sim.moveTo({ knee: 1 })).toThrow(/no actuator drives knee/);
    sim.hold();
    expect(sim.targets[0]).toBeCloseTo(sim.joint("elbow")!.q);
    expect(() => sim.reset("nope")).toThrow(/no keyframe nope/);
    const x0 = sim.pose("base")!.pos[0];
    expect(sim.push(2, 0)).toBe(true);
    sim.step(0.05);
    expect(sim.pose("base")!.pos[0] - x0).toBeGreaterThan(0.01); // it slides on the floor against friction
    expect(sim.pose("nope")).toBeNull();
    sim.dispose();
    expect(sim.step(1)).toBe(0);
  });

  test("a model mujoco cannot compile is an error that names the missing files", async () => {
    const f = files();
    f.assets.delete("parts/tip.stl");
    await expect((async () => Humanoid.open(await mujoco(), { ...f, missing: ["parts/tip.stl"] }))()).rejects.toThrow(/could not compile.*parts\/tip\.stl/);
  });
});

describe("review fixes", () => {
  test("parts without names get their kind and index; a tendon actuator drives no joint and hold skips it", async () => {
    const xml = `<mujoco><worldbody><body pos="0 0 1"><freejoint/><geom type="sphere" size="0.1"/>
<body name="arm"><joint name="elbow" axis="0 1 0"/><geom type="capsule" fromto="0 0 0 0.3 0 0" size="0.02"/></body></body></worldbody>
<tendon><fixed name="t"><joint joint="elbow" coef="1"/></fixed></tendon>
<actuator><position tendon="t" kp="10"/><position joint="elbow" kp="10"/></actuator></mujoco>`;
    const sim = Humanoid.open(await mujoco(), { xml, assets: new Map() });
    expect(sim.bodies).toEqual(["world", "body 1", "arm"]);
    expect(sim.joints).toEqual(["joint 0", "elbow"]);
    expect(sim.rootBody).toBe("body 1");
    expect(sim.actuated).toEqual(["", "elbow"]);
    sim.targets[0] = 0.3;
    sim.hold();
    expect(sim.targets[0]).toBe(0.3);
    // an ease moves only the targets it names; a controller in run() has the last word
    sim.moveTo({ elbow: 1 }, 0.5);
    for (let i = 0; i < 10; i++) sim.step(0.02);
    expect(sim.targets[0]).toBe(0.3);
    expect(sim.targets[1]).toBeGreaterThan(0.1);
    sim.run(1, (s) => (s.targets[1] = -1));
    expect(sim.targets[1]).toBe(-1);
    // a NaN frame adds nothing and does not freeze the clock
    expect(sim.step(Number.NaN)).toBe(0);
    expect(sim.step(0.02)).toBe(10);
    sim.dispose();
    expect(sim.disposed).toBe(true);
    sim.forward();
  });

  test("references in single quotes and cube faces count, commented out tags do not", () => {
    const xml = `<mujoco><compiler meshdir='m'/><!-- <compiler meshdir="wrong"/> <mesh file="gone.stl"/> -->
<asset><mesh file='a.stl'/><texture type="cube" fileright="r.png" fileleft='l.png'/></asset></mujoco>`;
    expect(referencedFiles(xml).files).toEqual(["m/a.stl", "r.png", "l.png"]);
  });

  test("a folder whose mesh directory climbs out with .. still finds its meshes", async () => {
    const f = (path: string, body: string | Uint8Array) => Object.assign(new File([body as BlobPart], path.split("/").pop()!), { webkitRelativePath: path });
    const robot = ROBOT.replace('meshdir="parts"', 'meshdir="../meshes"');
    const got = await filesFrom([f("bot/mjcf/scene.xml", SCENE), f("bot/mjcf/robot.xml", robot), f("bot/meshes/tip.stl", tetra())]);
    expect(got.missing).toEqual([]);
    expect([...got.assets.keys()].sort()).toEqual(["../meshes/tip.stl", "robot.xml"]);
    const sim = Humanoid.open(await mujoco(), got);
    expect(sim.bodies).toContain("arm");
    sim.dispose();
  });
});

describe("view", () => {
  test("one mesh per visible geom, collision geoms and the floor hidden, moved with the body", async () => {
    const sim = Humanoid.open(await mujoco(), files());
    const view = new HumanoidView(sim);
    expect(view.count).toBe(3); // box, capsule, tetrahedron; not the group 3 box or the floor
    expect(new HumanoidView(sim, { floor: true }).count).toBe(4);
    const before = view.root.children[0]!.children[0]!.matrix.elements[14];
    for (let i = 0; i < 30; i++) sim.step(1 / 60);
    view.update();
    expect(view.root.children[0]!.children[0]!.matrix.elements[14]).toBeLessThan(before!);
    sim.dispose();
    view.update(); // after dispose: nothing to read, no throw
    view.dispose();
  });

  test("worldOf puts a body where the view draws it: y up, forward on +Z, through the root", async () => {
    const sim = Humanoid.open(await mujoco(), files());
    for (let i = 0; i < 10; i++) sim.step(1 / 60);
    const body = sim.bodies[1]!;
    const [x, y, z] = sim.pose(body)!.pos;
    const near = (v: { x: number; y: number; z: number }, e: number[]) => [v.x, v.y, v.z].forEach((c, i) => expect(c).toBeCloseTo(e[i]!, 9));
    near(new HumanoidView(sim).worldOf(body), [y, z, x]); // forward x: MuJoCo x to +Z, y to +X, z up
    const side = new HumanoidView(sim, { forward: "-y" });
    side.root.position.set(1, 0, -2);
    near(side.worldOf(body), [x + 1, z, -y - 2]);
    expect(() => side.worldOf("nobody")).toThrow(/no body named nobody/);
    sim.dispose();
  });
});

test("the g1 lists 29 joints and pins its menagerie commit", () => {
  expect(G1.joints).toHaveLength(29);
  expect(G1.url).toMatch(/mujoco_menagerie\/[0-9a-f]{40}\/unitree_g1\/scene\.xml$/);
});
