import * as THREE from "three";
import { G1, Humanoid, fetchModel, loadMujoco } from "@hackbuild/humanoid";
import { HumanoidView } from "@hackbuild/humanoid/three";

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
document.body.append(renderer.domElement);
const scene = new THREE.Scene().add(new THREE.HemisphereLight(0xffffff, 0x887766, 2));
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 50).translateZ(2.6).translateY(0.8);

// mujoco loads from jsdelivr and the g1's files from github, at run time
const mj = await loadMujoco({ onLicence: (line) => console.info(line) });
const robot = Humanoid.open(mj, await fetchModel(G1.url));
robot.reset(G1.keyframe); // upright, arms down
const view = new HumanoidView(robot);
scene.add(view.root);
// bend the knees through the position actuators, eased over 0.8 s
robot.moveTo({ left_knee_joint: 0.6, right_knee_joint: 0.6, left_hip_pitch_joint: -0.3, right_hip_pitch_joint: -0.3 }, 0.8);
renderer.setAnimationLoop(() => (robot.step(1 / 60), view.update(), renderer.render(scene, camera)));
