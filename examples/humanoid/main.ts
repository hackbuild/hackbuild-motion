import { Vector3 } from "three";
import { G1, Humanoid, fetchModel, loadMujoco } from "@hackbuild/humanoid";
import { G1_SONIC, SONIC, SONIC_JOINTS, Sonic, squat, wave, type SonicDriver } from "@hackbuild/humanoid/sonic";
import { HumanoidView } from "@hackbuild/humanoid/three";
import { stage } from "../shared/scene.js";
import { $, FrameTimer, auto, check, finish, mb, params, readout, result, sleep, status } from "../shared/ui.js";

const r = result("humanoid");
$("#controls").innerHTML = `
<p class="pg-note">nothing downloads until you press a load button. both load mujoco (11.2 mb, 2.8 mb gzip, measured) from jsdelivr and a unitree g1 from github (${mb(G1.bytes)}, vendor). the policy adds nvidia's gear-sonic weights from hugging face (${mb(SONIC.bytes)}, vendor) and onnxruntime-web. all of it stays in this tab.</p>
<button class="hb-btn hb-btn-go" id="policy">load the g1 with its balance policy</button>
<button class="hb-btn" id="load">load the g1 on its actuators only</button>
<button class="hb-btn" id="stand" disabled>stand</button>
<button class="hb-btn" id="crouch" disabled>crouch</button>
<button class="hb-btn" id="wave" disabled>wave</button>
<button class="hb-btn" id="squat" hidden>squat</button>
<button class="hb-btn" id="push" disabled>shove it</button>`;
const loads = [$("#policy"), $("#load")] as HTMLButtonElement[];
const buttons = ["stand", "crouch", "wave", "push"].map((id) => $(`#${id}`) as HTMLButtonElement);
const { renderer, scene, camera, controls } = stage([0, 0.7, 0], 1.9);
const timer = new FrameTimer();
let robot: Humanoid | null = null;
let view: HumanoidView | null = null;
let driver: SonicDriver | null = null;
const lines: string[] = [];

// a pose as targets: joints named here, the rest at the given base
const pose = (base: readonly number[], o: Record<string, number>) => base.map((v, j) => o[G1.joints[j]!] ?? v);
// each crouch is the one measured to hold in its mode: the policy balances a deeper one (pelvis 0.680 m);
// on its actuators alone this one eased over 0.8 s holds at 0.671 m and the policy's topples it
const CROUCH_POLICY = { left_hip_pitch_joint: -0.7, right_hip_pitch_joint: -0.7, left_knee_joint: 1.3, right_knee_joint: 1.3, left_ankle_pitch_joint: -0.6, right_ankle_pitch_joint: -0.6 };
const CROUCH = { left_hip_pitch_joint: -0.6, right_hip_pitch_joint: -0.6, left_knee_joint: 1.2, right_knee_joint: 1.2, left_ankle_pitch_joint: -0.6, right_ankle_pitch_joint: -0.6 };

async function open(withPolicy: boolean) {
  for (const b of loads) b.disabled = true;
  try {
    status("loading mujoco from jsdelivr.");
    const t0 = performance.now();
    const mj = await loadMujoco({ onLicence: (l) => lines.push(l) });
    const mujocoMs = Math.round(performance.now() - t0);
    status("loading the g1's model and meshes from github.");
    const t1 = performance.now();
    const onFile = (_: string, done: number, of: number) => status(`loading the g1's meshes: ${done} of ${of}.`);
    const files = withPolicy ? await fetchModel(G1_SONIC.url, { assetBase: G1_SONIC.assetBase, onFile }) : await fetchModel(G1.url, { onFile });
    const fetchMs = Math.round(performance.now() - t1);
    const sim = Humanoid.open(mj, files);
    let policyMs = 0;
    if (withPolicy) {
      const t2 = performance.now();
      try {
        const sonic = await Sonic.load({ onLicence: (l) => lines.push(l), onProgress: (n, of) => status(`loading the balance policy: ${mb(n)} of ${mb(of)}.`) });
        driver = sonic.drive(sim);
      } catch (e) {
        sim.dispose(); // a retry opens a fresh model
        throw e;
      }
      policyMs = Math.round(performance.now() - t2);
    } else sim.reset(G1.keyframe);
    robot = sim;
    // moving references need the policy to balance them
    ($("#squat") as HTMLButtonElement).hidden = !withPolicy; // a squat moves the legs: it needs the policy to balance it
    view = new HumanoidView(sim);
    scene.add(view.root);
    for (const b of buttons) b.disabled = false;
    Object.assign(r.numbers, { "mujoco load ms (measured)": mujocoMs, "g1 files ms (measured)": fetchMs }, withPolicy ? { "policy load ms (measured)": policyMs } : {});
    readout({ robot: withPolicy ? G1_SONIC.name : G1.name, joints: sim.actuated.length, meshes: view.count, "mujoco load ms (measured)": mujocoMs, "g1 files ms (measured)": fetchMs, ...(withPolicy ? { "policy load ms (measured)": policyMs } : {}) });
    status(withPolicy ? `${lines.join(" ")} ${G1_SONIC.licence} the policy balances the g1 50 times a second; shove it.` : `${lines[0] ?? ""} ${G1.licence} the g1 holds the targets it is given and does not balance itself, so a shove topples it; it gets back up by itself.`, "ok");
  } catch (e) {
    status(e instanceof Error ? e.message : String(e), "bad");
    for (const b of loads) b.disabled = false;
  }
}

