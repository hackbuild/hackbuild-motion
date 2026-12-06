# Changelog

Versions follow semver per package; each package is published to npm under @hackbuild.

## 0.2.0 (unreleased)

### gait 0.1.5, the caller tunes the oscillator, 2026-12-06

- gait: `QuadrupedGait` takes `params` (relift, step time, step
  threshold, clearance scale, smoothstep swings) and `thresholds` (the
  Froude numbers for pace, trot and canter), with `setParams`,
  `setThresholds` and `setPaceBias` to change them live, `setWeights`
  for a gait mix of the caller's in place of the Froude choice, and
  `placeFeet` to stand with the feet where another source left them.
  `gaitParamsFor(legLength)` gives the defaults; `params` is a copy.
  A caller's mix drops negative and non finite entries and is scaled to
  sum to 1, and one with nothing left keeps the speed choice; a step
  time of 1 ms or less counts as 1 ms (a zero mix or step time froze the
  legs in review). The Froude state runs under a fixed mix too. The Rust `Gait` has
  `place`, `fixed_weights` and `GaitParams::smoothstep`. Defaults leave
  every trace as it was (the golden trace test). For the yard's gait,
  roadmap step 9.

### The same samples on macOS and linux, 2026-12-06

- organic 0.1.5: `sample.gamma` below shape 1 and
  `sample.truncatedPowerLaw` take their power from `Math.exp` and
  `Math.log`. V8 hands `Math.pow`, `**` and `Math.tanh` to the system
  math library, which differs between macOS arm64 and linux x64 in the
  last bit on some inputs; every other `Math` function agreed over
  200,000 seeded inputs each, on Chrome 150 and 158 (measured). A seeded
  run of the dog yard parted across the two from these. `Pink` doubles
  its time constants by multiplying. A test fails on any `Math.pow`,
  `**` or `Math.tanh` in the source. Samples drawn on macOS change in
  the last bit where the power moved; the Rust samplers are unchanged.
- presence 0.1.8, avatar-host 0.1.15, motion-views 0.1.14: pins only.

### Gaze on rigs that do not rest upright, 2026-12-03

- presence 0.1.7: `applyGaze` turned the neck and head about their
  parents' local axes and wrote each eye's rotation outright, which is
  right only when every parent frame is aligned with the character
  (audit I27). `captureGazeRest(rig, root)` reads, in the bind pose,
  each gazed bone's parent rest rotation relative to the character root
  and each eye's rest rotation; with `rig.rest` set, each turn is applied
  as C^-1 R C in the parent's frame and an eye turns from its own rest.
  Without it nothing changes, and on a normalized rig the result is the
  same to the bit. Tests turn a rig with arbitrary rest frames under a
  turned root and match a normalized one; the old turn misses by more
  than 0.05 rad.
- avatar-host 0.1.14: the body captures the rest frames when it loads,
  so gaze is on for every rig with a head and non VRM eyes are always
  driven (before, only rigs whose head, neck and eyes rested upright).
  The body's facing for gaze is read from the hips with their rest
  rotation taken out, so a hips bone that rests turned reads straight.
  Head levelling still needs an upright head.
- motion-views 0.1.13: takes presence 0.1.7 and avatar-host 0.1.14.

### Audit fixes: parent space, malformed motion, the VRM head, 2026-12-02

- rig 0.1.5, avatar 0.1.9: `normalizeHumanoid` measured the rest in world
  space and applied the fix under the model's parent, so a Z up model
  under a turned parent stood with up at -0.50 (audit I25). `restOf`
  takes a space to measure in, `normalizeHumanoid` measures in the
  parent's, and `applyRestFix` turns the arm and leg lifts in that space
  from local rotations, so a parent with a non uniform scale lifts the arm
  to 1.0 along x, not 0.94 (review). With `straightLegs` the feet stand on
  y = 0 again after the legs straighten; a 20 degree splay left them 5.4
  cm under it (review, older than this change). `headHeight` is read in
  the parent's space.
