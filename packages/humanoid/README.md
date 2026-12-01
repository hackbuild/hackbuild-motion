# @hackbuild/humanoid

Run a physics humanoid in the page: MuJoCo simulates a robot from its MJCF files, NVIDIA's GEAR-SONIC policy balances the Unitree G1 while it holds a pose or plays a motion, and a humanoid body you load follows it, or leads it: a person's clip read as the robot's angles.

[![npm](https://img.shields.io/npm/v/@hackbuild/humanoid)](https://www.npmjs.com/package/@hackbuild/humanoid) [![licence MIT](https://img.shields.io/badge/licence-MIT-blue)](../../LICENSE) ![gzip 11.8 kB measured](https://img.shields.io/badge/gzip-11.8%20kB-blue) ![types included](https://img.shields.io/badge/types-included-blue)

## What it does

- Loads MuJoCo, Google DeepMind's WebAssembly build (`@mujoco/mujoco`, single threaded, so the page needs no cross-origin isolation), at run time: from a factory your bundler imports, or from a URL. It is never bundled.
- Reads a robot from the URL of its MJCF or from a dropped folder, with every file the MJCF names (includes, meshes, textures), keyed the way MuJoCo's virtual file system asks for them; files that do not arrive are listed.
- Steps the robot at the model's own timestep however the page's frames fall, resets it to a keyframe, writes joint targets to its position actuators, holds its current pose, shoves it, and reads any body's world pose.
- Draws it in three.js from the `./three` subpath: one mesh per visible geom, MuJoCo's meshes shared, turned from MuJoCo's z up into y up with the robot facing +Z.
- Names the Unitree G1 (29 joints) from MuJoCo Menagerie, pinned to one commit, as a ready robot; its files load from GitHub at run time.
- Runs GEAR-SONIC, NVIDIA's whole body controller for the G1, from the `./sonic` subpath: an encoder and a decoder 50 times a second through onnxruntime-web and a PD loop at every MuJoCo step, so the G1 stands, holds a crouch or a raised arm, and steps to catch a shove. The weights load from Hugging Face at run time.
- Plays moving references under the policy: a squat, a wave, or any function from time to joint angles, read ten frames ahead so it arrives with no lag. On the actuators alone `play` sets the targets from a motion each step, where the upper body can move while the legs hold.
- Gets a fallen robot back up: a spring and damper on the pelvis lift it and turn it upright while its joints go back to standing, then let go; under the policy, balancing resumes once it stands.
- Puts a humanoid body on the robot from the `./three` subpath: a VRM or GLB with VRM 1.0 bone names follows the G1 bone by bone, its hips travelling with the pelvis.
- Reads a humanoid body's pose as the robot's joint angles, the other way round: a clip played on a person becomes a motion the policy plays.

## Install

```sh
npm install @hackbuild/humanoid
```

It has no dependencies. MuJoCo, onnxruntime-web and three.js are optional peers: install `@mujoco/mujoco` to import its factory, or let `loadMujoco` load it from `https://cdn.jsdelivr.net/npm/@mujoco/mujoco@4.0.1/mujoco.js`, with `mujoco.wasm` read beside it. `onLicence` receives the line to show. The G1's files come from GitHub when you load it.

| download | size |
|---|---|
| mujoco.wasm | 11.2 MB, 2.8 MB gzip (measured) |
| the G1's meshes | 19.7 MB (vendor) |
| GEAR-SONIC encoder and decoder | 91.0 MB (vendor), from Hugging Face, pinned to one revision |

`Sonic.load` loads onnxruntime-web from jsDelivr when you pass no `ort` module, and the policy files from their pinned URLs when you pass no bytes.

## Quick start

```ts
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
```

## Live example

The demo page loads MuJoCo and the G1 when you press load, then stands it, crouches it, raises an arm and shoves it; with the policy it also squats and waves: [hackbuild-motion/humanoid](https://hackbuild.github.io/hackbuild-motion/humanoid/). In the suite the dog simulator's person follows it: [hackbuild-suite humanoid](https://hackbuild.github.io/hackbuild-suite/#/lib/humanoid).

## Concepts

### the runtime

MuJoCo is Google DeepMind's physics engine, compiled to WebAssembly and published as `@mujoco/mujoco` under Apache-2.0. This package uses its single threaded build and never ships it. Every handle MuJoCo makes lives on the wasm heap, so `Humanoid.dispose()` frees the model and its data.

### the files

An MJCF names other files relative to its compiler's directories: `meshdir` or `assetdir` for meshes, `texturedir` for textures, and includes by their own path. `fetchModel` reads the main file, follows includes, then fetches every named file beside the main one; `filesFrom` does the same over a dropped folder, taking the MJCF with a worldbody that no other file includes as the main one.

### the policy

GEAR-SONIC turns a reference motion into a token (the encoder) and the token plus ten ticks of the robot's state into 29 joint actions (the decoder), 50 times a second; `SonicDriver` turns actions into joint targets (default angle plus action times the joint's action scale) and a PD loop into motor torques at every timestep. It needs the deploy model, `G1_SONIC`, whose joints are on motors; the menagerie G1's position actuators do not take it. `reference` is the pose it tracks, absolute angles in the model's joint order: the standing angles by default, or a crouch, or an arm raised. The code is written from NVIDIA's published deployment description and parameters; the details it leaves open (joint positions relative to the defaults, the reference absolute, histories oldest first, rotations read row by row, the anchor as the base's tilt against an upright reference) were settled by trial on the deploy model, where only that combination stands.

A reference can move: `play(motion)` takes a function from seconds to absolute angles, and each tick the encoder reads its next second as ten frames 0.1 s apart with their velocities; setting `reference` or calling `stop()` ends it, holding where it got to. `squat()` and `wave()` are two such motions for the G1, and `referenceFrames` shows what the encoder reads. Fed this way the reference arrives with no lag. A squat tracks closely and survives a shove; a wave's elbow covers most of its range, and a raised arm sags, since the arm joints are soft. The numbers are under What is verified.

### the robot

`Humanoid.open` compiles the files in MuJoCo's virtual file system. `targets` is the actuators' control array, a live view: for a position actuator it is the joint's target angle. `moveTo` eases the targets it names in over simulated time and leaves the others alone; a sudden jump can topple a robot that a ramp of half a second leaves standing. After writing `qpos` by hand, call `forward()` before reading poses; after `dispose()` the data's arrays must not be read (`disposed` says so). `step(seconds)` runs whole timesteps and carries the remainder, at most 0.1 s a call, so a slow frame does not run away. Poses come back in MuJoCo's frame: z up, meters, quaternions w x y z.

### a body that follows

`BodyFollow` in `/three` drives a humanoid body (a VRM or a GLB person with VRM 1.0 bone names, as `@hackbuild/avatar` loads one) from the robot. Once, it turns the body's limbs to the robot's zero pose, worked out from the model's body offsets without touching the running robot: a T pose's arms come down to the sides and the forearms point forward, as the G1's do at zero. Then each frame it gives every mapped bone the turn its robot body has made since that pose, and moves the hips with the pelvis, scaled to the body's hip height (`travel: false` keeps them in place). `G1_FOLLOW` maps the G1's bodies to the bones; another robot passes its own `map`. Bones the body lacks, bodies the robot lacks and segments that could not be posed are listed in `missing` and left as they are; `reset()` puts the body back as it was.

```ts
import { load } from "@hackbuild/avatar";
import { loadAvatar } from "@hackbuild/avatar/three";
import { BodyFollow } from "@hackbuild/humanoid/three";

await load(); // the bone mapper's wasm
const person = await loadAvatar("person.glb");
person.root.position.x = 0.9; // beside the robot
scene.add(person.root);
const follow = new BodyFollow(robot, person);
// each frame, after the robot steps
follow.update();
person.update(dt);
```

### getting back up

`getUp()` gets a fallen robot back on its feet with a helping hand: MuJoCo's external force on the root body, a critically damped spring toward standing height and a torque toward upright (heading kept), holding its weight while it lifts and letting go over the last 40 percent. With a keyframe, the actuators ease to its targets meanwhile, and the height comes from it. `SonicDriver.getUp()` does the same for the policy: the policy waits while the motors hold the standing angles, then takes over from a fresh history. This is an assist, an outside force no real robot has, and no get up motion is learned or scripted; it makes a demo that recovers from a shove. The hand lets go on its timer, standing or not; on the G1 it stood by then in every fall measured. `gettingUp` says when the hand still holds. `play(motion, joints)` runs a motion on position actuators, and `targetsOf(key)` gives a keyframe's targets for `moveTo`.

### a body that leads

`PoseToRobot` in `/three` reads a humanoid body's pose as the robot's joint angles. It shares `BodyFollow`'s map and its calibration to the robot's zero pose, so make it with the body at rest, as loaded, and before a `BodyFollow` on the same body poses it. Each mapped bone's turn since that pose gives the rotation its robot body should have; from the pelvis outward each chain's hinges are solved to reach it (`Kinematics`, orientation only, read from the model), inside the joints' ranges and starting from the last read. `residual` says how far each body stayed from its bone, since the G1's wrists and shoulders turn less far than a person's. Read a clip frame by frame and `motionFromFrames` from `/sonic` makes a motion of it, eased in from the standing angles:

```ts
const reader = new PoseToRobot(robot, person); // the person at rest
const frames = [];
for (let f = 0; f < clip.frames; f++) {
  clip.pose(person, f); // your clip player sets the bones
  frames.push(reader.read());
}
driver.play(motionFromFrames(frames, clip.fps));
```

A bvh or vrma file reaches the body through `@hackbuild/retarget`: read it as a humanoid motion (`parseBvh` then `RetargetRig.toHumanoid`, or `readVrma`), `bind` it onto a rig made from the body's skeleton (`skeletonFromObject3D`, the body at rest), and `poseFrame` puts each frame on the body for `read()`:

```ts
import { RetargetRig } from "@hackbuild/retarget";
import { poseFrame, readVrma, skeletonFromObject3D } from "@hackbuild/retarget/three";

const scene = skeletonFromObject3D(person.root); // at rest
const rig = new RetargetRig(scene.skeleton);
const clip = rig.bind((await readVrma(bytes)).motion);
const frames = [];
for (let f = 0; f < clip.times.length; f++) {
  poseFrame(clip, scene, f);
  frames.push(reader.read());
}
driver.play(motionFromFrames(frames, 30));
```

The policy holds no root command, so clips play in place, though under some, walks most, it steps about as it balances; very low ones (crouching, kneeling) and fast bows topple it. The tables under What is verified have the dog simulator's sixteen clips and seven vrma clips.

## API overview

| export | what it does |
|---|---|
| [`loadMujoco`](../../docs/api/humanoid/index.md#loadmujoco) | load MuJoCo once, from a factory or a URL |
| [`fetchModel`](../../docs/api/humanoid/index.md#fetchmodel) | a robot's files from the URL of its MJCF |
| [`filesFrom`](../../docs/api/humanoid/index.md#filesfrom) | a robot's files from a dropped folder |
| [`referencedFiles`](../../docs/api/humanoid/index.md#referencedfiles) | the includes and files one MJCF names |
| [`Humanoid`](../../docs/api/humanoid/index.md#humanoid) | step, reset, targets, moveTo, play, hold, push, getUp, poses, dispose |
| [`G1`](../../docs/api/humanoid/index.md#g1) | the Unitree G1 from MuJoCo Menagerie: url, joints, keyframe, licence |
| [`HumanoidView`](../../docs/api/humanoid/three.md#humanoidview) | the robot in three.js, from `@hackbuild/humanoid/three`; `worldOf(body)` for a camera to follow |
| [`BodyFollow`](../../docs/api/humanoid/three.md#bodyfollow) | a humanoid body that follows the robot, from `@hackbuild/humanoid/three` |
| [`G1_FOLLOW`](../../docs/api/humanoid/index.md#g1_follow) | the G1's bodies mapped to humanoid bones, and the segments posed to its zero pose |
| [`restPoses`](../../docs/api/humanoid/index.md#restposes) | every body's world pose at qpos0, from the model alone |
| [`PoseToRobot`](../../docs/api/humanoid/three.md#posetorobot) | a humanoid body's pose read as robot joint angles, from `@hackbuild/humanoid/three` |
| [`Kinematics`](../../docs/api/humanoid/index.md#kinematics) | orientation only kinematics of a model's hinges, and a chain solver inside their ranges |
| [`motionFromFrames`](../../docs/api/humanoid/sonic.md#motionfromframes) | a motion from frames of joint angles, looping or held, eased in |
| [`Sonic`](../../docs/api/humanoid/sonic.md#sonic) | load the GEAR-SONIC policy, from `@hackbuild/humanoid/sonic` |
| [`SonicDriver`](../../docs/api/humanoid/sonic.md#sonicdriver) | run it on a G1: advance, reference, play, stop, getUp, reset, and `pace`, the share of real time it runs |
| [`squat`](../../docs/api/humanoid/sonic.md#squat), [`wave`](../../docs/api/humanoid/sonic.md#wave) | moving references for the G1, from `@hackbuild/humanoid/sonic` |
| [`referenceFrames`](../../docs/api/humanoid/sonic.md#referenceframes) | the ten frames the encoder reads from a motion at a time |
| [`G1_SONIC`](../../docs/api/humanoid/sonic.md#g1_sonic) | the G1 deploy model the policy runs on: url, asset host, licence |
| [`SONIC_JOINTS`](../../docs/api/humanoid/sonic.md#sonic_joints) | standing angles, gains, torque limits, action scale and policy order per joint |
| [`Pace`](../../docs/api/humanoid/index.md#pace) | the share of asked time a clocked loop ran, and the seconds it dropped |
| [`HumanoidError`](../../docs/api/humanoid/index.md#humanoiderror) | a model or runtime this package cannot open, with the reason |

The full reference is in [docs/api/humanoid](../../docs/api/humanoid/README.md).

## Browser support

| feature | needs | notes |
|---|---|---|
| MuJoCo | WebAssembly, a network fetch or the installed package | 206 ms to load from a local copy in headless Chrome on an Apple M1 (measured) |
| stepping | nothing more | 0.084 ms per 2 ms step for the G1, about 24 times real time (measured) |
| the policy | onnxruntime-web on wasm, one thread | 5.7 ms a 20 ms tick in headless Chrome on an Apple M1 (measured); where inference outruns the frames the driver drops time over its 0.1 s carry, or over `most` a call, and `driver.pace.share` falls under 1 |
| drawing | three.js 0.186 or later, WebGL | the G1 draws 35 meshes |
| single file build | `dist/humanoid.iife.js` | `HackbuildHumanoid` global with [`THREE`](../../docs/concepts.md#builds-that-run-from-file) from the page; MuJoCo still loads from its URL |

## Errors and troubleshooting

| message | cause | what to do |
|---|---|---|
| `mujoco did not load from ...` | offline, or the URL is blocked | install `@mujoco/mujoco` and pass its factory, or serve it and pass `url` |
| `no actuator drives ... load the g1 deploy model` | the policy was given the menagerie G1 | load `G1_SONIC.url` with `assetBase: G1_SONIC.assetBase` |
| `onnxruntime-web did not load from ...` | offline, or jsDelivr is blocked | install `onnxruntime-web` and pass the module as `ort` |
| `mujoco could not compile the model: ...` | a named file is missing or the MJCF is invalid | keep the robot's folder structure; the message names files that did not arrive |
| `the model has no keyframe ...` | a keyframe name the model lacks | use one from `keyframes` |
| `no mjcf here` | the drop holds no MJCF with a worldbody | drop the robot's whole folder |

## Works with

- [@hackbuild/avatar](../avatar/README.md) loads the VRM or GLB body that `BodyFollow` moves with the robot.
- [@hackbuild/environment](../environment/README.md) gives the robot a lit set to stand in.

## Changelog and licences

Changes are in the repository [CHANGELOG](../../CHANGELOG.md). Code is MIT ([LICENSE](../../LICENSE)); this README is CC-BY-4.0 with its code samples also MIT. MuJoCo is Google DeepMind's, Apache-2.0, and loads at run time. The G1 model and meshes are from MuJoCo Menagerie under BSD-3-Clause, copyright Unitree Robotics, and load at run time; the deploy model is from NVIDIA's GR00T-WholeBodyControl (Apache-2.0) with Unitree's meshes. The GEAR-SONIC weights are NVIDIA's: licensed by NVIDIA Corporation under the NVIDIA Open Model License; they load from Hugging Face at run time and are not part of this package. Robots you bring carry their own licences.

## What is verified, and what is not

### Verified on this machine

| check | result |
|---|---|
| `npx vitest run packages/humanoid` | 46 of 46 tests pass: a box on its side, and another face down, lifted to the keyframe's height and turned upright with its heading within 0.2 rad, its target eased back in, then let go and standing on its own; getUp's refusals, and a reset ending it; a motion setting targets each step until moveTo; the driver waiting through a get up, then running again; the kinematics equal MuJoCo's rotations with two hinges on one body, turned frames and hinge references; the solver finds a chain's angles and stops a joint at its limit; a body the follower posed reads back as the robot's angles within 1e-4 rad; the torso reads the top of the spine; the reader leaves the body as found and lists what is missing; frames interpolate, loop (dropping a closing frame that repeats the first), hold and ease in; squat and wave start at the standing angles, move only their joints and stay continuous; reference frames 0.1 s apart with velocities, one sided at 0; a playing motion feeding the encoder its next second, advancing a tick a tick, held by stop and ended by a new reference; play again, stop and reset while a tick awaits inference; a bad period or rate refused, the swing inside the elbow's range; the 7 below; rest poses equal MuJoCo's at qpos0 through turned body frames; a T pose body posed to the robot's zero pose, then every follower segment pointing as the robot's does after hip, knee, shoulder, elbow, wrist, ankle and waist turns and a moved, turned pelvis, the hips, spine, a foot and a hand turned by their robot bodies' turns, the hips travelling at the body's scale, travel off, reset, missing bones and bodies listed, nothing after dispose; unnamed parts named by kind and index, a tendon actuator kept out of the joints, an ease leaving other targets and a controller's output alone, a NaN frame, quoted and commented references and cube faces, a mesh folder reached with `..`, a view after dispose; and for the policy the gains and action scale from motor armature, the policy joint order, gravity in the body frame, the anchor ignoring heading, the encoder and decoder layouts, ten ticks oldest first, a driver on a 29 joint model with a stand in runtime, the refusal of a robot without the G1's joints or with them on servos, and a reset or dispose landing while a tick awaits inference (counted) |
| the 7 runtime and view tests | 7 of 7 tests pass on MuJoCo 4.0.1 in node: references and compiler directories, a dropped folder with an include and a missing mesh, compiling through the virtual files, names, uneven frames stepped at the timestep, a fall under gravity, a keyframe's pose and controls, an actuator reaching its target, an eased move, hold, a push, the compile error naming missing files, the three.js view's meshes and their motion (counted) |
| the G1 from MuJoCo Menagerie in headless Chrome on an Apple M1 | MuJoCo loads in 206 ms, the G1's 36 files (19.7 MB) arrive in 886 ms with none missing, it compiles with 29 actuated joints and draws 35 meshes; on its stand keyframe the pelvis holds 0.792 m for 5 s; 0.084 ms per step (measured) |
| the demo page's own check, headless, MuJoCo from jsDelivr | loads in 362 ms, the G1's files in 528 ms; it stands at 0.792 m and eases into a crouch at 0.671 m at 59.9 frames a second (measured) |
| GEAR-SONIC on the deploy G1 in node, MuJoCo 4.0.1 and onnxruntime-web 1.23.2 | of seven guesses at the open layout details only one stands; with the tilt anchor it stands 30 s at 0.766 m within 1.1 degrees, steps 0.5 m to catch a 1.0 m/s shove and catches 1.5 m/s, where the position actuators alone fall at 0.3 m/s; it holds a crouch at 0.680 m and a raised arm; 2.6 to 4.5 ms a tick, 15 s simulated in 4.5 s (measured) |
| the demo page's policy check, headless Chrome | MuJoCo in 332 ms, the deploy G1 in 527 ms, the policy in 3,368 ms; it stands at 0.766 m and is at 0.766 m 4 s after a 1 m/s shove, at 59.9 frames a second, 5.7 ms a tick (measured) |
| `BodyFollow` on both real G1 models in node | after a crouch every follower segment points within 0.00 degrees of the robot's; the G1's thigh and upper arm segments start at the roll joint while their bones copy the yaw link a few centimetres away, so a hip yaw of 0.6 rad leaves the thigh 2.75 degrees off and a shoulder yaw of 1.0 rad the upper arm 1.85 degrees off (measured, research probe and review) |
| `BodyFollow` with the dog simulator's person on the docs page, headless Chrome | the person stands beside the G1 and crouches, raises an arm, steps after a shove under the policy and falls with it on its actuators (frame strips looked at; the hips drop 0.918 to 0.774 m in the crouch, measured) |
| moving references on the deploy G1 in node, real weights | ten frames 0.1 s apart reach the robot with no lag, a pose changed each tick 0.08 s late, and spacings from 0.02 to 0.2 s track alike; squat 2.8 degrees mean error over all joints, knee 34 of 36 degrees; an elbow asked for 29 degrees of bend in a raised arm holds about 14; wave elbow 45 to 49 of 69 degrees, hand sway 14 cm; a 1 m/s shove mid squat caught; four ways to fill the frames and four spacings compared (research probes sonic-motion-trial and sonic-motion-run, measured) |
| squat and wave on the docs page with the policy, headless Chrome | frame strips looked at: the robot squats over 3 s and waves beside its head, and the person follows both |
| the dog simulator's person clips on the deploy G1 in node, real weights | each clip read through PoseToRobot in under 0.13 s, then played by the policy; per clip in the table below (research probe clip-to-g1, measured) |
| dance on the docs page with the policy, headless Chrome | frame strip looked at: the person dances from the clip and the robot dances along; pelvis at 0.74 m or more (measured) |
| vrma and bvh clips on the deploy G1 in node, real weights | each file read by `@hackbuild/retarget`, bound onto the dog simulator's person, posed with `poseFrame` and read through PoseToRobot in 0.07 to 0.64 s, then played by the policy; per clip in the second table below (research probe vrma-to-g1, measured) |
| the docs page's clip pick and file input with the policy, headless Chrome | frame strips looked at: three of the person's clips, a vrma squat, a vrma spin, a vrma greeting (topples it; it gets back up and the clip ends) and a walk bvh made in code; the person kept beside the robot as it steps; 60 frames a second (measured) |
| getting back up on the G1 in node, real weights | on its actuators: down at 0.09 m and 93 degrees after a 0.6 m/s shove, standing at 0.792 m within 0.1 degree 5.5 s after getUp began, twice; after forward, backward and sideways falls it faces within 0.02 rad of where it faced; under the policy: a 2 m/s shove topples it, it is back at 0.767 m, balances 5 s and then catches a 1 m/s shove (research probe g1-get-up, measured) |
| moves on the actuators alone, node | the whole wave holds from the stand keyframe (pelvis above 0.736 m) but topples it from a crouch, so the pages wave the arms only; a squat and the person's whole clips topple it; the clips with legs and waist held hold at 0.791 m (measured) |
| the demo page's own checks, headless | actuators: shoved down to 0.074 m, back at 0.792 m by itself; policy: down to 0.158 m after a 2.5 m/s shove, back up and balancing at 0.766 m 8 s later (measured) |
| crouches and shoves on the G1 in node | eased over 0.5 s or more, crouches from hips -0.2 to -0.6 radians all hold (pelvis 0.778 to 0.671 m); the same targets set at once topple it at two depths of five; a 0.3 m/s shove topples it (measured) |

The dog simulator's sixteen person clips on the G1, measured in node with the real weights: how closely the G1's joints can hold the person's pose, and how the policy plays it.

| clip | pose fit, mean and worst body | policy | tracking, mean over 29 joints |
|---|---|---|---|
| Walk_Formal_Loop, in place | 1.8 and 11 degrees | stays up | 5.2 degrees |
| Dance_Loop | 3.9 and 27 degrees | stays up | 5.3 degrees |
| Idle_Loop | 7.5 and 41 degrees | stays up | 5.6 degrees |
| PickUp_Table | 9.8 and 53 degrees | stays up | 5.6 degrees |
| Walk_Loop, in place | 3.0 and 30 degrees | stays up | 6.5 degrees |
| Interact | 10.1 and 81 degrees | stays up | 6.6 degrees |
| Idle_Talking_Loop | 7.9 and 41 degrees | stays up | 6.9 degrees |
| Sitting_Enter, Sitting_Idle_Loop, Sitting_Talking_Loop, Sitting_Exit | 4.3 to 6.7 and 15 to 41 degrees | stays up, pelvis 0.52 to 0.55 m with no chair | 6.8 to 11.9 degrees |
| Sprint_Loop, Jog_Fwd_Loop, in place | 4.0 to 4.5 and 35 degrees | stays up, pelvis down to 0.50 to 0.62 m | 11.0 to 12.9 degrees |
| Crouch_Fwd_Loop | 9.8 and 36 degrees | falls | 10.2 degrees |
| Crouch_Idle_Loop | 10.6 and 36 degrees | falls | 20.8 degrees |
| Fixing_Kneeling | 16.2 and 68 degrees | falls | 31.6 degrees |

Seven clips of a VRM animation motion pack (read locally, not shipped, as their terms ask) and a walk made in code as a bvh, on the G1 the same way, measured in node:

| clip | pose fit, mean and worst body | policy | tracking, mean over 29 joints |
|---|---|---|---|
| squat, vrma | 3.6 and 35 degrees | stays up, pelvis down to 0.67 m | 7.8 degrees |
| spin, vrma | 6.3 and 100 degrees | stays up | 7.8 degrees |
| model pose, vrma | 4.7 and 64 degrees | stays up | 8.2 degrees |
| show full body, vrma | 4.7 and 41 degrees | stays up | 8.5 degrees |
| shoot, vrma | 3.3 and 39 degrees | stays up | 8.9 degrees |
| peace sign, vrma | 7.2 and 62 degrees | stays up | 10.4 degrees |
| greeting, vrma | 5.3 and 46 degrees | falls at 0.5 s | 40.3 degrees |
| walk made in code, bvh | 3.2 and 13 degrees | stays up, pelvis down to 0.68 m | 6.0 degrees |

### Not verified by anything

- Recorded motion is the dog simulator's sixteen clips and seven vrma clips; no recorded motion capture bvh has been played (only one made in code), no walking command or the 774 MB planner runs, and the low latency and v1.1 variants are untried. Crouching and kneeling clips topple the G1.
- On its actuators alone (no policy) the robot holds targets but does not balance; a shove topples it, and only the assisted get up stands it again.
- Getting up uses an outside force on the pelvis that a real G1 does not have; no get up motion is learned or scripted.
- A follower copies rotations, so a body with other proportions keeps its own limb lengths: its feet may slide or sink a little against the robot's; no foot contact is enforced. Only the dog simulator's GLB person has been looked at, no VRM.
- Robots other than the G1 and the test model are untried, and so are textures in MJCF.
- Nobody has watched it at real frame rate in a visible browser; the checks are headless.

## Size budget

| file | gzip (measured) | ceiling |
|---|---|---|
| `dist/index.js` (main entry, imports external) | 11,756 bytes | 12,343 bytes |
| `dist/humanoid.iife.js` (single file build) | 23,663 bytes | 24,846 bytes |

Measured 2026-12-01 by `node tools/lint-packages.mjs` (gzip level 9) from the packed
tarball. Generated from `tools/size-budget.json`; CI fails when a file moves more than
5 percent from its row.