$("#policy").addEventListener("click", () => void open(true));
$("#load").addEventListener("click", () => void open(false));
// fallen: back on its feet with a helping hand, a spring on the pelvis that lets go after 2.5 s
const fallen = () => (robot?.pose("pelvis")?.pos[2] ?? 1) < 0.4;
const gettingUp = () => (driver ? driver.gettingUp : !!robot?.gettingUp);
const getUp = () => (driver ? driver.getUp() : robot?.getUp({ key: G1.keyframe }));
$("#stand").addEventListener("click", () => {
  if (fallen()) return getUp();
  if (driver) driver.reference = SONIC_JOINTS.defaults.slice();
  else robot?.moveTo(robot.targetsOf(G1.keyframe), 0.8);
});
// on its actuators alone, poses ease in over 0.8 s: a sudden jump in targets can topple it
$("#crouch").addEventListener("click", () => (driver ? (driver.reference = pose(SONIC_JOINTS.defaults, CROUCH_POLICY)) : robot?.moveTo(CROUCH, 0.8)));
$("#push").addEventListener("click", () => robot?.push(driver ? 1 : 0.6, 0));
// a motion: with the policy the encoder reads it ten frames ahead, on the actuators alone it sets their targets; stand or crouch ends it
$("#squat").addEventListener("click", () => driver?.play(squat()));
// on the actuators alone the legs hold their pose: the wave moves the arms only
const ARMS = G1.joints.filter((j) => /shoulder|elbow|wrist/.test(j));
const armsOf = (m: (t: number) => number[]) => (t: number) => ARMS.map((j) => m(t)[G1.joints.indexOf(j)]!);
$("#wave").addEventListener("click", () => (driver ? driver.play(wave()) : robot?.play(armsOf(wave()), ARMS)));