- avatar 0.1.9: the first person hider scaled three-vrm's normalized
  head, which three-vrm copies only rotations from, so nothing hid on a
  VRM (audit I26). A VRM result carries `skinHead`, the file's head
  bone, and the hider scales that. The avatar page's check now asks that
  a skin or a mesh follows the scaled bone and that its world scale drops
  a hundredfold; it read back the scale it had just set.
- retarget 0.3.2: a motion with no frames and a keyed bone, or a packed
  header claiming more frames than its bytes (2^30 wrapped the length
  check on wasm32), trapped the wasm, and the trap left the object
  borrowed (audit I28, review). Both read as rest or null now. A throw
  while building the second rig in `retargetClip`, `retargetAnimation`
  or `LiveRetarget` frees the first (audit I31).
- organic 0.1.4: `CascadeBank.velocity`, `stage` and `target` past the
  bank read 0 instead of trapping (audit I28).
- presence 0.1.6, lipsync 0.1.8, avatar-host 0.1.13, motion-views 0.1.12
  move pins. Tests fail on the old code for each fix.

### A head that follows a moving target, 2026-12-01

- presence 0.1.5: the gaze controller restarted its head latency (20 to
  50 ms) every frame the head goal moved more than 0.03 rad, and on the
  frame a wait ran out a new change restarted it before the waited goal
  reached the head; a target crossing the face at 2 rad/s left the head
  goal standing for up to 0.4 s (computed; audit I22). A goal now waits
  out the latency once, later goals replace it without a new wait, and a
  waited goal reaches the head first. Tests at 30, 60 and 144 fps fail on
  the old code, on either half of the fix alone and on a head that never
  moves. A goal that arrives while a wait runs takes what is left of it,
  so a glance can land sooner than 20 ms, and a seeded gaze draws one
  number fewer per such change (review). avatar-host 0.1.12
  and motion-views 0.1.11 move pins.

### Live2D: more sample models, a newer moc named, 2026-12-01

- live2d 0.5.0: six more of Live2D's sample models (Hiyori, Mark,
  Natori, Rice, Mao, Wanko) were opened on the demo page and compared
  by eye with Live2D's own web sample (SDK 5-r.4, Core 5.1.0) on the same
  files; each draws as Live2D's runtime does. Ren, a Cubism 5.3 model,
  was refused as "damaged or newer than the core"; `openModel` now reads
  the moc's format version from its header (`mocVersion`, exported) and
  says "Ren.moc3 is a cubism 5.3 model. the cubism core 5.1.0 opens
  models up to cubism 5.2.", from the core's `csmGetLatestMocVersion`
  (format 5 covers Cubism 5.0 to 5.2; 5.3 models need Cubism Core 6.0).

### lipsync takes any newer bellows, 2026-12-01

- lipsync 0.1.7: the optional peer is `bellows-voice >=0.7.3`, with no
  ceiling, and the `bellowsjs` peer is gone. lipsync imports nothing from
  bellows (it reads plans and frames by shape) and bellows-voice declares
  its own bellowsjs range, but 0.1.6 pinned both exactly, so a page with
  the newest bellowsjs (0.5.2) met an npm peer conflict (ERESOLVE,
  measured). bellows-voice 0.8.0 on bellowsjs 0.5.2 now installs beside
  it and its spans read as before (measured). On the npm CDN, the build
  of bellows-voice 0.8.0 imports bellowsjs 0.5.0, so the demo boots that
  copy. A tool test keeps every peer outside @hackbuild a range. avatar-host 0.1.11 and motion-views 0.1.10 move pins.

### Live2D pose switches fade, 2026-12-01

- live2d 0.4.0: a pose group switch fades over the pose file's
  FadeInTime (0.5 s when it gives none): the new part comes in over the
  old, which stays whole until the new one is half in, so overlapping
  arms are never both see through; parts in a Link follow their part.
  It switched at once before. `PoseGroups.apply(opacities, dt)`; with no
  `dt` a switch is whole at once, as before.

### VRM finger names, 2026-12-01

