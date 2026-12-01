# index

## Classes

### Humanoid

A robot running in MuJoCo.

#### Properties

| Property | Modifier | Type | Description |
| ------ | ------ | ------ | ------ |
| <a id="property-actuated"></a> `actuated` | `readonly` | `string`[] | The joint each actuator drives, in actuator order (`targets[i]` is that joint's target for a position actuator); "" for an actuator on a tendon or a site. |
| <a id="property-bodies"></a> `bodies` | `readonly` | `string`[] | - |
| <a id="property-data"></a> `data` | `readonly` | [`MjData`](#mjdata) | - |
| <a id="property-joints"></a> `joints` | `readonly` | `string`[] | Joint names in model order (a free joint included). |
| <a id="property-keyframes"></a> `keyframes` | `readonly` | `string`[] | - |
| <a id="property-missing"></a> `missing` | `readonly` | `string`[] | Files the model named that did not arrive. |
| <a id="property-model"></a> `model` | `readonly` | [`MjModel`](#mjmodel) | - |
| <a id="property-timestep"></a> `timestep` | `readonly` | `number` | The model's timestep, seconds. |

#### Accessors

##### disposed

###### Get Signature

```ts
get disposed(): boolean;
```

True once [dispose](#dispose) ran; the data's arrays must not be read after that.

###### Returns

`boolean`

##### gettingUp

###### Get Signature

```ts
get gettingUp(): boolean;
```

True while [getUp](#getup) still holds the robot.

###### Returns

`boolean`

##### moving

###### Get Signature

```ts
get moving(): boolean;
```

True while a [moveTo](#moveto) is still easing.

###### Returns

`boolean`

##### playing

###### Get Signature

```ts
get playing(): boolean;
```

True while a [play](#play) runs.

###### Returns

`boolean`

##### rootBody

###### Get Signature

```ts
get rootBody(): string | null;
```

The body carried by the first free joint (a robot's pelvis), or null when the robot is fixed to the world.

###### Returns

`string` \| `null`

##### targets

###### Get Signature

```ts
get targets(): Float64Array;
```

The actuators' controls: targets in radians for position actuators, a view on the model's data.

###### Returns

`Float64Array`

##### time

###### Get Signature

```ts
get time(): number;
```

Seconds simulated so far.

###### Returns

`number`

#### Methods

##### address()

```ts
address(joint): 
  | {
  qpos: number;
  qvel: number;
}
  | null;
```

Where a hinge or slide joint keeps its position in qpos and its velocity in qvel, or null for a name the model lacks.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `joint` | `string` |

###### Returns

  \| \{
  `qpos`: `number`;
  `qvel`: `number`;
\}
  \| `null`

##### dispose()

```ts
dispose(): void;
```

Frees the model and its data.

###### Returns

`void`

##### forward()

```ts
forward(): void;
```

Recomputes positions and poses from qpos without stepping time: call it after writing qpos by hand.

###### Returns

`void`

##### getUp()

```ts
getUp(o?): void;
```

Gets a fallen robot back on its feet over `seconds` (default 2.5): a spring and damper on the
root body lift it toward `height` and turn it upright, heading kept, holding its weight; the hand
lets go over the last 40 percent, on that timer, standing or not (the G1 stands by then in every
fall measured). With a keyframe (`key`, default the first) its controls ease in
on the actuators over the first 60 percent and `height` defaults to its root height; pass
`key: false` to leave the actuators to a controller (a policy on motors). Stops a motion or a move.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `o?` | \{ `height?`: `number`; `key?`: `string` \| `number` \| `false`; `seconds?`: `number`; \} |
| `o.height?` | `number` |
| `o.key?` | `string` \| `number` \| `false` |
| `o.seconds?` | `number` |

###### Returns

`void`

##### hold()

```ts
hold(): void;
```

Each actuated joint's target set to where the joint is now: the body holds its pose. Stops a running [moveTo](#moveto).

###### Returns

`void`

##### joint()

```ts
joint(name): 
  | {
  dq: number;
  q: number;
}
  | null;
```

A hinge or slide joint's position and velocity, or null for a name the model lacks.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `name` | `string` |

###### Returns

  \| \{
  `dq`: `number`;
  `q`: `number`;
\}
  \| `null`

##### moveTo()

```ts
moveTo(targets, seconds?): void;
```

Eases the targets named (by actuated joint, or an array in actuator order) from where they are to
the new values over `seconds` of simulated time, on a smoothstep; others keep theirs. A sudden
jump in targets can topple a robot that a ramp of half a second leaves standing (measured on the G1).

###### Parameters

| Parameter | Type | Default value |
| ------ | ------ | ------ |
| `targets` | `ArrayLike`\<`number`\> \| `Record`\<`string`, `number`\> | `undefined` |
| `seconds?` | `number` | `0.5` |

###### Returns

`void`

##### play()

```ts
play(motion, joints): void;
```

Plays a motion on the position actuators: before each step the targets of `joints` are set from
`motion(t)`, t in seconds since play, values in the order of `joints`. moveTo, hold, reset and
getUp stop it.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `motion` | (`t`) => `ArrayLike`\<`number`\> |
| `joints` | readonly `string`[] |

###### Returns

`void`

##### pose()

```ts
pose(body): Pose | null;
```

A body's world pose, or null for a name the model lacks.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `body` | `string` \| `number` |

###### Returns

[`Pose`](#pose-1) \| `null`

##### push()

```ts
push(
   vx, 
   vy, 
   vz?
): boolean;
```

A shove: adds a velocity in m/s, in MuJoCo's world frame, to the body on the first free joint. False when there is none.

###### Parameters

| Parameter | Type | Default value |
| ------ | ------ | ------ |
| `vx` | `number` | `undefined` |
| `vy` | `number` | `undefined` |
| `vz?` | `number` | `0` |

###### Returns

`boolean`

##### reset()

```ts
reset(key?): void;
```

Back to a keyframe by name or index (its controls too), or to the model's rest state.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `key?` | `string` \| `number` |

###### Returns

`void`

##### run()

```ts
run(n, control?): void;
```

Runs `n` timesteps, calling `control` before each so a controller can set the actuators every step (a PD loop on motor actuators).

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `n` | `number` |
| `control?` | (`sim`) => `void` |

###### Returns

`void`

##### step()

```ts
step(seconds, max?): number;
```

Advances by `seconds` in steps of the model's timestep, carrying the remainder; at most `max` seconds a call (default 0.1). Returns the steps run.

###### Parameters

| Parameter | Type | Default value |
| ------ | ------ | ------ |
| `seconds` | `number` | `undefined` |
| `max?` | `number` | `0.1` |

###### Returns

`number`

##### targetsOf()

```ts
targetsOf(key): number[];
```

A keyframe's controls (the actuators' targets) by name or index, a copy in actuator order, to pass to moveTo.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `key` | `string` \| `number` |

###### Returns

`number`[]

##### open()

```ts
static open(mj, files): Humanoid;
```

Compiles a robot from its files; a model MuJoCo cannot compile is an error with MuJoCo's reason.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `mj` | [`Mujoco`](#mujoco) |
| `files` | `Pick`\<[`ModelFiles`](#modelfiles), `"xml"` \| `"assets"`\> & `object` |

###### Returns

[`Humanoid`](#humanoid)

***

### HumanoidError

A model or runtime this library cannot open, with the reason in words a page can show.

#### Extends

- `Error`

#### Constructors

##### Constructor

```ts
new HumanoidError(message): HumanoidError;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `message` | `string` |

###### Returns

[`HumanoidError`](#humanoiderror)

###### Overrides

`Error.constructor`

***

### Kinematics

Orientation kinematics over a model's hinges; angles are indexed by joint.

#### Constructors

##### Constructor

```ts
new Kinematics(model): Kinematics;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `model` | `Model` |

###### Returns

[`Kinematics`](#kinematics)

#### Methods

##### chain()

```ts
chain(from, to): number[] | null;
```

The hinge joints between body `from` (left out) and body `to` (kept), from the top down; null when `from` is not above `to`.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `from` | `number` |
| `to` | `number` |

###### Returns

`number`[] \| `null`

##### range()

```ts
range(joint): [number, number] | null;
```

The joint's range as [lower, upper], infinite when it has none; null for a joint that is not a hinge.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `joint` | `number` |

###### Returns

\[`number`, `number`\] \| `null`

##### solve()

```ts
solve(
   from, 
   to, 
   fromWorld, 
   target, 
   angles, 
   iterations?
): number;
```

Sets the chain's angles (in `angles`, by joint index, started from their values there) so body
`to` turns to `target` in the world, given the world rotation of body `from`. Damped Gauss
Newton on the rotation error, each step held inside the joints' ranges. Returns the angle left
between the body and its target, radians. The error takes the short way round, so a hinge with
more than pi of range asked for a turn more than pi from where it starts may stop at the near
stop (the G1's hinges have less).

###### Parameters

| Parameter | Type | Default value |
| ------ | ------ | ------ |
| `from` | `number` | `undefined` |
| `to` | `number` | `undefined` |
| `fromWorld` | readonly \[`number`, `number`, `number`, `number`\] | `undefined` |
| `target` | readonly \[`number`, `number`, `number`, `number`\] | `undefined` |
| `angles` | `Float64Array` | `undefined` |
| `iterations?` | `number` | `20` |

###### Returns

`number`

##### turn()

```ts
turn(
   from, 
   to, 
   angles
): Q;
```

The rotation a chain's bodies add on top of the rotation of the body above them, at these angles.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `from` | `number` |
| `to` | `number` |
| `angles` | `ArrayLike`\<`number`\> |

###### Returns

`Q`

***

### Pace

How much of the time a clocked loop was asked to run it ran. A loop that carries at most a cap of
time (the driver's 0.1 s) drops what is over the cap when its work outruns the frames, and then
runs slower than real time; `share` says by how much, over about the last `window` seconds asked.

#### Constructors

##### Constructor

```ts
new Pace(window?): Pace;
```

`window`: the seconds asked over which `share` is weighed (default 2).

###### Parameters

| Parameter | Type | Default value |
| ------ | ------ | ------ |
| `window?` | `number` | `2` |

###### Returns

[`Pace`](#pace)

#### Properties

| Property | Modifier | Type | Default value | Description |
| ------ | ------ | ------ | ------ | ------ |
| <a id="property-lost"></a> `lost` | `public` | `number` | `0` | Seconds dropped in all, since the last reset. |
| <a id="property-window"></a> `window` | `readonly` | `number` | `2` | - |

#### Accessors

##### share

###### Get Signature

```ts
get share(): number;
```

The share of asked time that ran, 0 to 1, weighed toward the last `window` seconds; 1 before any.

###### Returns

`number`

#### Methods

##### add()

```ts
add(asked, dropped): void;
```

Counts `asked` seconds, of which `dropped` were not run (0 to `asked`).

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `asked` | `number` |
| `dropped` | `number` |

###### Returns

`void`

##### reset()

```ts
reset(): void;
```

###### Returns

`void`

## Interfaces

### FollowMap

Robot bodies to humanoid bones (VRM 1.0 names), and the segments posed to the robot's zero pose first.

#### Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-bones"></a> `bones` | `Record`\<`string`, `string`\> | Humanoid bone to the robot body whose rotation it copies, parents before children. |
| <a id="property-read"></a> `read?` | `Record`\<`string`, `string`[]\> | For reading a pose (PoseToRobot): a bone whose robot body should take its rotation from a bone further out, the first of the list the body has. A torso hangs from the top of the spine. |
| <a id="property-root"></a> `root` | `string` | The bone that travels with the robot; it must be in `bones`. |
| <a id="property-segments"></a> `segments` | `object`[] | Bones turned once, before following, so the segment from `bone` to `child` points as the robot's segment from body `from` to body `to` does at qpos0: a T pose's arms come down to a robot's arms at its sides. Parents before children. |

***

### MjData

A model's state; the arrays are views on the wasm heap, live after each step.

#### Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-ctrl"></a> `ctrl` | `Float64Array` | - |
| <a id="property-geom_xmat"></a> `geom_xmat` | `Float64Array` | - |
| <a id="property-geom_xpos"></a> `geom_xpos` | `Float64Array` | - |
| <a id="property-qpos"></a> `qpos` | `Float64Array` | - |
| <a id="property-qvel"></a> `qvel` | `Float64Array` | - |
| <a id="property-time"></a> `time` | `number` | - |
| <a id="property-xfrc_applied"></a> `xfrc_applied` | `Float64Array` | A force and a torque applied to each body, world frame at its centre of mass, 6 per body. |
| <a id="property-xpos"></a> `xpos` | `Float64Array` | - |
| <a id="property-xquat"></a> `xquat` | `Float64Array` | - |

#### Methods

##### delete()

```ts
delete(): void;
```

###### Returns

`void`

***

### MjModel

A compiled model: sizes, options and the arrays this library reads.

#### Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-actuator_biastype"></a> `actuator_biastype` | `Int32Array` | Each actuator's bias: 0 none (a motor), 1 affine (a position or velocity servo). |
| <a id="property-actuator_trnid"></a> `actuator_trnid` | `Int32Array` | - |
| <a id="property-actuator_trntype"></a> `actuator_trntype` | `Int32Array` | What each actuator moves: 0 a joint. |
| <a id="property-body_mass"></a> `body_mass` | `Float64Array` | Each body's mass, kilograms. |
| <a id="property-body_parentid"></a> `body_parentid` | `Int32Array` | Each body's parent body; the world is body 0 and its own parent. |
| <a id="property-body_pos"></a> `body_pos` | `Float64Array` | Each body's position in its parent's frame at qpos0, 3 per body. |
| <a id="property-body_quat"></a> `body_quat` | `Float64Array` | Each body's orientation in its parent's frame at qpos0, [w, x, y, z] per body. |
| <a id="property-geom_dataid"></a> `geom_dataid` | `Int32Array` | - |
| <a id="property-geom_group"></a> `geom_group` | `Int32Array` | - |
| <a id="property-geom_rgba"></a> `geom_rgba` | `Float32Array` | - |
| <a id="property-geom_size"></a> `geom_size` | `Float64Array` | - |
| <a id="property-geom_type"></a> `geom_type` | `Int32Array` | - |
| <a id="property-jnt_axis"></a> `jnt_axis` | `Float64Array` | Each joint's axis in its body's frame, 3 per joint. |
| <a id="property-jnt_bodyid"></a> `jnt_bodyid` | `Int32Array` | - |
| <a id="property-jnt_dofadr"></a> `jnt_dofadr` | `Int32Array` | - |
| <a id="property-jnt_limited"></a> `jnt_limited` | `Uint8Array` | Whether each joint's range applies. |
| <a id="property-jnt_qposadr"></a> `jnt_qposadr` | `Int32Array` | - |
| <a id="property-jnt_range"></a> `jnt_range` | `Float64Array` | Each joint's range, lower and upper, used when `jnt_limited` is set. |
| <a id="property-jnt_type"></a> `jnt_type` | `Int32Array` | - |
| <a id="property-key_ctrl"></a> `key_ctrl` | `Float64Array` | Each keyframe's controls, nu per keyframe. |
| <a id="property-key_qpos"></a> `key_qpos` | `Float64Array` | Each keyframe's qpos, nq per keyframe. |
| <a id="property-mesh_face"></a> `mesh_face` | `Int32Array` | - |
| <a id="property-mesh_faceadr"></a> `mesh_faceadr` | `Int32Array` | - |
| <a id="property-mesh_facenum"></a> `mesh_facenum` | `Int32Array` | - |
| <a id="property-mesh_vert"></a> `mesh_vert` | `Float32Array` | - |
| <a id="property-mesh_vertadr"></a> `mesh_vertadr` | `Int32Array` | - |
| <a id="property-mesh_vertnum"></a> `mesh_vertnum` | `Int32Array` | - |
| <a id="property-name_actuatoradr"></a> `name_actuatoradr` | `Int32Array` | - |
| <a id="property-name_bodyadr"></a> `name_bodyadr` | `Int32Array` | - |
| <a id="property-name_jntadr"></a> `name_jntadr` | `Int32Array` | - |
| <a id="property-name_keyadr"></a> `name_keyadr` | `Int32Array` | - |
| <a id="property-names"></a> `names` | `Int8Array` | All names, zero terminated, and where each kind's names start. |
| <a id="property-nbody"></a> `nbody` | `number` | - |
| <a id="property-ngeom"></a> `ngeom` | `number` | - |
| <a id="property-njnt"></a> `njnt` | `number` | - |
| <a id="property-nkey"></a> `nkey` | `number` | - |
| <a id="property-nmesh"></a> `nmesh` | `number` | - |
| <a id="property-nq"></a> `nq` | `number` | - |
| <a id="property-nu"></a> `nu` | `number` | - |
| <a id="property-nv"></a> `nv` | `number` | - |
| <a id="property-opt"></a> `opt` | `object` | - |
| `opt.timestep` | `number` | - |
| <a id="property-qpos0"></a> `qpos0` | `Float64Array` | The reference configuration; a hinge turns its body by its angle minus this. |

#### Methods

##### delete()

```ts
delete(): void;
```

###### Returns

`void`

***

### MjVFS

MuJoCo's virtual file system, for the files a model names.

#### Methods

##### addBuffer()

```ts
addBuffer(name, bytes): void;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `name` | `string` |
| `bytes` | `Uint8Array` |

###### Returns

`void`

##### delete()

```ts
delete(): void;
```

###### Returns

`void`

***

### ModelFiles

A robot's main MJCF and the files it names.

#### Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-assets"></a> `assets` | `Map`\<`string`, `Uint8Array`\<`ArrayBufferLike`\>\> | Every other file by the path MuJoCo asks for. |
| <a id="property-missing-1"></a> `missing` | `string`[] | Paths the MJCF names that did not arrive. |
| <a id="property-xml"></a> `xml` | `string` | The main MJCF's text. |

***

### Mujoco

The MuJoCo module: the classes and functions this library calls.

#### Properties

| Property | Type |
| ------ | ------ |
| <a id="property-mjdata"></a> `MjData` | new (`model`) => [`MjData`](#mjdata) |
| <a id="property-mjmodel"></a> `MjModel` | `object` |
| `MjModel.from_xml_string` | (`xml`, `vfs?`) => [`MjModel`](#mjmodel) |
| <a id="property-mjtobj"></a> `mjtObj` | `Record`\<`string`, \{ `value`: `number`; \}\> |
| <a id="property-mjvfs"></a> `MjVFS` | new () => [`MjVFS`](#mjvfs) |

#### Methods

##### mj\_forward()

```ts
mj_forward(model, data): void;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `model` | [`MjModel`](#mjmodel) |
| `data` | [`MjData`](#mjdata) |

###### Returns

`void`

##### mj\_id2name()

```ts
mj_id2name(
   model, 
   type, 
   id
): string;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `model` | [`MjModel`](#mjmodel) |
| `type` | `number` |
| `id` | `number` |

###### Returns

`string`

##### mj\_resetData()

```ts
mj_resetData(model, data): void;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `model` | [`MjModel`](#mjmodel) |
| `data` | [`MjData`](#mjdata) |

###### Returns

`void`

##### mj\_resetDataKeyframe()

```ts
mj_resetDataKeyframe(
   model, 
   data, 
   key
): void;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `model` | [`MjModel`](#mjmodel) |
| `data` | [`MjData`](#mjdata) |
| `key` | `number` |

###### Returns

`void`

##### mj\_step()

```ts
mj_step(model, data): void;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `model` | [`MjModel`](#mjmodel) |
| `data` | [`MjData`](#mjdata) |

###### Returns

`void`

***

### MujocoOptions

Options for [loadMujoco](#loadmujoco).

#### Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-factory"></a> `factory?` | (`options?`) => `Promise`\<`unknown`\> | The default export of `@mujoco/mujoco`, when a bundler imports it. |
| <a id="property-onlicence"></a> `onLicence?` | (`line`) => `void` | Called once with [MUJOCO\_LICENCE](#mujoco_licence) when MuJoCo loads. |
| <a id="property-url"></a> `url?` | `string` | Where mujoco.js lives when no factory is given. Default [MUJOCO\_URL](#mujoco_url). |
| <a id="property-wasm"></a> `wasm?` | `string` \| `ArrayBuffer` \| `Uint8Array`\<`ArrayBufferLike`\> | The wasm as bytes or a URL. Default mujoco.wasm beside mujoco.js. |

***

### Pose

A body's world pose: position x y z and quaternion w x y z, in MuJoCo's frame.

#### Properties

| Property | Type |
| ------ | ------ |
| <a id="property-pos"></a> `pos` | \[`number`, `number`, `number`\] |
| <a id="property-quat"></a> `quat` | \[`number`, `number`, `number`, `number`\] |

## Variables

### G1

```ts
const G1: object;
```

The G1 from MuJoCo Menagerie, by URL, with its licence and download size.

#### Type Declaration

| Name | Type | Default value | Description |
| ------ | ------ | ------ | ------ |
| <a id="property-bytes"></a> `bytes` | `19666440` | `19_666_440` | The meshes the model uses, in bytes (vendor: GitHub's sizes). |
| <a id="property-joints-1"></a> `joints` | readonly \[`"left_hip_pitch_joint"`, `"left_hip_roll_joint"`, `"left_hip_yaw_joint"`, `"left_knee_joint"`, `"left_ankle_pitch_joint"`, `"left_ankle_roll_joint"`, `"right_hip_pitch_joint"`, `"right_hip_roll_joint"`, `"right_hip_yaw_joint"`, `"right_knee_joint"`, `"right_ankle_pitch_joint"`, `"right_ankle_roll_joint"`, `"waist_yaw_joint"`, `"waist_roll_joint"`, `"waist_pitch_joint"`, `"left_shoulder_pitch_joint"`, `"left_shoulder_roll_joint"`, `"left_shoulder_yaw_joint"`, `"left_elbow_joint"`, `"left_wrist_roll_joint"`, `"left_wrist_pitch_joint"`, `"left_wrist_yaw_joint"`, `"right_shoulder_pitch_joint"`, `"right_shoulder_roll_joint"`, `"right_shoulder_yaw_joint"`, `"right_elbow_joint"`, `"right_wrist_roll_joint"`, `"right_wrist_pitch_joint"`, `"right_wrist_yaw_joint"`\] | - | The 29 actuated joints in the model's order: legs, waist, arms. |
| <a id="property-keyframe"></a> `keyframe` | `"stand"` | `"stand"` | - |
| <a id="property-licence"></a> `licence` | `"unitree g1 model and meshes from mujoco menagerie, bsd-3-clause, copyright unitree robotics. they load at run time and are not part of this library."` | `"unitree g1 model and meshes from mujoco menagerie, bsd-3-clause, copyright unitree robotics. they load at run time and are not part of this library."` | - |
| <a id="property-name"></a> `name` | `"unitree g1, 29 joints"` | `"unitree g1, 29 joints"` | - |
| <a id="property-url-1"></a> `url` | `"https://raw.githubusercontent.com/google-deepmind/mujoco_menagerie/98a70c569c4c1b6da467a20012f766ee1f8dc521/unitree_g1/scene.xml"` | `"https://raw.githubusercontent.com/google-deepmind/mujoco_menagerie/98a70c569c4c1b6da467a20012f766ee1f8dc521/unitree_g1/scene.xml"` | The scene (floor and light) that includes the robot, at menagerie commit 98a70c5. |

***

### G1\_FOLLOW

```ts
const G1_FOLLOW: FollowMap;
```

The Unitree G1, both models (MuJoCo Menagerie's and the gear-sonic deploy model share
these body names). At its zero pose the legs hang straight, the arms hang at the sides and
the forearms point forward, elbows at a right angle (measured).

***

### MUJOCO\_LICENCE

```ts
const MUJOCO_LICENCE: "mujoco by google deepmind, under the apache license 2.0 (https://github.com/google-deepmind/mujoco). it loads at run time and is not part of this library." = "mujoco by google deepmind, under the apache license 2.0 (https://github.com/google-deepmind/mujoco). it loads at run time and is not part of this library.";
```

The line a page shows the first time MuJoCo loads.

***

### MUJOCO\_URL

```ts
const MUJOCO_URL: "https://cdn.jsdelivr.net/npm/@mujoco/mujoco@4.0.1/mujoco.js";
```

Where MuJoCo loads from when no factory is given.

***

### MUJOCO\_VERSION

```ts
const MUJOCO_VERSION: "4.0.1" = "4.0.1";
```

The @mujoco/mujoco version the default URL pins.

## Functions

### fetchModel()

```ts
function fetchModel(url, o?): Promise<ModelFiles>;
```

A robot from the URL of its main MJCF; every file it names is fetched beside it, or for files that
are not MJCF beside `assetBase` when given (a repository whose meshes live on another host, such as
Git LFS).

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `url` | `string` |
| `o?` | \{ `assetBase?`: `string`; `fetch?`: (`input`, `init?`) => `Promise`\<`Response`\>; `onFile?`: (`path`, `done`, `of`) => `void`; \} |
| `o.assetBase?` | `string` |
| `o.fetch?` | (`input`, `init?`) => `Promise`\<`Response`\> |
| `o.onFile?` | (`path`, `done`, `of`) => `void` |

#### Returns

`Promise`\<[`ModelFiles`](#modelfiles)\>

***

### filesFrom()

```ts
function filesFrom(list): Promise<ModelFiles>;
```

A robot from a file list: an `<input type="file" webkitdirectory>` keeps each file's path in the folder;
loose files are keyed by name only, so a model whose meshes sit in a folder needs the folder picked. The
main MJCF is the one with a worldbody that no other file includes.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `list` | `Iterable`\<`File`\> |

#### Returns

`Promise`\<[`ModelFiles`](#modelfiles)\>

***

### loadMujoco()

```ts
function loadMujoco(o?): Promise<Mujoco>;
```

Loads MuJoCo once per factory or URL and resolves to the module.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `o?` | [`MujocoOptions`](#mujocooptions) |

#### Returns

`Promise`\<[`Mujoco`](#mujoco)\>

***

### referencedFiles()

```ts
function referencedFiles(text, dirs?): object;
```

The files one MJCF names, split into includes and the rest, joined onto its compiler's directories.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `text` | `string` |
| `dirs?` | \{ `assetdir?`: `string`; `meshdir?`: `string`; `texturedir?`: `string`; \} |
| `dirs.assetdir?` | `string` |
| `dirs.meshdir?` | `string` |
| `dirs.texturedir?` | `string` |

#### Returns

`object`

| Name | Type |
| ------ | ------ |
| `files` | `string`[] |
| `includes` | `string`[] |

***

### restPoses()

```ts
function restPoses(model): Pose[];
```

Every body's world pose at qpos0 (hinge and slide joints at their reference, a free root
where the model places it), from the chain of body offsets. Body 0 is the world.

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `model` | `Pick`\<[`MjModel`](#mjmodel), `"nbody"` \| `"body_parentid"` \| `"body_pos"` \| `"body_quat"`\> |

#### Returns

[`Pose`](#pose-1)[]
