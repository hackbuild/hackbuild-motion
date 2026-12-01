# sonic

## Classes

### Sonic

The loaded policy: an encoder and a decoder session. Drive a G1 with [Sonic.drive](#drive).

#### Properties

| Property | Modifier | Type |
| ------ | ------ | ------ |
| <a id="property-ort"></a> `ort` | `readonly` | [`Ort`](#ort) |

#### Methods

##### act()

```ts
act(encoderIn, history): Promise<Float32Array<ArrayBufferLike>>;
```

The decoder's actions (policy order) for one tick.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `encoderIn` | `Float32Array` |
| `history` | [`SonicHistory`](#sonichistory) |

###### Returns

`Promise`\<`Float32Array`\<`ArrayBufferLike`\>\>

##### dispose()

```ts
dispose(): Promise<void>;
```

###### Returns

`Promise`\<`void`\>

##### drive()

```ts
drive(sim): SonicDriver;
```

A driver for a G1 whose 29 joints are on motor actuators (the [G1\_SONIC](#g1_sonic) model).

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `sim` | [`Humanoid`](index.md#humanoid) |

###### Returns

[`SonicDriver`](#sonicdriver)

##### load()

```ts
static load(o?): Promise<Sonic>;
```

Loads onnxruntime-web and both policy files.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `o?` | [`SonicOptions`](#sonicoptions) |

###### Returns

`Promise`\<[`Sonic`](#sonic)\>

***

### SonicDriver

Runs the policy on one robot: 50 ticks a second, the PD loop at every timestep between.

#### Constructors

##### Constructor

```ts
new SonicDriver(sonic, sim): SonicDriver;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `sonic` | [`Sonic`](#sonic) |
| `sim` | [`Humanoid`](index.md#humanoid) |

###### Returns

[`SonicDriver`](#sonicdriver)

#### Properties

| Property | Modifier | Type | Default value | Description |
| ------ | ------ | ------ | ------ | ------ |
| <a id="property-inferencems"></a> `inferenceMs` | `public` | `number` | `0` | Milliseconds the last tick's inference took (measured). |
| <a id="property-pace"></a> `pace` | `readonly` | [`Pace`](index.md#pace) | `...` | The share of the time given to [advance](#advance) that ran: under 1 when inference outruns the frames and time over the 0.1 s carry is dropped, so the robot moves slower than real time. |
| <a id="property-sim"></a> `sim` | `readonly` | [`Humanoid`](index.md#humanoid) | `undefined` | - |

#### Accessors

##### gettingUp

###### Get Signature

```ts
get gettingUp(): boolean;
```

True while [getUp](#getup) lifts the robot and the policy waits.

###### Returns

`boolean`

##### motionTime

###### Get Signature

```ts
get motionTime(): number;
```

Seconds into the playing motion, 0 when none plays.

###### Returns

`number`

##### playing

###### Get Signature

```ts
get playing(): boolean;
```

Whether a motion is playing.

###### Returns

`boolean`

##### reference

###### Get Signature

```ts
get reference(): number[];
```

The reference pose the policy tracks, absolute angles in the model's joint order: the standing
angles by default, or where a playing motion is now. Setting it ends a motion.

###### Returns

`number`[]

###### Set Signature

```ts
set reference(pose): void;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `pose` | `number`[] |

###### Returns

`void`

#### Methods

##### advance()

```ts
advance(seconds, most?): Promise<number>;
```

Advances by `seconds` in whole ticks, carrying the rest, at most 0.1 s of carry. A call while a tick
runs adds its time to the carry and returns 0. Returns the ticks run; 0 once the robot is disposed.
`most` is the most of `seconds` one call adds (default 0.1 s): a page on a slow device that would
rather keep its frame rate passes less, such as 0.05, and the time it leaves out counts as dropped
in [pace](#property-pace).

###### Parameters

| Parameter | Type | Default value |
| ------ | ------ | ------ |
| `seconds` | `number` | `undefined` |
| `most?` | `number` | `0.1` |

###### Returns

`Promise`\<`number`\>

##### getUp()

```ts
getUp(seconds?): void;
```

Gets the robot back up after a fall: the policy pauses and the motors hold the standing angles
while Humanoid.getUp lifts the robot to standing height and turns it upright over `seconds`;
then the policy takes over again from a fresh history. A playing motion ends; the reference goes
back to the standing angles.

###### Parameters

| Parameter | Type | Default value |
| ------ | ------ | ------ |
| `seconds?` | `number` | `2.5` |

###### Returns

`void`

##### play()

```ts
play(motion): void;
```

Plays a moving reference from its start: each tick the encoder reads its next second as ten
frames 0.1 s apart, with velocities. On the G1 a squat tracks within 2.8 degrees on average and a
wave's elbow swings about 70 percent of its range (measured). Setting `reference` or `stop` ends it.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `motion` | [`Motion`](#motion) |

###### Returns

`void`

##### reset()

```ts
reset(): void;
```

The robot back at the standing angles, upright at the origin, and the history primed. A playing motion ends there, the reference back at the standing angles; a still reference is kept.

###### Returns

`void`

##### state()

```ts
state(): SonicState;
```

The robot's state this tick, in the policy's order.

###### Returns

[`SonicState`](#sonicstate)

##### stop()

```ts
stop(): void;
```

Ends a motion, holding the pose it had reached.

###### Returns

`void`

##### tick()

```ts
tick(): Promise<void>;
```

One control tick: the policy's actions to joint targets, then the PD loop for one tick of timesteps. A tick that a reset or dispose overtakes does nothing more.

###### Returns

`Promise`\<`void`\>

***

### SonicHistory

Ten ticks of state and actions, oldest first, laid out as the decoder reads them.

#### Constructors

##### Constructor

```ts
new SonicHistory(): SonicHistory;
```

###### Returns

[`SonicHistory`](#sonichistory)

#### Methods

##### add()

```ts
add(s, lastAction): void;
```

Adds a tick's state, with the actions the last tick produced.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `s` | [`SonicState`](#sonicstate) |
| `lastAction` | `ArrayLike`\<`number`\> |

###### Returns

`void`

##### decoderInput()

```ts
decoderInput(token): Float32Array;
```

The decoder's 994 inputs: the token, then each history oldest first.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `token` | `ArrayLike`\<`number`\> |

###### Returns

`Float32Array`

##### prime()

```ts
prime(s): void;
```

Fills all ten ticks with one state and zero actions.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `s` | [`SonicState`](#sonicstate) |

###### Returns

`void`

## Interfaces

### FramesOptions

Options for [motionFromFrames](#motionfromframes).

#### Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-ease"></a> `ease?` | `number` | Seconds to ease in from the standing angles, so the reference does not jump. Default 0.6. |
| <a id="property-loop"></a> `loop?` | `boolean` | Start again after the last frame. Default true; false holds the last frame. |

***

### Ort

The parts of onnxruntime-web this library calls.

#### Properties

| Property | Type |
| ------ | ------ |
| <a id="property-env"></a> `env` | `object` |
| `env.wasm` | `object` |
| `env.wasm.numThreads?` | `number` |
| `env.wasm.wasmPaths?` | `string` |
| <a id="property-inferencesession"></a> `InferenceSession` | `object` |
| `InferenceSession.create` | (`model`, `options?`) => `Promise`\<[`OrtSession`](#ortsession)\> |
| <a id="property-tensor"></a> `Tensor` | new (`type`, `data`, `dims`) => `unknown` |

***

### OrtSession

An onnxruntime session.

#### Methods

##### release()?

```ts
release?(): Promise<void>;
```

###### Returns

`Promise`\<`void`\>

##### run()

```ts
run(feeds): Promise<Record<string, {
  data: unknown;
}>>;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `feeds` | `Record`\<`string`, `unknown`\> |

###### Returns

`Promise`\<`Record`\<`string`, \{
  `data`: `unknown`;
\}\>\>

***

### ReferenceFrame

Frames the encoder reads, policy order: angles and velocities.

#### Properties

| Property | Type |
| ------ | ------ |
| <a id="property-dq"></a> `dq` | `number`[] |
| <a id="property-q"></a> `q` | `number`[] |

***

### SonicOptions

Options for [Sonic.load](#load).

#### Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-decoder"></a> `decoder?` | `string` \| `ArrayBuffer` \| `Uint8Array`\<`ArrayBufferLike`\> | The decoder as a URL or bytes. Default [SONIC](#sonic-1)'s pinned URL. |
| <a id="property-encoder"></a> `encoder?` | `string` \| `ArrayBuffer` \| `Uint8Array`\<`ArrayBufferLike`\> | The encoder as a URL or bytes. Default [SONIC](#sonic-1)'s pinned URL. |
| <a id="property-fetch"></a> `fetch?` | (`input`, `init?`) => `Promise`\<`Response`\> | The fetch the policy files load through. Default the page's own. |
| <a id="property-onlicence"></a> `onLicence?` | (`line`) => `void` | Called with [SONIC](#sonic-1)'s licence line when the weights load. |
| <a id="property-onprogress"></a> `onProgress?` | (`loaded`, `total`) => `void` | Bytes read of the two files together. |
| <a id="property-ort-1"></a> `ort?` | [`Ort`](#ort) | The onnxruntime-web module; default loaded from [ORT\_URL](#ort_url). |
| <a id="property-orturl"></a> `ortUrl?` | `string` | Where to load onnxruntime-web from. Default [ORT\_URL](#ort_url); its wasm is read beside it. |

***

### SonicState

One control tick of robot state, in the policy's order.

#### Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-angularvelocity"></a> `angularVelocity` | `number`[] | - |
| <a id="property-dq-1"></a> `dq` | `number`[] | - |
| <a id="property-gravity"></a> `gravity` | `number`[] | - |
| <a id="property-q-1"></a> `q` | `number`[] | Joint angles minus the default angles. |

***

### SquatOptions

Options for [squat](#squat).

#### Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-depth"></a> `depth?` | `number` | How far down, 0 to 1 of the crouch the policy holds (hips -0.7, knees 1.3, ankles -0.6 rad). Default 1. |
| <a id="property-period"></a> `period?` | `number` | Seconds for one squat, down and up. Default 3. |

***

### WaveOptions

Options for [wave](#wave).

#### Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-hz"></a> `hz?` | `number` | Waves a second. Default 1. |
| <a id="property-side"></a> `side?` | `"left"` \| `"right"` | Which arm. Default "right". |
| <a id="property-swing"></a> `swing?` | `number` | Elbow swing either way, radians, at most 1 (inside the elbow's range). Default 0.6; the G1 under the policy swings about 70 percent of it (measured). |

## Type Aliases

### Motion

```ts
type Motion = (t) => number[];
```

Absolute joint angles in the model's joint order (`G1.joints`) at `t` seconds since the motion started.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `t` | `number` |

#### Returns

`number`[]

## Variables

### G1\_SONIC

```ts
const G1_SONIC: object;
```

The G1 model the policy was deployed on: motor actuators, its own joint damping, armature and friction.

#### Type Declaration

| Name | Type | Default value | Description |
| ------ | ------ | ------ | ------ |
| <a id="property-assetbase"></a> `assetBase` | `"https://media.githubusercontent.com/media/NVlabs/GR00T-WholeBodyControl/2a5e6a1b55d9d0205a96e757b86007ec020cf589/gear_sonic_deploy/g1/"` | `"https://media.githubusercontent.com/media/NVlabs/GR00T-WholeBodyControl/2a5e6a1b55d9d0205a96e757b86007ec020cf589/gear_sonic_deploy/g1/"` | The meshes are in Git LFS; pass this as `assetBase` to `fetchModel`. |
| <a id="property-licence"></a> `licence` | `"g1 deploy model from nvidia's gr00t-wholebodycontrol (apache-2.0), meshes copyright unitree robotics (bsd-3-clause). they load at run time and are not part of this library."` | `"g1 deploy model from nvidia's gr00t-wholebodycontrol (apache-2.0), meshes copyright unitree robotics (bsd-3-clause). they load at run time and are not part of this library."` | - |
| <a id="property-name"></a> `name` | `"unitree g1, 29 joints, the gear-sonic deploy model"` | `"unitree g1, 29 joints, the gear-sonic deploy model"` | - |
| <a id="property-url"></a> `url` | `"https://raw.githubusercontent.com/NVlabs/GR00T-WholeBodyControl/2a5e6a1b55d9d0205a96e757b86007ec020cf589/gear_sonic_deploy/g1/scene_29dof.xml"` | `"https://raw.githubusercontent.com/NVlabs/GR00T-WholeBodyControl/2a5e6a1b55d9d0205a96e757b86007ec020cf589/gear_sonic_deploy/g1/scene_29dof.xml"` | The scene, at GR00T-WholeBodyControl commit 2a5e6a1; it includes the robot file beside it. |

***

### ORT\_URL

```ts
const ORT_URL: "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.2/dist/ort.wasm.min.mjs" = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.2/dist/ort.wasm.min.mjs";
```

Where onnxruntime-web loads from when no module is given.

***

### SONIC

```ts
const SONIC: object;
```

The policy files and their terms.

#### Type Declaration

| Name | Type | Default value | Description |
| ------ | ------ | ------ | ------ |
| <a id="property-bytes"></a> `bytes` | `number` | - | Encoder and decoder together, in bytes (vendor: Hugging Face's sizes). |
| <a id="property-decoder-1"></a> `decoder` | `"https://huggingface.co/nvidia/GEAR-SONIC/resolve/6733128a3d8a523b1418b06bca3cdf61c8b0987f/model_decoder.onnx"` | `"https://huggingface.co/nvidia/GEAR-SONIC/resolve/6733128a3d8a523b1418b06bca3cdf61c8b0987f/model_decoder.onnx"` | - |
| <a id="property-encoder-1"></a> `encoder` | `"https://huggingface.co/nvidia/GEAR-SONIC/resolve/6733128a3d8a523b1418b06bca3cdf61c8b0987f/model_encoder.onnx"` | `"https://huggingface.co/nvidia/GEAR-SONIC/resolve/6733128a3d8a523b1418b06bca3cdf61c8b0987f/model_encoder.onnx"` | - |
| <a id="property-hz-1"></a> `hz` | `50` | `50` | - |
| <a id="property-licence-1"></a> `licence` | `"gear-sonic weights by nvidia. licensed by nvidia corporation under the nvidia open model license (https://huggingface.co/nvidia/GEAR-SONIC/blob/main/LICENSE). they load at run time and are not part of this library."` | `"gear-sonic weights by nvidia. licensed by nvidia corporation under the nvidia open model license (https://huggingface.co/nvidia/GEAR-SONIC/blob/main/LICENSE). they load at run time and are not part of this library."` | - |
| <a id="property-name-1"></a> `name` | `"gear-sonic, the default g1 controller"` | `"gear-sonic, the default g1 controller"` | - |
| <a id="property-revision"></a> `revision` | `"6733128a3d8a523b1418b06bca3cdf61c8b0987f"` | `"6733128a3d8a523b1418b06bca3cdf61c8b0987f"` | Hugging Face revision the URLs pin. |

***

### SONIC\_JOINTS

```ts
const SONIC_JOINTS: object;
```

The deployment's joint tables, each in the model's joint order (`G1.joints`).

#### Type Declaration

| Name | Type | Description |
| ------ | ------ | ------ |
| <a id="property-defaults"></a> `defaults` | `number`[] | Standing angles, radians. |
| <a id="property-effort"></a> `effort` | (`5` \| `25` \| `88` \| `139`)[] | Torque limit, N m. |
| <a id="property-kd"></a> `kd` | `number`[] | Velocity gain, N m s per rad: 2 times damping ratio 2 times armature times omega (computed). |
| <a id="property-kp"></a> `kp` | `number`[] | Position gain, N m per rad: armature times (10 Hz in rad/s) squared (computed). |
| <a id="property-policyindex"></a> `policyIndex` | `number`[] | The policy's (IsaacLab) index of each joint. |
| <a id="property-scale"></a> `scale` | `number`[] | Radians per unit of action: 0.25 times effort over stiffness (computed). |

## Functions

### anchorSix()

```ts
function anchorSix(base): number[];
```

The anchor observation for an upright reference: the base's tilt with its heading removed (heading is
the normalized (w, 0, 0, z) of the quaternion), as the first two columns of the rotation from base to
reference, read row by row.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `base` | `Q` |

#### Returns

`number`[]

***

### encoderInput()

```ts
function encoderInput(ref, anchor): Float32Array;
```

The encoder's 1762 inputs in its g1 mode: mode 0, then ten reference frames 0.1 s apart of joint
angles (absolute, policy order) and velocities, then ten anchor observations; the other modes' parts
stay zero. `ref` holds 10 frames, or 1 repeated.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `ref` | `object`[] |
| `anchor` | `number`[] |

#### Returns

`Float32Array`

***

### intoBody()

```ts
function intoBody(q, v): [number, number, number];
```

Rotates world vector v into the frame of quaternion q (w x y z): R(q) transposed times v.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `q` | `Q` |
| `v` | \[`number`, `number`, `number`\] |

#### Returns

\[`number`, `number`, `number`\]

***

### motionFromFrames()

```ts
function motionFromFrames(
   frames, 
   fps, 
   o?
): Motion;
```

A motion from frames of absolute joint angles (the model's joint order) sampled `fps` times a
second, such as a clip read through PoseToRobot: linear between frames, looping or holding
the last, and eased in from the standing angles over its first `ease` seconds. A looping clip
sampled at both ends repeats its first frame at the end; that closing frame is dropped, so a loop
lasts the clip's own length.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `frames` | readonly (readonly `number`[])[] |
| `fps` | `number` |
| `o?` | [`FramesOptions`](#framesoptions) |

#### Returns

[`Motion`](#motion)

***

### referenceFrames()

```ts
function referenceFrames(
   motion, 
   t, 
   step?, 
   count?
): ReferenceFrame[];
```

The encoder's ten reference frames for a motion at time `t`: angles at t, t + step, and so on,
with velocities by central difference (one sided at 0), both in policy order.

#### Parameters

| Parameter | Type | Default value |
| ------ | ------ | ------ |
| `motion` | [`Motion`](#motion) | `undefined` |
| `t` | `number` | `undefined` |
| `step?` | `number` | `0.1` |
| `count?` | `number` | `10` |

#### Returns

[`ReferenceFrame`](#referenceframe)[]

***

### squat()

```ts
function squat(o?): Motion;
```

Squats from the standing angles to the crouch and back, again and again.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `o?` | [`SquatOptions`](#squatoptions) |

#### Returns

[`Motion`](#motion)

***

### toPolicyOrder()

```ts
function toPolicyOrder(v): number[];
```

A model order array (29) in the policy's order.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `v` | `ArrayLike`\<`number`\> |

#### Returns

`number`[]

***

### wave()

```ts
function wave(o?): Motion;
```

Raises one arm out to the side with the forearm up over 0.8 s, then waves it by the elbow.
On the G1 a negative shoulder roll takes the right arm out, a negative shoulder yaw then turns
its forearm up, and the elbow tips the forearm out and in; the left arm mirrors roll and yaw.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `o?` | [`WaveOptions`](#waveoptions) |

#### Returns

[`Motion`](#motion)