- rig 0.1.4: the mapper reads VRM 1.0's named finger segments (the
  thumb metacarpal, proximal and distal; the other fingers proximal,
  intermediate and distal). It took numbered segments only, so 28 of 30
  finger names on retarget's own reference skeleton went unmapped and a
  file with VRM style names lost its fingers; VRM models were unaffected,
  their humanoid map is used. A hand that names a thumb intermediate is
  read the VRM 0.x and Unity way, one segment up (review). retarget 0.3.1 carries it in its core;
  avatar 0.1.8, lipsync 0.1.6, avatar-host 0.1.10 and motion-views 0.1.9
  move their exact pins, no code changed.

### A rest built from the motion, 2026-12-01

- retarget 0.3.0: `restFromPose(skeleton, clip)` builds a T pose from a
  clip when the file rests in no pose a body stands in (a leg more than
  60 degrees off straight down), as the Bandai Namco Research motion
  sets do with every bone along its joint's local +X. The frame standing
  straightest on the file's world up is turned bone by bone, the
  shortest way, onto the T pose directions, so each limb keeps the
  motion's twist; rest translations and the clip stay the file's (review:
  the first cut took up from one frame's torso, which tilted a leaning
  walk onto a ramp, could pick a frame lying down, and moved the path). `restForRetarget` picks the rest a parsed file is measured by:
  a T pose kept in frame 0, a built one, or the file's. On a Bandai walk
  read onto a person and then as G1 joint angles, the fit went from 22.1
  to 4.5 degrees mean and the policy tracked it at 5.6 degrees (research
  probe, measured). The retarget example takes it for a dropped file.

### A frame rate kept on a slow device, and a camera that follows, 2026-12-01

- humanoid 0.8.0: `SonicDriver.advance(seconds, most)` adds at most
  `most` of the given time (default 0.1 s, as before); the rest counts
  as dropped in `pace`. A page that gave the driver a frame's real time
  ran up to five ticks a frame on a slow device and about halved its
  frame rate for little more real time (review); the motion demo page
  passes 0.05 s. The suite's page keeps the default, since drawing the
  person costs more there than the policy (measured both ways). `HumanoidView.worldOf(body)` gives a body's place in the
  scene, so a camera follows the robot without reaching into the view.
  The demo page's camera moves as the robot moves (a 2.5 m/s shove left
  it out of view) and shows the share of real time.

### The driver says when it runs slower than real time, 2026-12-01

- humanoid 0.7.0: `SonicDriver.pace` (a `Pace`, also exported) counts
  the time `advance` drops over its 0.1 s carry when inference outruns
  the frames: `share`, the part of the asked time that ran over about
  the last 2 s, and `lost`, the seconds dropped. The README's retarget
  path (bvh and vrma clips on the G1) ships with it.

### Recorded clips onto a body by your own clock, 2026-12-01

- retarget 0.2.0: `poseFrame(clip, scene, frame)` in `/three` puts one
  frame of a bound clip on a scene skeleton's nodes, as `toAnimationClip`
  played at that time would, with no mixer. With it a bvh or vrma clip,
  bound onto a person, is read frame by frame by humanoid's `PoseToRobot`
  and played by the G1 under GEAR-SONIC: six of the seven VRMA motion pack
  clips and a walk made in code stay up, 7.8 to 10.4 degrees mean tracking;
  the greeting topples it at 0.5 s (research probe, measured).

### Getting back up, and moves on the actuators, 2026-12-01

- humanoid 0.6.0: `Humanoid.getUp()` lifts a fallen robot with a helping
  hand (MuJoCo's external force on the root body: a spring and damper to
  standing height, a torque to upright with the heading kept, its weight
  held, letting go over the last 40 percent) while the actuators ease to a
  keyframe; `SonicDriver.getUp()` waits the policy through it and resumes
  from a fresh history. `Humanoid.play(motion, joints)` runs a motion on
  position actuators; `targetsOf(key)`. On the G1: back up from a 0.6 m/s
  fall on its actuators and from a 2 m/s fall under the policy, which then
  catches a 1 m/s shove, facing within 0.02 rad of where it faced after
  forward, backward and sideways falls (measured). An assist, not a learned
  get up.
