// how this works: the fold of the package page and of the suite tool. Plain data, no imports;
// shape in tools/how.d.ts, checked by tsconfig.how.json, shipped in the tarball, never imported
// by the runtime entry. Text from the README.
const how: HowDoc = {
  what: "a physics humanoid in the page: mujoco simulates a robot from its mjcf files, holds the joint targets you give its position actuators, and gives the body's pose to a three.js view.",
  how: [
    "mujoco, google deepmind's webassembly build, loads at run time from a factory or a url and is never bundled; it is single threaded, so the page needs no cross-origin isolation.",
    "the robot's mjcf and every file it names (includes, meshes, textures) are read from a url or a dropped folder into mujoco's virtual file system, and the model compiles there.",
    "each frame runs whole timesteps of the model and carries the rest; targets go to the position actuators, a keyframe resets the pose, and the view moves one mesh per visible geom.",
    "nvidia's gear-sonic policy can drive the g1 instead: an encoder and a decoder 50 times a second turn a reference pose and the robot's recent state into joint targets, and a pd loop turns those into motor torques at every step, so it balances and catches a shove.",
    "the reference can move: a motion such as a squat or a wave is read ten frames ahead, 0.1 s apart, so the policy tracks it with no lag while it balances.",
    "knocked down, it gets back up with a helping hand: a spring on the pelvis lifts it and turns it upright while its joints go back to standing, then lets go, and the policy balances it again.",
    "a humanoid body can lead it too: a person's pose is read as the robot's joint angles, so a dance clip played on a person becomes a motion the policy dances.",
    "a humanoid body can follow the robot: its limbs are first turned to the robot's zero pose, then each bone takes the turn its robot body has made since, and the hips move with the pelvis at the body's scale.",
  ],
  packages: ["@hackbuild/humanoid"],
  install: "npm install @hackbuild/humanoid",
  today: "git clone https://github.com/hackbuild/hackbuild-motion && cd hackbuild-motion && npm ci && npm run build && npm pack -w @hackbuild/humanoid",
  code: `import { G1, Humanoid, fetchModel, loadMujoco } from "@hackbuild/humanoid";
import { HumanoidView } from "@hackbuild/humanoid/three";

const mj = await loadMujoco();
const robot = Humanoid.open(mj, await fetchModel(G1.url));
robot.reset(G1.keyframe);
const view = new HumanoidView(robot);
scene.add(view.root);
// each frame
robot.step(1 / 60);
view.update();`,
  lang: "ts",
  links: { page: "https://hackbuild.github.io/hackbuild-motion/humanoid/", source: "https://github.com/hackbuild/hackbuild-motion/tree/main/packages/humanoid" },
};

export default how;