let last = performance.now();
let down = 0; // seconds the robot has lain fallen
// the camera moves as far as the robot moves along the floor, so a shove does not carry it out of
// view; your turn, zoom and pan stay as you set them
const at = new Vector3();
let seen: Vector3 | null = null; // the pelvis as the camera has followed it so far
function follow(v: HumanoidView, dt: number) {
  v.worldOf("pelvis", at);
  if (!seen) return void (seen = at.clone());
  const k = 1 - Math.exp(-dt * 1.5);
  const dx = (at.x - seen.x) * k;
  const dz = (at.z - seen.z) * k;
  seen.x += dx;
  seen.z += dz;
  controls.target.x += dx;
  controls.target.z += dz;
  camera.position.x += dx;
  camera.position.z += dz;
}
function frame(now: number) {
  timer.tick(now);
  const real = Math.max(0, (now - last) / 1000);
  const dt = Math.min(0.05, real); // a stalled tab does not jump the physics
  last = now;
  if (robot && view) {
    // down for a second: it gets back up by itself
    down = fallen() && !gettingUp() ? down + dt : 0;
    if (down > 1) (getUp(), (down = 0));
    // the driver gets the frame's real time and adds at most 0.05 s of it, which keeps the frame rate
    // on a slow device; what it leaves out shows in its pace
    if (driver) void driver.advance(Math.min(0.25, real), 0.05).then(() => view!.update());
    else {
      timer.time(() => robot!.step(dt));
      view.update();
    }
    follow(view, Math.min(0.25, real));
  }
  controls.update();
  renderer.render(scene, camera);
  if (robot && Math.round(now / 250) !== Math.round((now - 16) / 250))
    readout({ "pelvis height m (measured)": robot.pose("pelvis")?.pos[2] ?? 0, "getting back up": gettingUp() ? "yes" : "no", "sim time s (computed)": robot.time, "fps, last 2 s (measured)": timer.recentFps(), ...(driver ? { "policy ms a tick (measured)": driver.inferenceMs, "share of real time (computed)": driver.pace.share } : { "step ms p95 (measured)": timer.stats().workMsP95 }) });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

if (auto) {
  const withPolicy = params.has("policy");
  await open(withPolicy);
  // open() sets robot; the cast tells the checker so
  const rb = robot as Humanoid | null;
  if (!rb) finish(r, "fail", "the g1 did not load");
  else if (!withPolicy) {
    await sleep(3000);
    const stood = rb.pose("pelvis")!.pos[2];
    rb.moveTo(CROUCH, 0.8);
    await sleep(3000);
    const crouched = rb.pose("pelvis")!.pos[2];
    Object.assign(r.numbers, timer.numbers(), { "standing pelvis m (measured)": stood, "crouched pelvis m (measured)": crouched });
    const ok = stood > 0.75 && crouched < stood - 0.05 && crouched > 0.5;
    check(r, "humanoid: the g1 stands on its keyframe and crouches on its actuators at real frame rate", ok ? "pass" : "fail", `pelvis ${stood.toFixed(3)} then ${crouched.toFixed(3)} m`);
    // a shove topples it; a second down, it gets back up by itself
    rb.moveTo(rb.targetsOf(G1.keyframe), 0.8);
    await sleep(1500);
    rb.push(0.6, 0);
    let lowest = Infinity;
    for (let i = 0; i < 20; i++) (await sleep(100), (lowest = Math.min(lowest, rb.pose("pelvis")!.pos[2])));
    await sleep(5000);
    const up = rb.pose("pelvis")!.pos[2];
    Object.assign(r.numbers, { "lowest pelvis after a shove m (measured)": lowest, "pelvis 5 s later m (measured)": up });
    const rose = lowest < 0.3 && up > 0.75;
    check(r, "humanoid: shoved over on its actuators, the g1 gets back up by itself", rose ? "pass" : "fail", `pelvis down to ${lowest.toFixed(3)}, then ${up.toFixed(3)} m`);
    check(r, "humanoid: the balance policy stands the g1 and takes a shove", "not run", "the policy weights are 91 mb; open the page with ?auto&policy to fetch them");
    finish(r, ok && rose ? "pass" : "fail");
  } else {
    await sleep(4000);
    const stood = rb.pose("pelvis")!.pos[2];
    rb.push(1, 0);
    await sleep(4000);
    const after = rb.pose("pelvis")!.pos[2];
    Object.assign(r.numbers, timer.numbers(), { "standing pelvis m (measured)": stood, "pelvis 4 s after a 1 m/s shove (measured)": after, "policy ms a tick (measured)": (driver as SonicDriver | null)?.inferenceMs ?? 0, "share of real time (computed)": (driver as SonicDriver | null)?.pace.share ?? 0 });
    const ok = stood > 0.7 && after > 0.7;
    check(r, "humanoid: the balance policy stands the g1 and takes a shove", ok ? "pass" : "fail", `pelvis ${stood.toFixed(3)}, then ${after.toFixed(3)} m after the shove`);
    // a squat as a moving reference: one 3 s squat, down and back up, still standing
    (driver as SonicDriver | null)?.play(squat());
    let low = Infinity;
    for (let i = 0; i < 32; i++) {
      await sleep(100);
      low = Math.min(low, rb.pose("pelvis")!.pos[2]);
    }
    const back = rb.pose("pelvis")!.pos[2];
    Object.assign(r.numbers, { "lowest pelvis in a squat m (measured)": low, "pelvis after the squat m (measured)": back });
    const squatted = low < 0.72 && low > 0.55 && back > 0.7;
    check(r, "humanoid: the policy plays a squat as a moving reference", squatted ? "pass" : "fail", `pelvis down to ${low.toFixed(3)}, back at ${back.toFixed(3)} m`);
    // a shove too hard to catch topples it; it gets back up by itself and the policy balances it again
    (driver as SonicDriver | null)!.reference = SONIC_JOINTS.defaults.slice();
    await sleep(1500);
    rb.push(2.5, 0);
    let fell = Infinity;
    for (let i = 0; i < 25; i++) (await sleep(100), (fell = Math.min(fell, rb.pose("pelvis")!.pos[2])));
    await sleep(8000);
    const again = rb.pose("pelvis")!.pos[2];
    Object.assign(r.numbers, { "lowest pelvis after a 2.5 m/s shove m (measured)": fell, "pelvis 8 s later m (measured)": again });
    const rose = fell < 0.3 && again > 0.7;
    check(r, "humanoid: knocked down under the policy, the g1 gets back up and balances again", rose ? "pass" : "fail", `pelvis down to ${fell.toFixed(3)}, then ${again.toFixed(3)} m`);
    finish(r, ok && squatted && rose ? "pass" : "fail");
  }
}