- The demo page waves in place of raising an arm (on its actuators the
  arms only), and gets back up by itself a second after it falls; its own checks shove
  it over in both modes and pass.

### A person's clip played by the robot, 2026-12-01

- humanoid 0.5.0: `PoseToRobot` in `/three` reads a humanoid body's pose as
  robot joint angles, the inverse of `BodyFollow`, sharing its map and
  calibration (`BodyLink`); `Kinematics` (orientation only, from the model,
  with a damped chain solver inside joint ranges); `motionFromFrames` in
  `/sonic`. On the deploy G1 with the real weights, thirteen of the dog
  simulator's sixteen person clips play under the policy in place, the
  dance within 5.3 degrees; crouching and kneeling clips topple it
  (measured). The torso reads the top of the spine (`FollowMap.read`);
  a looping clip's closing frame is dropped. The quaternion helpers moved
  to quat.ts.

### Patch releases for the single file builds and docs, 2026-11-30

- rig 0.1.3, organic 0.1.3, environment 0.1.3, gait 0.1.4, ik 0.1.4,
  presence 0.1.4, avatar 0.1.7, retarget 0.1.4, avatar-host 0.1.9 and
  motion-views 0.1.8 carry the single file build's THREE check and the
  README rows that say how to set THREE (docs/concepts.md); lipsync 0.1.5
  moves its rig pin. No module code changed.
- READMEs link the suite's current pages (`#/lib/<id>`, `#/apps/<name>`,
  `#/recipes/...`) in place of the old bench routes that redirect there.
- humanoid's README, the root README and getting started describe the
  policy, moving references and the body follower; the demo page squats
  and waves with the policy, and its own check plays a squat.

### Moving references for the balance policy, 2026-11-30

- humanoid 0.4.0: `SonicDriver.play(motion)` feeds the encoder a motion's
  next second, ten frames 0.1 s apart with velocities; `stop()` holds, a
  new `reference` ends it. `squat()` and `wave()` for the G1 and
  `referenceFrames` in `/sonic`. On the deploy G1 with the real weights a
  squat tracks within 2.8 degrees, a wave's elbow at about 70 percent of
  its range, and a 1 m/s shove mid squat is caught (measured).
- sonic.ts split by concern into sonic-tables.ts (constants), sonic-obs.ts
  (observations) and sonic-motion.ts (motions); the `/sonic` exports are
  the old ones plus the three functions and their four types.
- `reset()` ends a playing motion (the reference back to the standing
  angles); a restart during an awaited tick starts at 0; a period or rate
  that is not positive is refused; the wave's swing stays inside the
  elbow's range.

### A body that follows the robot, 2026-11-30

- humanoid 0.3.0: `BodyFollow` in `/three` drives a humanoid body (VRM 1.0
  bone names, as `@hackbuild/avatar` loads one) from the robot: the limbs
  are first turned to the robot's zero pose, then each bone takes the turn
  its robot body has made since, and the hips travel with the pelvis at the
  body's scale. `G1_FOLLOW` maps the G1; `restPoses` gives every body's pose
  at qpos0 from the model alone. The original bridge copied world
  orientations onto local bones; this works in the body's root space.

### Single file builds and three.js, 2026-11-30

- three 0.160 and later ship no classic script that sets a `THREE`
  global. The single file builds of the ten packages with three.js parts
  now read `globalThis.THREE` and, when it is missing, stop with a message
  that names the fix instead of a ReferenceError. docs/concepts.md shows the
  page: a module script that sets `globalThis.THREE`, then the build with
  `defer`. The browser check loads three that way (over http with CORS)
  and also opens each such build with no `THREE`. Each package carries this
  from its next release; humanoid 0.2.2 is the first.
- humanoid 0.2.2: doc comments on `SonicOptions.decoder` and `fetch`.
- organic's README said its single file build needs `THREE`; it needs
  nothing on the page.

### Physics humanoid, 2026-11-30

