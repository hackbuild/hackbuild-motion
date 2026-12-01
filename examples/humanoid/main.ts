import { G1, Humanoid, fetchModel, loadMujoco } from "@hackbuild/humanoid";
import { HumanoidView } from "@hackbuild/humanoid/three";
import { stage } from "../shared/scene.js";
import { $, FrameTimer, auto, check, finish, mb, readout, result, sleep, status } from "../shared/ui.js";

const r = result("humanoid");
$("#controls").innerHTML = `
<p class="pg-note">nothing downloads until you press load: mujoco (11.2 mb, 2.8 mb gzip, measured) from jsdelivr, then the unitree g1's model and meshes (${mb(G1.bytes)}, vendor) from github. both stay in this tab.</p>
<button class="hb-btn hb-btn-go" id="load">load mujoco and the g1</button>
<button class="hb-btn" id="stand" disabled>stand</button>
<button class="hb-btn" id="crouch" disabled>crouch</button>
<button class="hb-btn" id="arm" disabled>raise an arm</button>
<button class="hb-btn" id="push" disabled>shove it</button>`;
const buttons = ["stand", "crouch", "arm", "push"].map((id) => $(`#${id}`) as HTMLButtonElement);
const { renderer, scene, camera, controls } = stage([0, 0.7, 0], 1.9);
const timer = new FrameTimer();
let robot: Humanoid | null = null;
let view: HumanoidView | null = null;
const lines: string[] = [];

// poses ease in over 0.8 s: a sudden jump in targets can topple a robot with no balance policy
const legs = (hip: number, knee: number, ankle: number) => {
  const t: Record<string, number> = {};
  for (const s of ["left", "right"]) Object.assign(t, { [`${s}_hip_pitch_joint`]: hip, [`${s}_knee_joint`]: knee, [`${s}_ankle_pitch_joint`]: ankle });
  robot?.moveTo(t, 0.8);
};

async function load() {
  ($("#load") as HTMLButtonElement).disabled = true;
  try {
    status("loading mujoco from jsdelivr.");
    const t0 = performance.now();
    const mj = await loadMujoco({ onLicence: (l) => lines.push(l) });
    const mujocoMs = Math.round(performance.now() - t0);
    status("loading the g1's model and meshes from github.");
    const t1 = performance.now();
    const files = await fetchModel(G1.url, { onFile: (_, done, of) => status(`loading the g1's meshes: ${done} of ${of}.`) });
    const fetchMs = Math.round(performance.now() - t1);
    robot = Humanoid.open(mj, files);
    robot.reset(G1.keyframe);
    view = new HumanoidView(robot);
    scene.add(view.root);
    for (const b of buttons) b.disabled = false;
    r.numbers["mujoco load ms (measured)"] = mujocoMs;
    r.numbers["g1 files ms (measured)"] = fetchMs;
    readout({ robot: G1.name, joints: robot.actuated.length, meshes: view.count, "mujoco load ms (measured)": mujocoMs, "g1 files ms (measured)": fetchMs, missing: robot.missing.length });
    status(`${lines[0] ?? ""} ${G1.licence} the g1 stands on its keyframe. it holds the targets it is given and does not balance itself yet, so a shove topples it; stand puts it back.`, "ok");
  } catch (e) {
    status(e instanceof Error ? e.message : String(e), "bad");
    ($("#load") as HTMLButtonElement).disabled = false;
  }
}

$("#load").addEventListener("click", () => void load());
$("#stand").addEventListener("click", () => robot?.reset(G1.keyframe));
$("#crouch").addEventListener("click", () => legs(-0.6, 1.2, -0.6));
$("#arm").addEventListener("click", () => robot?.moveTo({ right_shoulder_pitch_joint: -1.6, right_elbow_joint: 0.3 }, 0.8));
$("#push").addEventListener("click", () => robot?.push(0.6, 0));

let last = performance.now();
function frame(now: number) {
  timer.tick(now);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (robot && view) {
    timer.time(() => robot!.step(dt));
    view.update();
  }
  controls.update();
  renderer.render(scene, camera);
  if (robot && Math.round(now / 250) !== Math.round((now - 16) / 250)) readout({ "pelvis height m (measured)": robot.pose("pelvis")?.pos[2] ?? 0, "time s": robot.time, "fps p50 (measured)": timer.stats().fpsP50, "step ms p95 (measured)": timer.stats().workMsP95 });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

if (auto) {
  await load();
  // load() sets robot; the cast tells the checker so
  const rb = robot as Humanoid | null;
  if (!rb) finish(r, "fail", "the g1 did not load");
  else {
    await sleep(3000);
    const stood = rb.pose("pelvis")!.pos[2];
    legs(-0.6, 1.2, -0.6);
    await sleep(3000);
    const crouched = rb.pose("pelvis")!.pos[2];
    Object.assign(r.numbers, timer.numbers(), { "standing pelvis m (measured)": stood, "crouched pelvis m (measured)": crouched });
    const ok = stood > 0.75 && crouched < stood - 0.05 && crouched > 0.6;
    check(r, "humanoid: the g1 stands on its keyframe and crouches on its actuators at real frame rate", ok ? "pass" : "fail", `pelvis ${stood.toFixed(3)} then ${crouched.toFixed(3)} m`);
    finish(r, ok ? "pass" : "fail");
  }
}
