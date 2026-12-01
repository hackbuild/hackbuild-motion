# @hackbuild/humanoid

Run a physics humanoid in the page: MuJoCo simulates a robot from its MJCF files, and you set its joint targets, shove it and draw it.

[![npm](https://img.shields.io/npm/v/@hackbuild/humanoid)](https://www.npmjs.com/package/@hackbuild/humanoid) [![licence MIT](https://img.shields.io/badge/licence-MIT-blue)](../../LICENSE) ![gzip 5.7 kB measured](https://img.shields.io/badge/gzip-5.7%20kB-blue) ![types included](https://img.shields.io/badge/types-included-blue)

## What it does

- Loads MuJoCo, Google DeepMind's WebAssembly build (`@mujoco/mujoco`, single threaded, so the page needs no cross-origin isolation), at run time: from a factory your bundler imports, or from a URL. It is never bundled.
- Reads a robot from the URL of its MJCF or from a dropped folder, with every file the MJCF names (includes, meshes, textures), keyed the way MuJoCo's virtual file system asks for them; files that do not arrive are listed.
- Steps the robot at the model's own timestep however the page's frames fall, resets it to a keyframe, writes joint targets to its position actuators, holds its current pose, shoves it, and reads any body's world pose.
- Draws it in three.js from the `./three` subpath: one mesh per visible geom, MuJoCo's meshes shared, turned from MuJoCo's z up into y up with the robot facing +Z.
- Names the Unitree G1 (29 joints) from MuJoCo Menagerie, pinned to one commit, as a ready robot; its files load from GitHub at run time.

## Install

```sh
npm install @hackbuild/humanoid
```

It has no dependencies. MuJoCo and three.js are optional peers: install `@mujoco/mujoco` to import its factory, or let `loadMujoco` load it from `https://cdn.jsdelivr.net/npm/@mujoco/mujoco@4.0.1/mujoco.js`, with `mujoco.wasm` read beside it. `onLicence` receives the line to show. The G1's files come from GitHub when you load it.

| download | size |
|---|---|
| mujoco.wasm | 11.2 MB, 2.8 MB gzip (measured) |
| the G1's meshes | 19.7 MB (vendor) |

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

The demo page loads MuJoCo and the G1 when you press load, then stands it, crouches it, raises an arm and shoves it: [hackbuild-motion/humanoid](https://hackbuild.github.io/hackbuild-motion/humanoid/).

## Concepts

### the runtime

MuJoCo is Google DeepMind's physics engine, compiled to WebAssembly and published as `@mujoco/mujoco` under Apache-2.0. This package uses its single threaded build and never ships it. Every handle MuJoCo makes lives on the wasm heap, so `Humanoid.dispose()` frees the model and its data.

### the files

An MJCF names other files relative to its compiler's directories: `meshdir` or `assetdir` for meshes, `texturedir` for textures, and includes by their own path. `fetchModel` reads the main file, follows includes, then fetches every named file beside the main one; `filesFrom` does the same over a dropped folder, taking the MJCF with a worldbody that no other file includes as the main one.

### the robot

`Humanoid.open` compiles the files in MuJoCo's virtual file system. `targets` is the actuators' control array, a live view: for a position actuator it is the joint's target angle. `moveTo` eases targets in over simulated time; a sudden jump can topple a robot that a ramp of half a second leaves standing. `step(seconds)` runs whole timesteps and carries the remainder, at most 0.1 s a call, so a slow frame does not run away. Poses come back in MuJoCo's frame: z up, meters, quaternions w x y z.

## API overview

| export | what it does |
|---|---|
| [`loadMujoco`](../../docs/api/humanoid/index.md#loadmujoco) | load MuJoCo once, from a factory or a URL |
| [`fetchModel`](../../docs/api/humanoid/index.md#fetchmodel) | a robot's files from the URL of its MJCF |
| [`filesFrom`](../../docs/api/humanoid/index.md#filesfrom) | a robot's files from a dropped folder |
| [`referencedFiles`](../../docs/api/humanoid/index.md#referencedfiles) | the includes and files one MJCF names |
| [`Humanoid`](../../docs/api/humanoid/index.md#humanoid) | step, reset, targets, moveTo, hold, push, poses, dispose |
| [`G1`](../../docs/api/humanoid/index.md#g1) | the Unitree G1 from MuJoCo Menagerie: url, joints, keyframe, licence |
| [`HumanoidView`](../../docs/api/humanoid/three.md#humanoidview) | the robot in three.js, from `@hackbuild/humanoid/three` |
| [`HumanoidError`](../../docs/api/humanoid/index.md#humanoiderror) | a model or runtime this package cannot open, with the reason |

The full reference is in [docs/api/humanoid](../../docs/api/humanoid/README.md).

## Browser support

| feature | needs | notes |
|---|---|---|
| MuJoCo | WebAssembly, a network fetch or the installed package | 206 ms to load from a local copy in headless Chrome on an Apple M1 (measured) |
| stepping | nothing more | 0.084 ms per 2 ms step for the G1, about 24 times real time (measured) |
| drawing | three.js 0.186 or later, WebGL | the G1 draws 35 meshes |
| single file build | `dist/humanoid.iife.js` | `HackbuildHumanoid` global with `THREE` from the page; MuJoCo still loads from its URL |

## Errors and troubleshooting

| message | cause | what to do |
|---|---|---|
| `mujoco did not load from ...` | offline, or the URL is blocked | install `@mujoco/mujoco` and pass its factory, or serve it and pass `url` |
| `mujoco could not compile the model: ...` | a named file is missing or the MJCF is invalid | keep the robot's folder structure; the message names files that did not arrive |
| `the model has no keyframe ...` | a keyframe name the model lacks | use one from `keyframes` |
| `no mjcf here` | the drop holds no MJCF with a worldbody | drop the robot's whole folder |

## Works with

- [@hackbuild/avatar](../avatar/README.md) loads the VRM a later release will move with the robot's bodies.
- [@hackbuild/environment](../environment/README.md) gives the robot a lit set to stand in.

## Changelog and licences

Changes are in the repository [CHANGELOG](../../CHANGELOG.md). Code is MIT ([LICENSE](../../LICENSE)); this README is CC-BY-4.0 with its code samples also MIT. MuJoCo is Google DeepMind's, Apache-2.0, and loads at run time. The G1 model and meshes are from MuJoCo Menagerie under BSD-3-Clause, copyright Unitree Robotics, and load at run time; robots you bring carry their own licences.

## What is verified, and what is not

### Verified on this machine

| check | result |
|---|---|
| `npx vitest run packages/humanoid` | 7 of 7 tests pass on MuJoCo 4.0.1 in node: references and compiler directories, a dropped folder with an include and a missing mesh, compiling through the virtual files, names, uneven frames stepped at the timestep, a fall under gravity, a keyframe's pose and controls, an actuator reaching its target, an eased move, hold, a push, the compile error naming missing files, the three.js view's meshes and their motion (counted) |
| the G1 from MuJoCo Menagerie in headless Chrome on an Apple M1 | MuJoCo loads in 206 ms, the G1's 36 files (19.7 MB) arrive in 886 ms with none missing, it compiles with 29 actuated joints and draws 35 meshes; on its stand keyframe the pelvis holds 0.792 m for 5 s; 0.084 ms per step (measured) |
| the demo page's own check, headless, MuJoCo from jsDelivr | loads in 362 ms, the G1's files in 528 ms; it stands at 0.792 m and eases into a crouch at 0.671 m at 59.9 frames a second (measured) |
| crouches and shoves on the G1 in node | eased over 0.5 s or more, crouches from hips -0.2 to -0.6 radians all hold (pelvis 0.778 to 0.671 m); the same targets set at once topple it at two depths of five; a 0.3 m/s shove topples it (measured) |

### Not verified by anything

- No learned policy runs yet: the robot holds whatever targets it is given and does not balance by itself; a hard push can topple it.
- No VRM follows the robot yet.
- Robots other than the G1 and the test model are untried, and so are textures in MJCF.
- Nobody has watched it at real frame rate in a visible browser; the checks are headless.

## Size budget

| file | gzip (measured) | ceiling |
|---|---|---|
| `dist/index.js` (main entry, imports external) | 5,733 bytes | 6,019 bytes |
| `dist/humanoid.iife.js` (single file build) | 7,248 bytes | 7,610 bytes |

Measured 2026-11-30 by `node tools/lint-packages.mjs` (gzip level 9) from the packed
tarball. Generated from `tools/size-budget.json`; CI fails when a file moves more than
5 percent from its row.