- humanoid 0.2.1, fixes from an independent review: unnamed parts were
  all named "emsc" (names now come from the model's name table); tendon
  actuators were taken as driving the free joint; a running `moveTo`
  overwrote every target and a `run` controller's output; a NaN frame
  froze the clock; a reset or dispose while the policy awaited inference
  applied stale actions or threw; servo actuators were not refused by
  the policy driver; poses were stale after the driver's reset (new
  `forward()`); time given while a tick ran was dropped; relative URLs
  for MuJoCo and onnxruntime threw; references in single quotes, cube
  texture faces and `..` paths were missed and commented out tags were
  read; a geom's own colour lost to its material. The demo disposes the
  model when the policy fails to load. 18 tests, was 14.

- humanoid 0.2.0: `@hackbuild/humanoid/sonic` runs NVIDIA's GEAR-SONIC
  whole body controller on the G1 deploy model, written from the
  published deployment description and parameters, its open details
  settled by trial (only one of seven guesses stands). The G1 stands,
  holds a crouch and a raised arm, and steps to catch a 1 m/s shove, at
  60 frames a second in headless Chrome, 5.7 ms a policy tick (measured).
  `fetchModel` takes an `assetBase` for meshes on another host;
  `Humanoid` gains `run` and `address`. Weights load from Hugging Face.

- humanoid 0.1.0, new: MuJoCo (Google DeepMind's single threaded
  WebAssembly build, loaded at run time, never bundled) runs a robot from
  its MJCF files read from a URL or a dropped folder; joint targets go to
  its position actuators, keyframes reset it, a push shoves it, body poses
  come out, and a three.js view draws it. The Unitree G1 from MuJoCo
  Menagerie is named as a ready robot, its files loaded from GitHub; it
  stands on its keyframe at 0.792 m (measured). No policy runs yet.

### Live2D physics, 2026-11-30

