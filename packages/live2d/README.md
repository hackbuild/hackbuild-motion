# @hackbuild/live2d

Show a Live2D Cubism model in a canvas and drive its expressions, motions, gaze and mouth.

[![npm](https://img.shields.io/npm/v/@hackbuild/live2d)](https://www.npmjs.com/package/@hackbuild/live2d) [![licence MIT](https://img.shields.io/badge/licence-MIT-blue)](../../LICENSE) ![gzip 17.2 kB measured](https://img.shields.io/badge/gzip-17.2%20kB-blue) ![types included](https://img.shields.io/badge/types-included-blue)

## What it does

- Opens a Cubism 3 or later model from a zip, a dropped folder or the URL of its `.model3.json`, and lists the files it names that are missing instead of failing.
- Draws it with a WebGL renderer written for this package: render order, opacity, multiply and screen colours, the normal, additive and multiplicative blend modes, and clipping masks through the stencil buffer.
- Plays `.motion3.json` motions (linear, bezier, stepped and inverse stepped segments, fades, loops, part opacity and pose groups) and `.exp3.json` expressions (add, multiply, overwrite).
- Blinks, breathes and plays the idle group on its own; turns toward a point; opens the mouth from a level you pass, such as a lip sync output.
- Leaves Live2D's own runtime, the Cubism Core, outside the package: it loads from cubism.live2d.com when a model opens, under Live2D's licence.

## Install

```sh
npm install @hackbuild/live2d
```

It has no dependencies. The Cubism Core is Live2D's and ships outside npm: `loadCubismCore` adds Live2D's script to the page from `https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js` the first time a model opens, and `onLicence` receives the line to show. Pass `url` to load it from your own copy, or `core` when it is already on the page.

## Quick start

```ts
import { createLive2D, filesFrom, modelFromFiles } from "@hackbuild/live2d";

const canvas = document.querySelector<HTMLCanvasElement>("canvas")!;
const input = document.querySelector<HTMLInputElement>("input[type=file]")!;

// a .zip of a cubism 3 or later model, or its folder (input webkitdirectory)
input.addEventListener("change", async () => {
  const source = await modelFromFiles(await filesFrom(input.files ?? []));
  const model = await createLive2D(canvas, source, { frame: "bust", onLicence: (line) => console.info(line) });
  model.expression(model.expressions[0] ?? null);
  model.look(0.3, 0.1);
  let t = 0;
  setInterval(() => model.mouth(0.5 + 0.5 * Math.sin((t += 0.4))), 60);
});
```

## Live example

The demo page opens a model you drop or link, with its expressions, motions, framing and mouth: [hackbuild-motion/live2d](https://hackbuild.github.io/hackbuild-motion/live2d/). No model ships with it, since Live2D's sample models carry Live2D's own licence.

In the suite the character app opens a Live2D model in its stage, its mouth on the speech: [hackbuild-suite character](https://hackbuild.github.io/hackbuild-suite/#/apps/character).

## Concepts

### the files

`filesFrom(fileList)` unpacks a single zip (stored and deflated entries, deflate through the browser's `DecompressionStream`) or keeps a folder's relative paths. `findModel` picks the `.model3.json` nearest the root and names a Cubism 2 model (`.moc`) or a lone `.moc3` plainly. `modelFromFiles` and `modelFromUrl` resolve every reference against the settings file's folder; a missing moc or texture is an error, a missing motion or expression goes into `missing`.

### one frame

Each frame starts from every parameter's default, then the playing motions (the old ones fading out under the new; their part opacities and blink and lip factors blend by each motion's fade), the pose, the expression, the blink on the model's `EyeBlink` group, a slow breath on the standard angle and breath parameters, the look target, the mouth on the `LipSync` group, physics on what those made, and values held with `set`, each clamped to its range. The Cubism Core then updates the meshes and the renderer draws them. A motion that does not loop starts its fade out before its end, and with autoplay an idle motion starts under it, so the two cross.

Each layer is its own export and runs without the core, for a page that draws with its own renderer: `Params` (the frame's values by id), `MotionPlayer` and `ExpressionPlayer` (what plays and its weights at a time), `applyMotions`, `PoseGroups`, `Physics`, and the idle parts `Blinker`, `breathAt` and `Gaze`. `createLive2D` wires them in the order above.

### physics

`Physics` runs a `.physics3.json`, written for this library from the file's fields: each setting is a chain of particles hung from a root. The inputs, each parameter mapped from its own range into the setting's normalization range, weighted and flipped by Reflect, move the root and tilt the direction the chain falls. The particles follow in Verlet steps at a fixed 60 Hz (Acceleration scales the pull, Delay slows the step, Mobility keeps that share of the velocity, each particle stays Radius from the one before), and the outputs set their parameters from a particle's angle against its parent, or its offset, times Scale at Weight. The chain rests along the direction its vertices are laid out, so a still head leaves the outputs at 0. Pass `physics: false` to leave it off.

### the renderer

Drawables are drawn in render order on premultiplied alpha. A drawable with masks first writes its mask meshes into the stencil where their alpha passes one half, then draws where the stencil is set, or where it is not for an inverted mask. `frame("bust")` fits the top half of the model's bounds; `frame("full")` fits all of it.

## API overview

| export | what it does |
|---|---|
| [`createLive2D`](../../docs/api/live2d/README.md#createlive2d) | open a model source on a canvas and start it |
| [`Live2DModel`](../../docs/api/live2d/README.md#live2dmodel) | expression, motion, mouth, look, set, frame, resize, update, dispose |
| [`modelFromFiles`](../../docs/api/live2d/README.md#modelfromfiles) | a model source from dropped files |
| [`modelFromUrl`](../../docs/api/live2d/README.md#modelfromurl) | a model source from a `.model3.json` URL |
| [`filesFrom`](../../docs/api/live2d/README.md#filesfrom) | a zip or a folder's files, by path |
| [`readZip`](../../docs/api/live2d/README.md#readzip) | stored and deflated zip entries |
| [`loadCubismCore`](../../docs/api/live2d/README.md#loadcubismcore) | add Live2D's Cubism Core to the page once |
| [`parseMotion`](../../docs/api/live2d/README.md#parsemotion) | a `.motion3.json` as curves |
| [`sampleMotion`](../../docs/api/live2d/README.md#samplemotion) | a motion's values and weights at a moment |
| [`parseExpression`](../../docs/api/live2d/README.md#parseexpression) | a `.exp3.json` |
| [`MotionPlayer`](../../docs/api/live2d/README.md#motionplayer) | which motions play and how they cross, by time |
| [`ExpressionPlayer`](../../docs/api/live2d/README.md#expressionplayer) | the expression shown and the ones fading out, by time |
| [`Params`](../../docs/api/live2d/README.md#params) | one frame's parameter values: mix, add, scale, blend, hold, clamp |
| [`PoseGroups`](../../docs/api/live2d/README.md#posegroups) | one part shown per pose group, a switch fading over the file's FadeInTime, linked parts following |
| [`Gaze`](../../docs/api/live2d/README.md#gaze) | where the model looks, eased |
| [`Physics`](../../docs/api/live2d/README.md#physics) | hair and cloth chains from a `.physics3.json` |
| [`Live2DError`](../../docs/api/live2d/README.md#live2derror) | a model this package cannot open, with the reason |

The full reference is in [docs/api/live2d](../../docs/api/live2d/README.md).

## Browser support

| feature | needs | notes |
|---|---|---|
| drawing | WebGL 1 with a stencil buffer | 60 frames a second for a 42 parameter model in headless Chrome on an Apple M1 (measured) |
| deflated zips | `DecompressionStream("deflate-raw")` | Chrome, Edge, Firefox and Safari 16.4 and later (vendor); otherwise drop the folder |
| the Cubism Core | a network fetch from cubism.live2d.com | or pass `url` or `core` |
| single file build | `dist/live2d.iife.js` | `HackbuildLive2d` global, runs from file://, the core still loads from Live2D |

## Errors and troubleshooting

| message | cause | what to do |
|---|---|---|
| `this is a cubism 2 model (.moc)` | the model is from Cubism 2 | export it from a Cubism 3 or later editor, or use a .moc3 model |
| `no live2d model here` | the drop holds no `.model3.json` | drop the zip or the whole folder |
| `the moc ... that the settings name is missing` | the `.moc3` is not where the settings say | keep the folder structure the model came in |
| `could not read ...moc3: it may be newer than the core` | the model needs a newer Cubism Core | load a newer core with `url` |
| `the cubism core did not load from cubism.live2d.com` | offline, or the site is blocked | serve the core yourself and pass `url` |

## Works with

- [@hackbuild/lipsync](../lipsync/README.md) gives the mouth level `mouth()` takes.
- [@hackbuild/motion-views](../motion-views/README.md) holds the character stage a Live2D model can stand in for.

## Changelog and licences

Changes are in the repository [CHANGELOG](../../CHANGELOG.md). Code is MIT ([LICENSE](../../LICENSE)); this README is CC-BY-4.0 with its code samples also MIT. The renderer, file reader, motion and expression players are written for this package from the published file formats; no Live2D framework code is used. The Cubism Core is Live2D's, under the Live2D Proprietary Software License Agreement, and loads from Live2D at run time; models carry their own licences.

## What is verified, and what is not

### Verified on this machine

| check | result |
|---|---|
| `npx vitest run packages/live2d` | 32 of 32 tests pass: a moc's format version, a model newer than the core named by its Cubism version, paths, a model by a relative url, a stored zip with a macOS folder skipped, a deflated entry, settings groups, model finding and its errors, a missing texture, each segment type, a free bezier, fades, loops, the three expression blends, a frame's params, motions crossing and an idle following, a short motion ending once, expressions fading out from where they were, parts and blink factors by fade, pose groups and their fade (0.1 s steps of a 0.4 s FadeInTime: the new part 0.25, 0.5, 0.75, 1, the old 1, 1, 0.5, 0, links alike; a link shared by two parts takes the more opaque), the blink, the gaze, the breath, physics inputs, rest, a swing that settles, a held tilt and Reflect, the fit (counted) |
| 0.3.0, physics on haru (4 chains: front, side and back hair, scarf), headless Chrome on an Apple M1 | a head turn swings the hair params to their stops and back past 0, settled within 0.03 by 2.4 s; the hair trails the head on screen (AngleX +30 moves the head 4.9 px left, a positive back hair value moves the hair 1.0 px right, and the turn gives a positive value first); still 60.5 frames a second (measured) |
| 0.5.0, six more of Live2D's sample models (Hiyori, Mark, Natori, Rice, Mao, Wanko; Cubism 3.0 to 5.0 mocs) on the motion site's page, beside Live2D's own web sample (Cubism SDK for Web 5-r.4, its framework unchanged) on the same files and Cubism Core 5.1.0, headless Chrome | each opens and draws as Live2D's runtime draws it: clipped eyes, hair shading, blush, Natori's credit tag, Wanko's base; Mao's second idle shows two spheres whose multiply and screen colours change, her first idle none, in both (looked at) |
| 0.5.0, Ren, a Cubism 5.3 sample (moc format 6) | refused before the core reads it: "Ren.moc3 is a cubism 5.3 model. the cubism core 5.1.0 opens models up to cubism 5.2." (Core 5.1.0 answers 5 for its newest format, measured; format 5 covers Cubism 5.0 to 5.2); Cubism 5.3 models need Cubism Core 6.0 (Live2D's current framework does too), and cubism.live2d.com serves 5.1.0 |
| 0.4.0, haru's Tap motion on the motion site's page, headless Chrome, frames from the page's own screencast | the clasped hands give way to the arms at the sides over about half a second, no frame with neither (looked at) |
| 0.3.0, a haru moc with 4,000 bytes overwritten | refused before the core reads it: "could not check ... damaged or newer than the core"; the sound moc opens and disposes (measured) |
| 0.2.0, split into one file per layer: haru again from its URL and from a zip, Cubism Core 5.1.0, headless Chrome on an Apple M1 | opens with the moc consistency check now run, expression f04 with the look and mouth, the Tap motion switching the arm pose group, 60 frames a second (measured) |
| 0.1.0: Live2D's sample model haru (Cubism 3, 42 parameters) from its URL and from a zip, Cubism Core 5.1.0 from cubism.live2d.com, headless Chrome on an Apple M1 | opens in 496 ms on the demo page, lists 8 files the copy lacks, draws clean edges and clipped eyes, expression f04 and the mouth show, the bust frame and the Tap motion play, 4,744 to 11,830 pixels change between frames 250 ms apart, 60 frames a second (measured) |

### Not verified by anything

- Physics is written from the file's fields, not from Live2D's runtime, and no reference ran beside it: the swing's strength and timing may differ from the Cubism Editor's preview (a quick head turn takes haru's hair to its stops). Wind and physics output types other than angle are untested on a real model.
- Pose groups switch when a motion more than half in raises a part. The fade (the new part in over FadeInTime, the old whole until the new is half in) is written from the format's description, not compared with Live2D's own runtime.
- Seven sample models have been opened (Cubism 3.0 to 5.0 mocs) and six compared by eye with Live2D's runtime, still frames only. Cubism 5.3 models do not open: they need Cubism Core 6.0 where cubism.live2d.com serves 5.1.0, and their blend modes and offscreen drawing are not in this renderer.
- Nobody has watched it at real frame rate in a visible browser; the checks are headless shots and pixel counts.
- Motion sound files and user data files are ignored.

## Size budget

| file | gzip (measured) | ceiling |
|---|---|---|
| `dist/index.js` (main entry, imports external) | 17,212 bytes | 18,072 bytes |
| `dist/live2d.iife.js` (single file build) | 16,157 bytes | 16,964 bytes |

Measured 2026-12-03 by `node tools/lint-packages.mjs` (gzip level 9) from the packed
tarball. Generated from `tools/size-budget.json`; CI fails when a file moves more than
5 percent from its row.
