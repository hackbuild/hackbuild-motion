# @hackbuild/live2d

## Classes

### Blinker

An eye blink in the rhythm people blink: open, then about every 2 to 6 s a
close of 0.1 s, a hold of 0.05 s and an open of 0.15 s (inferred from
blink studies). Returns the eye openness, 1 open to 0 shut. `rng` is 0 to 1.

#### Constructors

##### Constructor

```ts
new Blinker(rng, now?): Blinker;
```

###### Parameters

| Parameter | Type | Default value |
| ------ | ------ | ------ |
| `rng` | () => `number` | `undefined` |
| `now?` | `number` | `0` |

###### Returns

[`Blinker`](#blinker)

#### Methods

##### open()

```ts
open(now): number;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `now` | `number` |

###### Returns

`number`

***

### ExpressionPlayer

A model's expressions by name, the one shown and the ones fading out.

#### Constructors

##### Constructor

```ts
new ExpressionPlayer(list): ExpressionPlayer;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `list` | `object`[] |

###### Returns

[`ExpressionPlayer`](#expressionplayer)

#### Accessors

##### names

###### Get Signature

```ts
get names(): string[];
```

###### Returns

`string`[]

#### Methods

##### set()

```ts
set(name, now): boolean;
```

Fades to an expression by name, or back to none; false for a name the model lacks.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `name` | `string` \| `null` |
| `now` | `number` |

###### Returns

`boolean`

##### step()

```ts
step(now): object[];
```

The expressions to apply at `now` with their weights, the ones fading out first.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `now` | `number` |

###### Returns

`object`[]

***

### Gaze

Where the model looks, eased toward the point it is told, as head, body and eye offsets.

#### Constructors

##### Constructor

```ts
new Gaze(): Gaze;
```

###### Returns

[`Gaze`](#gaze)

#### Methods

##### step()

```ts
step(dt): [string, number][];
```

Eases toward the point over dt seconds and returns the offsets to add.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `dt` | `number` |

###### Returns

\[`string`, `number`\][]

##### to()

```ts
to(x, y): void;
```

x and y from -1 to 1, right and up positive; values outside are clamped.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `x` | `number` |
| `y` | `number` |

###### Returns

`void`

***

### Live2DError

A Live2D model the library cannot open, with the reason in words a page can show.

#### Extends

- `Error`

#### Constructors

##### Constructor

```ts
new Live2DError(message): Live2DError;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `message` | `string` |

###### Returns

[`Live2DError`](#live2derror)

###### Overrides

`Error.constructor`

***

### MotionPlayer

A model's motions by group, and the ones playing now.

#### Constructors

##### Constructor

```ts
new MotionPlayer(
   refs, 
   rng, 
   auto?
): MotionPlayer;
```

`auto` starts an idle motion whenever nothing plays.

###### Parameters

| Parameter | Type | Default value |
| ------ | ------ | ------ |
| `refs` | [`MotionRef`](#motionref)[] | `undefined` |
| `rng` | () => `number` | `undefined` |
| `auto?` | `boolean` | `true` |

###### Returns

[`MotionPlayer`](#motionplayer)

#### Properties

| Property | Modifier | Type | Description |
| ------ | ------ | ------ | ------ |
| <a id="property-idle"></a> `idle` | `readonly` | `string` \| `null` | The first group whose name holds "idle", or null. |

#### Accessors

##### counts

###### Get Signature

```ts
get counts(): Record<string, number>;
```

Motion groups and how many motions each holds that loaded.

###### Returns

`Record`\<`string`, `number`\>

##### playing

###### Get Signature

```ts
get playing(): object;
```

The motion playing now, and how many are fading out.

###### Returns

`object`

| Name | Type |
| ------ | ------ |
| `fading` | `number` |
| `motion` | [`Motion`](#motion-1) \| `null` |

#### Methods

##### play()

```ts
play(
   group, 
   now, 
   index?
): boolean;
```

Starts a motion of a group, by index or at random; false when the group has none.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `group` | `string` |
| `now` | `number` |
| `index?` | `number` |

###### Returns

`boolean`

##### step()

```ts
step(now): MotionFrame[];
```

Advances to `now` and returns what to apply, oldest first, the playing motion last.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `now` | `number` |

###### Returns

[`MotionFrame`](#motionframe)[]

***

### Params

The parameter values of one model, addressed by id; unknown ids are ignored.

#### Constructors

##### Constructor

```ts
new Params(p): Params;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `p` | [`CoreParameters`](#coreparameters) |

###### Returns

[`Params`](#params)

#### Accessors

##### ids

###### Get Signature

```ts
get ids(): string[];
```

Parameter ids, in the model's order.

###### Returns

`string`[]

#### Methods

##### add()

```ts
add(id, v): void;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `id` | `string` |
| `v` | `number` |

###### Returns

`void`

##### blend()

```ts
blend(
   id, 
   e, 
   w
): void;
```

Applies one expression parameter at weight w.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `id` | `string` |
| `e` | \{ `blend`: [`ExpressionBlend`](#expressionblend); `value`: `number`; \} |
| `e.blend` | [`ExpressionBlend`](#expressionblend) |
| `e.value` | `number` |
| `w` | `number` |

###### Returns

`void`

##### finish()

```ts
finish(): void;
```

The end of a frame: held values, then each value clamped to its range.

###### Returns

`void`

##### get()

```ts
get(id): number;
```

The current value, or NaN for an id the model does not have.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `id` | `string` |

###### Returns

`number`

##### has()

```ts
has(id): boolean;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `id` | `string` |

###### Returns

`boolean`

##### hold()

```ts
hold(id, v): void;
```

Holds a value until it is set to null; held values win over every layer.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `id` | `string` |
| `v` | `number` \| `null` |

###### Returns

`void`

##### mix()

```ts
mix(
   id, 
   v, 
   w
): void;
```

Moves a value toward v by w, 0 to 1: a motion curve at its fade weight.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `id` | `string` |
| `v` | `number` |
| `w` | `number` |

###### Returns

`void`

##### range()

```ts
range(id): 
  | {
  def: number;
  max: number;
  min: number;
}
  | null;
```

A parameter's range and default, or null for an id the model lacks.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `id` | `string` |

###### Returns

  \| \{
  `def`: `number`;
  `max`: `number`;
  `min`: `number`;
\}
  \| `null`

##### reset()

```ts
reset(): void;
```

Every value back to its default: the start of a frame.

###### Returns

`void`

##### scale()

```ts
scale(id, f): void;
```

Scales a value: 1 keeps it, 0 zeroes it, as the blink closes an open eye.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `id` | `string` |
| `f` | `number` |

###### Returns

`void`

***

### Physics

A model's physics settings, stepped each frame after the motions, look and breath.

#### Constructors

##### Constructor

```ts
new Physics(json): Physics;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `json` | `unknown` |

###### Returns

[`Physics`](#physics)

#### Accessors

##### count

###### Get Signature

```ts
get count(): number;
```

Settings that have a chain of two or more particles.

###### Returns

`number`

#### Methods

##### reset()

```ts
reset(): void;
```

Back to rest.

###### Returns

`void`

##### update()

```ts
update(dt, params): void;
```

Advances by dt seconds in fixed 60 Hz steps, then writes the outputs.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `dt` | `number` |
| `params` | [`PhysicsParams`](#physicsparams) |

###### Returns

`void`

***

### PoseGroups

The pose groups of one model, as part indices.

#### Constructors

##### Constructor

```ts
new PoseGroups(json, partIds): PoseGroups;
```

`partIds` in the model's order; parts the model lacks and groups of one are dropped.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `json` | `unknown` |
| `partIds` | `string`[] |

###### Returns

[`PoseGroups`](#posegroups)

#### Properties

| Property | Modifier | Type | Description |
| ------ | ------ | ------ | ------ |
| <a id="property-fade"></a> `fade` | `readonly` | `number` | Seconds a switch takes. |

#### Accessors

##### count

###### Get Signature

```ts
get count(): number;
```

###### Returns

`number`

#### Methods

##### apply()

```ts
apply(opacities, dt?): void;
```

Moves each group `dt` seconds along its fade and writes the opacities of
its parts and their links. Without `dt` a switch is whole at once.

###### Parameters

| Parameter | Type | Default value |
| ------ | ------ | ------ |
| `opacities` | `Float32Array` | `undefined` |
| `dt?` | `number` | `Infinity` |

###### Returns

`void`

##### raise()

```ts
raise(k, v): void;
```

A motion set part k to opacity v; past half it becomes the one its group fades to.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `k` | `number` |
| `v` | `number` |

###### Returns

`void`

## Interfaces

### CoreModel

One model instance from a moc.

#### Properties

| Property | Type |
| ------ | ------ |
| <a id="property-canvasinfo"></a> `canvasinfo` | `object` |
| `canvasinfo.CanvasHeight` | `number` |
| `canvasinfo.CanvasOriginX` | `number` |
| `canvasinfo.CanvasOriginY` | `number` |
| `canvasinfo.CanvasWidth` | `number` |
| `canvasinfo.PixelsPerUnit` | `number` |
| <a id="property-drawables"></a> `drawables` | `CoreDrawables` |
| <a id="property-parameters"></a> `parameters` | [`CoreParameters`](#coreparameters) |
| <a id="property-parts"></a> `parts` | `CoreParts` |

#### Methods

##### release()

```ts
release(): void;
```

###### Returns

`void`

##### update()

```ts
update(): void;
```

###### Returns

`void`

***

### CoreOptions

Options for [loadCubismCore](#loadcubismcore).

#### Extended by

- [`Live2DOptions`](#live2doptions)

#### Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-onlicence"></a> `onLicence?` | (`text`) => `void` | Called once with [CUBISM\_CORE\_LICENCE](#cubism_core_licence) when the core is added to the page. |
| <a id="property-url"></a> `url?` | `string` | Where to load the core from. Default [CUBISM\_CORE\_URL](#cubism_core_url). |

***

### CoreParameters

A model's parameters: ids and live values, with their ranges and defaults.

#### Properties

| Property | Type |
| ------ | ------ |
| <a id="property-count"></a> `count` | `number` |
| <a id="property-defaultvalues"></a> `defaultValues` | `Float32Array` |
| <a id="property-ids"></a> `ids` | `string`[] |
| <a id="property-maximumvalues"></a> `maximumValues` | `Float32Array` |
| <a id="property-minimumvalues"></a> `minimumValues` | `Float32Array` |
| <a id="property-values"></a> `values` | `Float32Array` |

***

### CubismCore

The `Live2DCubismCore` global the core script defines.

#### Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-moc"></a> `Moc` | `object` | `hasMocConsistency` is on the prototype in cores from 4.2 on, and answers 1 for a sound moc. |
| `Moc.prototype` | `object` | - |
| `Moc.prototype.hasMocConsistency?` | (`buffer`) => `number` \| `boolean` | - |
| `Moc.fromArrayBuffer` | (`buffer`) => `CoreMoc` \| `null` | - |
| <a id="property-model"></a> `Model` | `object` | - |
| `Model.fromMoc` | (`moc`) => [`CoreModel`](#coremodel) \| `null` | - |
| <a id="property-utils"></a> `Utils` | `object` | - |
| `Utils.hasBlendAdditiveBit` | (`flags`) => `boolean` | - |
| `Utils.hasBlendMultiplicativeBit` | (`flags`) => `boolean` | - |
| `Utils.hasIsInvertedMaskBit` | (`flags`) => `boolean` | - |
| `Utils.hasIsVisibleBit` | (`flags`) => `boolean` | - |
| <a id="property-version"></a> `Version` | `object` | `csmGetLatestMocVersion` is the newest moc format the core reads (5.1.0 answers 5, Cubism 5.0). |
| `Version.csmGetLatestMocVersion?` | () => `number` | - |
| `Version.csmGetVersion` | () => `number` | - |

***

### Curve

One curve: its target, id, optional own fades and its segments.

#### Properties

| Property | Type |
| ------ | ------ |
| <a id="property-fadein"></a> `fadeIn` | `number` \| `null` |
| <a id="property-fadeout"></a> `fadeOut` | `number` \| `null` |
| <a id="property-id"></a> `id` | `string` |
| <a id="property-segs"></a> `segs` | `Seg`[] |
| <a id="property-t0"></a> `t0` | `number` |
| <a id="property-target"></a> `target` | `CurveTarget` |
| <a id="property-v0"></a> `v0` | `number` |

***

### Expression

A parsed expression.

#### Properties

| Property | Type |
| ------ | ------ |
| <a id="property-fadein-1"></a> `fadeIn` | `number` |
| <a id="property-fadeout-1"></a> `fadeOut` | `number` |
| <a id="property-params"></a> `params` | `object`[] |

***

### Live2DModel

A model on a canvas, with its controls.

#### Properties

| Property | Modifier | Type | Description |
| ------ | ------ | ------ | ------ |
| <a id="property-coreversion"></a> `coreVersion` | `readonly` | `string` | - |
| <a id="property-expressions"></a> `expressions` | `readonly` | `string`[] | Expression names from the settings. |
| <a id="property-missing"></a> `missing` | `readonly` | `string`[] | Files the settings name that the source did not hold. |
| <a id="property-motions"></a> `motions` | `readonly` | `Record`\<`string`, `number`\> | Motion groups and how many motions each holds that loaded. |
| <a id="property-name"></a> `name` | `readonly` | `string` | - |
| <a id="property-parameters-1"></a> `parameters` | `readonly` | `string`[] | Parameter ids. |
| <a id="property-physics"></a> `physics` | `readonly` | `number` | Physics chains running: 0 without a physics file or with physics off. |

#### Methods

##### dispose()

```ts
dispose(): void;
```

###### Returns

`void`

##### expression()

```ts
expression(name): boolean;
```

Fades to an expression by name, or back to none.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `name` | `string` \| `null` |

###### Returns

`boolean`

##### frame()

```ts
frame(mode): void;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `mode` | [`Live2DFrame`](#live2dframe) |

###### Returns

`void`

##### look()

```ts
look(x, y): void;
```

Where to look, x and y from -1 to 1 (right and up are positive).

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `x` | `number` |
| `y` | `number` |

###### Returns

`void`

##### motion()

```ts
motion(group, index?): boolean;
```

Plays a motion of a group, by index or at random; returns false when the group has none.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `group` | `string` |
| `index?` | `number` |

###### Returns

`boolean`

##### mouth()

```ts
mouth(open): void;
```

The mouth, 0 shut to 1 open, as from a lip sync level.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `open` | `number` |

###### Returns

`void`

##### resize()

```ts
resize(): void;
```

Matches the drawing buffer to the canvas's size on screen.

###### Returns

`void`

##### set()

```ts
set(id, value): void;
```

Holds a parameter at a value until set to null.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `id` | `string` |
| `value` | `number` \| `null` |

###### Returns

`void`

##### update()

```ts
update(dt): void;
```

Advances by dt seconds and draws; the own loop calls it.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `dt` | `number` |

###### Returns

`void`

##### value()

```ts
value(id): number;
```

A parameter's value after the last frame, or NaN for an id the model lacks.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `id` | `string` |

###### Returns

`number`

***

### Live2DOptions

Options for [createLive2D](#createlive2d).

#### Extends

- [`CoreOptions`](#coreoptions)

#### Properties

| Property | Type | Description | Inherited from |
| ------ | ------ | ------ | ------ |
| <a id="property-autoplay"></a> `autoplay?` | `boolean` | Idle motions, blink and breath on their own. Default true. | - |
| <a id="property-core"></a> `core?` | [`CubismCore`](#cubismcore) | A core already loaded; default [loadCubismCore](#loadcubismcore). | - |
| <a id="property-frame"></a> `frame?` | [`Live2DFrame`](#live2dframe) | Default "full". | - |
| <a id="property-loop"></a> `loop?` | `boolean` | Run its own animation frame loop. Default true; false means you call `update(dt)`. | - |
| <a id="property-onlicence-1"></a> `onLicence?` | (`text`) => `void` | Called once with [CUBISM\_CORE\_LICENCE](#cubism_core_licence) when the core is added to the page. | [`CoreOptions`](#coreoptions).[`onLicence`](#property-onlicence) |
| <a id="property-physics-1"></a> `physics?` | `boolean` | Run the model's .physics3.json when it has one. Default true. | - |
| <a id="property-rng"></a> `rng?` | () => `number` | 0 to 1, for blink timing and idle picks. Default a seeded generator. | - |
| <a id="property-url-1"></a> `url?` | `string` | Where to load the core from. Default [CUBISM\_CORE\_URL](#cubism_core_url). | [`CoreOptions`](#coreoptions).[`url`](#property-url) |

***

### Model3

The parts of a .model3.json this library reads.

#### Properties

| Property | Type |
| ------ | ------ |
| <a id="property-filereferences"></a> `FileReferences` | `object` |
| `FileReferences.Expressions?` | `object`[] |
| `FileReferences.Moc` | `string` |
| `FileReferences.Motions?` | `Record`\<`string`, `object`[]\> |
| `FileReferences.Physics?` | `string` |
| `FileReferences.Pose?` | `string` |
| `FileReferences.Textures` | `string`[] |
| <a id="property-groups"></a> `Groups?` | `object`[] |
| <a id="property-version-1"></a> `Version?` | `number` |

***

### ModelSource

A model ready to open: the settings, the moc bytes, textures, motions, expressions and what was missing.

#### Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-expressions-1"></a> `expressions` | `object`[] | - |
| <a id="property-missing-1"></a> `missing` | `string`[] | Referenced files the source does not hold. |
| <a id="property-moc-1"></a> `moc` | `ArrayBuffer` | - |
| <a id="property-motions-1"></a> `motions` | [`MotionRef`](#motionref)[] | - |
| <a id="property-name-1"></a> `name` | `string` | - |
| <a id="property-physics-2"></a> `physics` | `unknown` | - |
| <a id="property-pose"></a> `pose` | `unknown` | - |
| <a id="property-settings"></a> `settings` | [`Model3`](#model3) | - |
| <a id="property-textures"></a> `textures` | `Blob`[] | - |

***

### Motion

A parsed motion.

#### Properties

| Property | Type |
| ------ | ------ |
| <a id="property-curves"></a> `curves` | [`Curve`](#curve)[] |
| <a id="property-duration"></a> `duration` | `number` |
| <a id="property-fadein-2"></a> `fadeIn` | `number` |
| <a id="property-fadeout-2"></a> `fadeOut` | `number` |
| <a id="property-loop-1"></a> `loop` | `boolean` |
| <a id="property-restricted"></a> `restricted` | `boolean` |

***

### MotionFrame

What a motion asks for at one moment: parameter values, part opacities and group factors, each with its weight.

#### Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-fade-1"></a> `fade` | `number` | The motion's overall weight now: its fades times the weight asked for. Part opacities and group factors blend by it. |
| <a id="property-groups-1"></a> `groups` | `Map`\<`string`, `number`\> | Factors for model groups: EyeBlink, LipSync. |
| <a id="property-params-1"></a> `params` | `Map`\<`string`, \{ `value`: `number`; `weight`: `number`; \}\> | - |
| <a id="property-parts-1"></a> `parts` | `Map`\<`string`, `number`\> | - |

***

### MotionRef

One motion as the model names it, with its parsed file or null when it is missing.

#### Properties

| Property | Type |
| ------ | ------ |
| <a id="property-fadein-3"></a> `fadeIn?` | `number` |
| <a id="property-fadeout-3"></a> `fadeOut?` | `number` |
| <a id="property-file"></a> `file` | `string` |
| <a id="property-group"></a> `group` | `string` |
| <a id="property-index"></a> `index` | `number` |
| <a id="property-json"></a> `json` | `unknown` |

***

### PhysicsParams

What physics reads and writes on the model's parameters.

#### Methods

##### get()

```ts
get(id): number;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `id` | `string` |

###### Returns

`number`

##### mix()

```ts
mix(
   id, 
   v, 
   w
): void;
```

Moves a value toward v by w, 0 to 1.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `id` | `string` |
| `v` | `number` |
| `w` | `number` |

###### Returns

`void`

##### range()

```ts
range(id): 
  | {
  def: number;
  max: number;
  min: number;
}
  | null;
```

The parameter's range and default, or null for an id the model lacks.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `id` | `string` |

###### Returns

  \| \{
  `def`: `number`;
  `max`: `number`;
  `min`: `number`;
\}
  \| `null`

## Type Aliases

### ExpressionBlend

```ts
type ExpressionBlend = "Add" | "Multiply" | "Overwrite";
```

How an expression parameter blends.

***

### Live2DFrame

```ts
type Live2DFrame = "full" | "bust";
```

How much of the model the canvas shows: all of it, or the head and shoulders.

***

### ModelFiles

```ts
type ModelFiles = Map<string, Blob>;
```

Files by path with forward slashes, relative to the archive or folder root.

## Variables

### CUBISM\_CORE\_LICENCE

```ts
const CUBISM_CORE_LICENCE: "live2d cubism core, under the live2d proprietary software license agreement (https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html). it loads from cubism.live2d.com and is not part of this library." = "live2d cubism core, under the live2d proprietary software license agreement (https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html). it loads from cubism.live2d.com and is not part of this library.";
```

The line a page shows the first time the core loads.

***

### CUBISM\_CORE\_URL

```ts
const CUBISM_CORE_URL: "https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js" = "https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js";
```

Where Live2D serves the Cubism Core for the web.

## Functions

### applyMotions()

```ts
function applyMotions(frames, t): object;
```

Applies motion frames, oldest first: parameter curves at their weights;
part opacities and the EyeBlink and LipSync factors blended by each
frame's fade, so an idle starting under a motion takes over as it fades
in; a part raised in a pose group switches it only while its motion is
more than half in. Returns the blink and lip factors, 1 when no motion
sets them.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `frames` | [`MotionFrame`](#motionframe)[] |
| `t` | \{ `opacities`: `Float32Array`; `params`: \{ `mix`(`id`, `v`, `w`): `void`; \}; `parts`: `Map`\<`string`, `number`\>; `pose`: `Pick`\<[`PoseGroups`](#posegroups), `"raise"`\>; \} |
| `t.opacities` | `Float32Array` |
| `t.params` | \{ `mix`(`id`, `v`, `w`): `void`; \} |
| `t.params.mix` | (`id`, `v`, `w`) => `void` |
| `t.parts` | `Map`\<`string`, `number`\> |
| `t.pose` | `Pick`\<[`PoseGroups`](#posegroups), `"raise"`\> |

#### Returns

`object`

| Name | Type |
| ------ | ------ |
| `eye` | `number` |
| `lip` | `number` |

***

### blendExpression()

```ts
function blendExpression(
   current, 
   p, 
   w
): number;
```

One parameter value with an expression applied at weight w.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `current` | `number` |
| `p` | \{ `blend`: [`ExpressionBlend`](#expressionblend); `value`: `number`; \} |
| `p.blend` | [`ExpressionBlend`](#expressionblend) |
| `p.value` | `number` |
| `w` | `number` |

#### Returns

`number`

***

### breathAt()

```ts
function breathAt(t): [string, number][];
```

The breath at time t (seconds): an offset to add for each id, at half the sway's peak.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `t` | `number` |

#### Returns

\[`string`, `number`\][]

***

### coreVersion()

```ts
function coreVersion(core): string;
```

The core's version as major.minor.patch, from its packed number.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `core` | [`CubismCore`](#cubismcore) |

#### Returns

`string`

***

### createLive2D()

```ts
function createLive2D(
   canvas, 
   source, 
   o?
): Promise<Live2DModel>;
```

Opens a model source on a canvas and starts it.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `canvas` | `HTMLCanvasElement` |
| `source` | [`ModelSource`](#modelsource) |
| `o?` | [`Live2DOptions`](#live2doptions) |

#### Returns

`Promise`\<[`Live2DModel`](#live2dmodel)\>

***

### curveValue()

```ts
function curveValue(
   c, 
   t, 
   restricted?
): number;
```

A curve's value at time t (seconds); before its first point the first value, after its last the last.

#### Parameters

| Parameter | Type | Default value |
| ------ | ------ | ------ |
| `c` | [`Curve`](#curve) | `undefined` |
| `t` | `number` | `undefined` |
| `restricted?` | `boolean` | `false` |

#### Returns

`number`

***

### ease()

```ts
function ease(x): number;
```

Cubism's fade curve: a half cosine from 0 to 1.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `x` | `number` |

#### Returns

`number`

***

### filesFrom()

```ts
function filesFrom(list): Promise<ModelFiles>;
```

Files from a drop or a picker: a zip is unpacked, a folder keeps its relative paths.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `list` | `Iterable`\<`File`\> |

#### Returns

`Promise`\<[`ModelFiles`](#modelfiles)\>

***

### findModel()

```ts
function findModel(files): string;
```

The model settings file among the files: the .model3.json nearest the root.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `files` | [`ModelFiles`](#modelfiles) |

#### Returns

`string`

***

### fitMatrix()

```ts
function fitMatrix(
   box, 
   w, 
   h, 
   margin?
): Mat3;
```

A matrix fitting a box of model units into a canvas of w by h pixels, keeping the aspect, with a margin.

#### Parameters

| Parameter | Type | Default value |
| ------ | ------ | ------ |
| `box` | \{ `maxX`: `number`; `maxY`: `number`; `minX`: `number`; `minY`: `number`; \} | `undefined` |
| `box.maxX` | `number` | `undefined` |
| `box.maxY` | `number` | `undefined` |
| `box.minX` | `number` | `undefined` |
| `box.minY` | `number` | `undefined` |
| `w` | `number` | `undefined` |
| `h` | `number` | `undefined` |
| `margin?` | `number` | `0.04` |

#### Returns

`Mat3`

***

### joinPath()

```ts
function joinPath(base, ref): string;
```

Joins a reference onto the folder of the file that names it, resolving `..` and `.`.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `base` | `string` |
| `ref` | `string` |

#### Returns

`string`

***

### loadCubismCore()

```ts
function loadCubismCore(o?): Promise<CubismCore>;
```

Adds Live2D's Cubism Core to the page once and resolves to it; a core already on the page is used as is.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `o?` | [`CoreOptions`](#coreoptions) |

#### Returns

`Promise`\<[`CubismCore`](#cubismcore)\>

***

### mocVersion()

```ts
function mocVersion(moc): number | null;
```

The format version a .moc3 declares in its header (the byte after "MOC3"), or null for no moc3 header.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `moc` | `ArrayBuffer` |

#### Returns

`number` \| `null`

***

### modelBounds()

```ts
function modelBounds(model, core): object;
```

The bounds of the model's visible vertices, in model units.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `model` | [`CoreModel`](#coremodel) |
| `core` | [`CubismCore`](#cubismcore) |

#### Returns

`object`

| Name | Type |
| ------ | ------ |
| `maxX` | `number` |
| `maxY` | `number` |
| `minX` | `number` |
| `minY` | `number` |

***

### modelFromFiles()

```ts
function modelFromFiles(files, path?): Promise<ModelSource>;
```

A model from dropped files: the settings, every file it names that is present, and the rest in `missing`.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `files` | [`ModelFiles`](#modelfiles) |
| `path?` | `string` |

#### Returns

`Promise`\<[`ModelSource`](#modelsource)\>

***

### modelFromUrl()

```ts
function modelFromUrl(url, f?): Promise<ModelSource>;
```

A model by the URL of its .model3.json; every file it names is fetched beside it.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `url` | `string` |
| `f?` | (`input`, `init?`) => `Promise`\<`Response`\> |

#### Returns

`Promise`\<[`ModelSource`](#modelsource)\>

***

### normalizePhysicsInput()

```ts
function normalizePhysicsInput(
   v, 
   from, 
   to
): number;
```

Maps v from a parameter's range onto a target range, each side of the defaults on its own.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `v` | `number` |
| `from` | `Range` |
| `to` | `Range` |

#### Returns

`number`

***

### openModel()

```ts
function openModel(
   core, 
   moc, 
   name
): object;
```

Reads a .moc3 with the core and makes one model from it; `release` frees both.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `core` | [`CubismCore`](#cubismcore) |
| `moc` | `ArrayBuffer` |
| `name` | `string` |

#### Returns

`object`

| Name | Type |
| ------ | ------ |
| `model` | [`CoreModel`](#coremodel) |
| `release()` | () => `void` |

***

### parseExpression()

```ts
function parseExpression(json): Expression;
```

Parses a .exp3.json; fades default to 1 s.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `json` | `unknown` |

#### Returns

[`Expression`](#expression)

***

### parseMotion()

```ts
function parseMotion(json, o?): Motion;
```

Parses a .motion3.json; fades default to the motion's own, then the model's entry, then 1 s and 1 s.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `json` | `unknown` |
| `o?` | \{ `fadeIn?`: `number`; `fadeOut?`: `number`; \} |
| `o.fadeIn?` | `number` |
| `o.fadeOut?` | `number` |

#### Returns

[`Motion`](#motion-1)

***

### readZip()

```ts
function readZip(buffer): Promise<ModelFiles>;
```

Reads a zip into files: stored and deflated entries, by its central directory.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `buffer` | `ArrayBuffer` |

#### Returns

`Promise`\<[`ModelFiles`](#modelfiles)\>

***

### sampleMotion()

```ts
function sampleMotion(
   m, 
   elapsed, 
   weight?, 
   outAt?
): MotionFrame;
```

Samples a motion `elapsed` seconds after it started, with an overall weight;
`outAt` is when its fade out began (seconds after start), or null.

#### Parameters

| Parameter | Type | Default value |
| ------ | ------ | ------ |
| `m` | [`Motion`](#motion-1) | `undefined` |
| `elapsed` | `number` | `undefined` |
| `weight?` | `number` | `1` |
| `outAt?` | `number` \| `null` | `null` |

#### Returns

[`MotionFrame`](#motionframe)

***

### seeded()

```ts
function seeded(seed?): () => number;
```

A small seeded generator, 0 to 1, for blink timing and idle picks when none is given.

#### Parameters

| Parameter | Type | Default value |
| ------ | ------ | ------ |
| `seed?` | `number` | `0x2f6b` |

#### Returns

() => `number`

***

### settingsGroup()

```ts
function settingsGroup(settings, name): string[];
```

The parameter ids a settings group names (EyeBlink, LipSync), or none.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `settings` | [`Model3`](#model3) |
| `name` | `string` |

#### Returns

`string`[]