- live2d 0.3.0: `.physics3.json` runs (`Physics`, on by default,
  `physics: false` to leave it off), written from the file's fields:
  pendulum chains driven by the head and body that swing and settle; on
  haru the hair trails the head at 60 frames a second (measured).
  `value(id)` reads a parameter after a frame. Review fixes: an idle
  starting under a fading motion no longer switches the arm pose or the
  blink at once (parts and the EyeBlink and LipSync factors now blend by
  each motion's fade, `applyMotions`); an expression replaced before it
  faded in fades out from the weight it reached, so fast switches do not
  stack; a motion shorter than its fades ends once instead of restarting
  every frame. Since 0.2.0 every replaced motion fades out, where 0.1.0
  cut all but the last one off.

### One file per concern, 2026-11-30

- live2d 0.2.0: the model loop is split into `Params`, `MotionPlayer`,
  `ExpressionPlayer`, `PoseGroups`, the idle parts (`Blinker`, `breathAt`,
  `Gaze`), a canvas `View` and the zip reader, each exported and tested
  without the core. A motion's end now crosses into the idle instead of
  dipping to the defaults, every replaced expression fades out, the moc
  consistency check runs (it was read from the wrong place and skipped),
  and `dispose` frees the moc.
- avatar 0.1.6: the three.js entry is split into materials, files,
  humanoid, wardrobe, expressions, first person and load. lipsync 0.1.4:
  events, timeline, level, driver and output. motion-net 0.2.4: the gait
  host's contract, tuning, playback and math, and the engine's page side
  in `predictor.ts`. presence 0.1.3: clips, the player and the head level.
  motion-views 0.1.7: the speech audio routing in `audio.ts`. The public
  exports are the same; avatar-host 0.1.8 and motion-views move their pins.

### Live2D, 2026-11-30

- live2d 0.1.0, new: Live2D Cubism 3 and later models from a zip, a
  folder or a `.model3.json` URL, drawn by a WebGL renderer written here
  (render order, blend modes, multiply and screen colours, stencil
  clipping masks), with motion3 and exp3 players, blink, breath, look
  and a mouth level. Live2D's Cubism Core loads from cubism.live2d.com
  at run time and is never bundled. Physics is not run.

### Option docs, 2026-11-29

- every option of `@hackbuild/avatar` (`LoadOptions`), `@hackbuild/retarget`
  (`Skeleton`, `Clip`), `@hackbuild/ik` (`ChainOptions`), `@hackbuild/gait`
  (`SteerParams`), `@hackbuild/lipsync` (`LipSyncOptions`),
  `@hackbuild/motion-match` (`MatcherOptions`) and `@hackbuild/motion-net`
  (`LoadOptions`) carries a doc line with its unit and default, and every
  Vue prop of `@hackbuild/motion-views` one too. Patch releases: avatar
  0.1.5, retarget, ik, gait, lipsync and motion-match 0.1.3, motion-net
  0.2.3; avatar-host 0.1.7 and motion-views 0.1.6 move their pins.

### Follow camera switch, 2026-11-24

- `@hackbuild/avatar-host` 0.1.3: `FollowOptions.follow` (default true)
  and `AvatarStage.setFollow(on)` turn the follow camera off and on.

### Previews and MMD models, 2026-11-24

- `@hackbuild/avatar` 0.1.2: new `/mmd` subpath, `loadMmd` for a dropped
  PMX or PMD file as a three-vrm `VRM`, the parser `@moeru/three-mmd` an
  optional peer imported on first use, rigid bodies as spring bones, the
  result flagged `local`. `normalizeHumanoid` takes `unit` and `deform`.
- `@hackbuild/avatar-host` 0.1.2: new `/thumbs` subpath, clip and avatar
  previews on a paced background queue.

### Patch releases, 2026-11-24

- every package one patch up (0.1.0 to 0.1.1, motion-net 0.2.0 to
  0.2.1): the tarball gains `how.ts`, the shared how to use record, and
  internal pins move with it.

### Motion formats, 2026-11-24

- `@hackbuild/retarget`: VMD legs keyed only by foot IK bones are solved
  in the crate (two bone IK, knee toward the facing, foot keeps the IK
  bone's rotation, clamped out of reach), with the golden trace extended.
  New `/formats` subpath: `readVmd` and `faceTracks` (morph keys to
  expression tracks for presence clips), `parseVpd` with the posing tool
  JSON sniff, `parseUnityAnim` and `convertUnityGeneric`. `/three` gains
  `readVrma`, `pickTake` and `firstPlayable`. Unity humanoid muscle clips
  are refused with a reason; see the README.

### Face driver and rest stance, 2026-11-24

- `@hackbuild/presence`: `Face`, one owner for every expression weight:
  moods eased at rate 8, resting weights (happy 0.25, relaxed 0.3,
  vendor), the lid from `Blink` or gaze, speech mouth shapes first, clip
  face tracks at the larger of clip and mood. `Clip` gains optional
  `faces`; `ClipPlayer.faces` holds the frame's weights by layer weight.
  `restStance` and `restStanceFromThree` lower the arms for a body with
  no idle clip.
- `@hackbuild/avatar-host`: `Body` writes its face through `Face` and
  stands in the rest stance (`stance`, `restingFace` options).

### Environment, 2026-11-24

- `@hackbuild/avatar-host`: the environment slot. `stage.environment` and
  `showEnvironment` show a scene with ticketed loads, the body casting a
  shadow, the plain lights off and the pixel ratio capped at 1.5; the
  element takes an `environment` attribute. The example page has a
  studio light toggle and two browser checks for it.

- `@hackbuild/environment`: new package. Studio, room, cafe and outdoors
  layouts as data with the files each needs (`needsOf`, `missingFor`);
  only the studio works with no file. `loadEnvironment` loads fully before
  `attach`, turns an HDRI so its brightest point sits behind the key
  light, bakes a light probe normalized to mean radiance 1, and restores
  tone mapping on dispose. `assemble` merges a kit set by material.
  Bundles no HDRI and no model.

### Model pack repair, 2026-11-24

- `@hackbuild/avatar`: `normalizeHumanoid` bakes units into the model
  (`bakeScale`); the wrapper group keeps facing and floor at scale 1.
  `managerForFiles` adds a picking texture loader (`userData.ready`,
  `userData.file`, TGA) and guards `decodeURIComponent`. `fillMaps` fills
  missing color maps from a UV tile owner, a name match or a sibling image
  at coverage 0.6 or more (vendor), and `RepairReport` gains `byTile`,
  `byName`, `byCoverage` and `misses`. FBX meshes stored hidden start
  hidden (`hiddenInFile`, `applyStartingVisibility`). `TextureIndex`
  splits words on Unicode letters and digits and never matches a sphere
  map as a color. `/vrm` gains `toVrm`, a three-vrm `VRM` around a GLB or
  FBX avatar.
- `@hackbuild/presence`: `applyGaze` keeps eye bones inside 12 degrees
  sideways and 8 up and down by default (`eyeLimitDeg`, vendor).

### hackbuild-ui pin, 2026-11-23

- examples: hackbuild-ui 0.4.4 to 0.5.0 at commit 5211c3a, pinned by
  hackbuild-ui `tools/pin-ui.mjs`; `tools/vendor/hackbuild-ui.pin` records
  version, commit and sha-256, and `npm run ui:check` (run in CI before
  `npm ci`) checks the tarball, SHA256SUMS, package.json and the lockfile
  against it.

### Release readiness, 2026-11-23

- ci: `packages` job packs every package and runs the files allowlist,
  manifest, peer, publint, attw and gzip size budget checks
  (`tools/lint-packages.mjs`, `tools/size-budget.json`); README size
  tables are generated from the budget. `browser` job loads each single
  file build from file:// in headless Chrome, three.js first for the
  adapters. The `unit` job summary names every skipped test.
  `tools/lint-authors.mjs` checks package.json and Cargo.toml authors.
  `rust-toolchain.toml` pins Rust 1.95.0.
- Every tarball shipped `dist/.tsbuildinfo`; the build info now sits
  beside each tsconfig.
- Changesets for versions and package changelogs; `release.yml` runs on
  manual dispatch only, packs and uploads the tarballs, and publishes
  nothing.
- Verified on macOS 12: publint and attw clean on all eleven tarballs,
  all eleven single file builds load in headless Chrome, cargo tests
  on 1.95.0. Not verified until the push: the Linux runner.

- `@hackbuild/motion-net`: rewritten under MIT from a functional
  specification and the published paper; the earlier CC BY-NC version is
  removed. Weight loader with format checks, the forward pass on wasm
  SIMD128, a blob worker with an in page fallback, and `QuadrupedHost`, a
  gait backend over the published quadruped network. Weights stay CC
  BY-NC 4.0, loaded at run time.
- Example pages: restyled on the hack.build design system, hackbuild-ui
  0.4.4 vendored pinned by commit in `tools/vendor` with its sha-256
  checked in CI, fonts inlined so the pages open offline. Mobile first:
  the viewport sits above the controls on a phone, one finger orbits and
  two pinch zoom, controls take 44 px rows and 16 px fields, a drop zone
  opens the file picker on tap, and the avatar and lipsync pages frame the
  face on a viewport under 641 px. The dark scene branch is gone.

## 0.1.0 (unreleased)

### Live2D, 2026-11-30

- live2d 0.1.0, new: Live2D Cubism 3 and later models from a zip, a
  folder or a `.model3.json` URL, drawn by a WebGL renderer written here
  (render order, blend modes, multiply and screen colours, stencil
  clipping masks), with motion3 and exp3 players, blink, breath, look
  and a mouth level. Live2D's Cubism Core loads from cubism.live2d.com
  at run time and is never bundled. Physics is not run.

- repository scaffold: rules, hooks, voice and commit linters, CI.
- build tools: `tools/build-wasm.mjs` (wasm-pack, inlined base64) and
  `tools/build-package.mjs` (tsc, wasm copy, single file IIFE).
- `@hackbuild/organic`: halflife springs (exact and fast), spring damper
  with damping ratio, vector and quaternion springs, spring banks, offset
  inertialization for rotations and positions, OU and pink noise, samplers,
  Mulberry32 seeded stream shared bit for bit by Rust, wasm and TypeScript,
  minimum jerk curves, body clock, three.js `PoseInertializer`.
- `@hackbuild/rig`: humanoid bone name mapper without per rig tables
  (chain shifts, depth assigned spine, numbered fingers, MMD dialect,
  report of missing, unmapped, helper and ambiguous bones), limb chains for
  non humanoids, rest analysis (facing, units, floor, A pose), reference
  humanoid, the expression and viseme table (VRM, ARKit 52, Oculus 15),
  three.js `mapObject3D`, `chainsOf`, `restOf`, `applyRestFix`.
- `@hackbuild/ik`: two bone analytic IK with pole and soft reach, FABRIK
  with cone and hinge limits, CCD, segment deltas, clamped look at chains,
  eye direction clamp, hand frame and finger curl, contact locking and
  pelvis drop, three.js `solveTwoBone`, `solveChain`, `lookAtChain`,
  `curlFingers`, `FootLock`.
- `@hackbuild/gait`: footfall tables for four and six legs, Froude gait
  selection with hysteresis and pace bias, leg oscillator with landing
  prediction, minimum jerk swings, step in place and a stop that lets
  swings land, body dynamics (postures, terrain, bob, lean, load shift,
  breathing, sway), tail wag modes, ear springs, potential field steering,
  the locomotion backend interface, three.js `measureQuadruped` and
  `driveQuadruped`.
- `@hackbuild/retarget`: `HumanoidMotion` interchange format with a
  binary pack, rest aligned retargeting between any mapped rigs (facing,
  units, A pose), first frame rest detection, floor settling, BVH and VMD
  readers, motion tags, three.js `retargetAnimation`, `LiveRetarget`,
  `skeletonFromObject3D`, `sampleAnimationClip`, `toAnimationClip`.
- `@hackbuild/rig`: `./bones` and `./expressions` subpath exports.
- `@hackbuild/ik`: look at keeps its side past 2.2 rad on an atan2 sign
  flip and hands targets behind to body turning (`behind`, `bodyYaw`).
- `@hackbuild/gait`: one `MotorState` filled by every motor source, with a
  source label, and `PhaseEstimator` for phase from touchdown timing.
- build order fixed (rig before retarget), tsbuildinfo kept in `dist`, and
  a test that no package source keeps module scope three.js scratch objects.
- `@hackbuild/motion-net`: runtime for dense stacks and codebook matching
  networks (estimator, denoiser, FiLM decoder) with SIMD128 kernels in
  wasm, f64 or f32 accumulation, a WGSL WebGPU path, a blob worker with an
  in page fallback, weight fetch with SHA-256 and Cache Storage, licence
  notices; `CodebookGait`, a quadruped gait host over the published
  network (request time stamps, blend from arrival, per sequence
  playheads, staleness health, coast past the end, turn in place, partial
  decode) filling gait's `MotorState`, and `NeuralFallback` with a 2 s
  procedural hold. Bit equal to an earlier implementation on the quadruped weights
  with f64 sums. No weights in the repository.
- `@hackbuild/motion-match`: feature database, bounding box search
  matching brute force, inertialized transitions, synthetic gait clips,
  gait backend contract; native and wasm bit identical.
- `@hackbuild/presence`: gaze with aversion and seam hold, blink, breath,
  idle scheduler, point, reach and throw timing, layered clip player with
  loop seam and idle handback, head level.
- `@hackbuild/avatar`: VRM (optional three-vrm peer), Mixamo, UAL, GLB
  and FBX loading into the normalized humanoid space; material and texture
  repair; wardrobe slots, alternate garments and part toggles; expression
  binding; first person head hide; redistribution gate.
- `@hackbuild/lipsync`: viseme timeline from word, phoneme or viseme
  events with coarticulation by dominance; audio level and band fallback;
  output to VRM, Oculus or ARKit.
- `@hackbuild/bake`: GLB optimize with texture hooks, clip packs with
  error, seam and contact reports, assets.lock.json writer and checker,
  native CLI and wasm.
- build: `tools/build-package.mjs` runs a package's `scripts/prebuild.mjs`
  and copies `src/generated` into `dist`; `docs/browser-checks.md` lists
  the browser checks that have not run.
