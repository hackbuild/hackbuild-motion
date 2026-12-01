# three

## Classes

### BodyFollow

Drives a humanoid body from a [Humanoid](index.md#humanoid): call `update` after each step.

#### Extends

- `BodyLink`

#### Constructors

##### Constructor

```ts
new BodyFollow(
   sim, 
   body, 
   o?
): BodyFollow;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `sim` | [`Humanoid`](index.md#humanoid) |
| `body` | [`FollowBody`](#followbody) |
| `o?` | [`BodyFollowOptions`](#bodyfollowoptions) |

###### Returns

[`BodyFollow`](#bodyfollow)

###### Overrides

`BodyLink.constructor`

#### Properties

| Property | Modifier | Type | Default value | Description | Inherited from |
| ------ | ------ | ------ | ------ | ------ | ------ |
| <a id="property-_p"></a> `_p` | `protected` | `Quaternion` | `...` | - | [`PoseToRobot`](#posetorobot).[`_p`](#property-_p-1) |
| <a id="property-_q"></a> `_q` | `protected` | `Quaternion` | `...` | - | [`PoseToRobot`](#posetorobot).[`_q`](#property-_q-1) |
| <a id="property-_r"></a> `_r` | `protected` | `Quaternion` | `...` | - | [`PoseToRobot`](#posetorobot).[`_r`](#property-_r-1) |
| <a id="property-_root"></a> `_root` | `protected` | `Quaternion` | `...` | - | [`PoseToRobot`](#posetorobot).[`_root`](#property-_root-1) |
| <a id="property-_v"></a> `_v` | `protected` | `Vector3` | `...` | - | [`PoseToRobot`](#posetorobot).[`_v`](#property-_v-1) |
| <a id="property-_w"></a> `_w` | `protected` | `Vector3` | `...` | - | [`PoseToRobot`](#posetorobot).[`_w`](#property-_w-1) |
| <a id="property-body"></a> `body` | `protected readonly` | [`FollowBody`](#followbody) | `undefined` | - | [`PoseToRobot`](#posetorobot).[`body`](#property-body-1) |
| <a id="property-bodyrest"></a> `bodyRest` | `protected` | `Vector3` | `...` | - | [`PoseToRobot`](#posetorobot).[`bodyRest`](#property-bodyrest-1) |
| <a id="property-entries"></a> `entries` | `protected` | `LinkEntry`[] | `[]` | - | `BodyLink.entries` |
| <a id="property-hipsrest"></a> `hipsRest` | `protected` | `Vector3` | `...` | - | [`PoseToRobot`](#posetorobot).[`hipsRest`](#property-hipsrest-1) |
| <a id="property-missing"></a> `missing` | `readonly` | `string`[] | `[]` | Bones of the map the body lacks, robot bodies the robot lacks, and segments that could not be posed for want of either; those are left as they are. | `BodyLink.missing` |
| <a id="property-rest"></a> `rest` | `protected readonly` | [`Pose`](index.md#pose-1)[] | `undefined` | - | `BodyLink.rest` |
| <a id="property-rootentry"></a> `rootEntry` | `protected` | `LinkEntry` \| `null` | `null` | - | [`PoseToRobot`](#posetorobot).[`rootEntry`](#property-rootentry-1) |
| <a id="property-scale"></a> `scale` | `protected` | `number` | `1` | - | [`PoseToRobot`](#posetorobot).[`scale`](#property-scale-1) |
| <a id="property-sim"></a> `sim` | `protected readonly` | [`Humanoid`](index.md#humanoid) | `undefined` | - | [`PoseToRobot`](#posetorobot).[`sim`](#property-sim-1) |
| <a id="property-turn"></a> `turn` | `protected readonly` | `Quaternion` | `undefined` | - | `BodyLink.turn` |
| <a id="property-turninv"></a> `turnInv` | `protected readonly` | `Quaternion` | `undefined` | - | `BodyLink.turnInv` |

#### Methods

##### reset()

```ts
reset(): void;
```

Puts every bone this follower touched back as it found it.

###### Returns

`void`

##### restore()

```ts
protected restore(): void;
```

Puts every bone the calibration touched back as it was found.

###### Returns

`void`

###### Inherited from

`BodyLink.restore`

##### rootPos()

```ts
protected rootPos(node, out): Vector3;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `node` | `Object3D` |
| `out` | `Vector3` |

###### Returns

`Vector3`

###### Inherited from

`BodyLink.rootPos`

##### rootQuat()

```ts
protected rootQuat(node, out): Quaternion;
```

A node's world rotation in the body's root space.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `node` | `Object3D` |
| `out` | `Quaternion` |

###### Returns

`Quaternion`

###### Inherited from

`BodyLink.rootQuat`

##### setRootPos()

```ts
protected setRootPos(node, p): void;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `node` | `Object3D` |
| `p` | `Vector3` |

###### Returns

`void`

###### Inherited from

`BodyLink.setRootPos`

##### setRootQuat()

```ts
protected setRootQuat(node, q): void;
```

Gives a node a rotation in root space, through its parent's.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `node` | `Object3D` |
| `q` | `Quaternion` |

###### Returns

`void`

###### Inherited from

`BodyLink.setRootQuat`

##### update()

```ts
update(): void;
```

Poses the body from the robot's last step; does nothing once the robot is disposed.

###### Returns

`void`

***

### HumanoidView

A three.js group that follows a [Humanoid](index.md#humanoid); add `root` to a scene and call `update` after each step.

#### Constructors

##### Constructor

```ts
new HumanoidView(sim, o?): HumanoidView;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `sim` | [`Humanoid`](index.md#humanoid) |
| `o?` | [`HumanoidViewOptions`](#humanoidviewoptions) |

###### Returns

[`HumanoidView`](#humanoidview)

#### Properties

| Property | Modifier | Type |
| ------ | ------ | ------ |
| <a id="property-root"></a> `root` | `readonly` | `Group`\<`Object3DEventMap`\> |

#### Accessors

##### count

###### Get Signature

```ts
get count(): number;
```

Meshes drawn.

###### Returns

`number`

#### Methods

##### dispose()

```ts
dispose(): void;
```

Removes the group and frees its geometries and materials.

###### Returns

`void`

##### update()

```ts
update(): void;
```

Moves every mesh to its geom's pose after the last step; does nothing once the robot is disposed.

###### Returns

`void`

##### worldOf()

```ts
worldOf(body, out?): Vector3;
```

Where a body of the robot is in the scene, as of the last step: its MuJoCo position through this
view's root, so a camera can follow it. Throws for a name the model lacks.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `body` | `string` |
| `out?` | `Vector3` |

###### Returns

`Vector3`

***

### PoseToRobot

Reads a humanoid body's pose as robot joint angles.

#### Extends

- `BodyLink`

#### Constructors

##### Constructor

```ts
new PoseToRobot(
   sim, 
   body, 
   o?
): PoseToRobot;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `sim` | [`Humanoid`](index.md#humanoid) |
| `body` | [`FollowBody`](#followbody) |
| `o?` | [`PoseToRobotOptions`](#posetorobotoptions) |

###### Returns

[`PoseToRobot`](#posetorobot)

###### Overrides

`BodyLink.constructor`

#### Properties

| Property | Modifier | Type | Default value | Description | Inherited from |
| ------ | ------ | ------ | ------ | ------ | ------ |
| <a id="property-_p-1"></a> `_p` | `protected` | `Quaternion` | `...` | - | `BodyLink._p` |
| <a id="property-_q-1"></a> `_q` | `protected` | `Quaternion` | `...` | - | `BodyLink._q` |
| <a id="property-_r-1"></a> `_r` | `protected` | `Quaternion` | `...` | - | `BodyLink._r` |
| <a id="property-_root-1"></a> `_root` | `protected` | `Quaternion` | `...` | - | `BodyLink._root` |
| <a id="property-_v-1"></a> `_v` | `protected` | `Vector3` | `...` | - | `BodyLink._v` |
| <a id="property-_w-1"></a> `_w` | `protected` | `Vector3` | `...` | - | `BodyLink._w` |
| <a id="property-body-1"></a> `body` | `protected readonly` | [`FollowBody`](#followbody) | `undefined` | - | `BodyLink.body` |
| <a id="property-bodyrest-1"></a> `bodyRest` | `protected` | `Vector3` | `...` | - | `BodyLink.bodyRest` |
| <a id="property-entries-1"></a> `entries` | `protected` | `LinkEntry`[] | `[]` | - | `BodyLink.entries` |
| <a id="property-hipsrest-1"></a> `hipsRest` | `protected` | `Vector3` | `...` | - | `BodyLink.hipsRest` |
| <a id="property-missing-1"></a> `missing` | `readonly` | `string`[] | `[]` | Bones of the map the body lacks, robot bodies the robot lacks, and segments that could not be posed for want of either; those are left as they are. | `BodyLink.missing` |
| <a id="property-residual"></a> `residual` | `readonly` | `Record`\<`string`, `number`\> | `{}` | The angle left between each mapped robot body and its bone after the last read, radians. | - |
| <a id="property-rest-1"></a> `rest` | `protected readonly` | [`Pose`](index.md#pose-1)[] | `undefined` | - | `BodyLink.rest` |
| <a id="property-rootentry-1"></a> `rootEntry` | `protected` | `LinkEntry` \| `null` | `null` | - | `BodyLink.rootEntry` |
| <a id="property-scale-1"></a> `scale` | `protected` | `number` | `1` | - | `BodyLink.scale` |
| <a id="property-sim-1"></a> `sim` | `protected readonly` | [`Humanoid`](index.md#humanoid) | `undefined` | - | `BodyLink.sim` |
| <a id="property-turn-1"></a> `turn` | `protected readonly` | `Quaternion` | `undefined` | - | `BodyLink.turn` |
| <a id="property-turninv-1"></a> `turnInv` | `protected readonly` | `Quaternion` | `undefined` | - | `BodyLink.turnInv` |

#### Methods

##### read()

```ts
read(): number[];
```

The joint angles, in the order of `joints`, that turn each mapped robot body as its bone is
turned now (radians, absolute, inside each joint's range). A joint no mapped body moves keeps
its last value; a joint the robot lacks reads 0.

###### Returns

`number`[]

##### restore()

```ts
protected restore(): void;
```

Puts every bone the calibration touched back as it was found.

###### Returns

`void`

###### Inherited from

`BodyLink.restore`

##### rootPos()

```ts
protected rootPos(node, out): Vector3;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `node` | `Object3D` |
| `out` | `Vector3` |

###### Returns

`Vector3`

###### Inherited from

`BodyLink.rootPos`

##### rootQuat()

```ts
protected rootQuat(node, out): Quaternion;
```

A node's world rotation in the body's root space.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `node` | `Object3D` |
| `out` | `Quaternion` |

###### Returns

`Quaternion`

###### Inherited from

`BodyLink.rootQuat`

##### setRootPos()

```ts
protected setRootPos(node, p): void;
```

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `node` | `Object3D` |
| `p` | `Vector3` |

###### Returns

`void`

###### Inherited from

`BodyLink.setRootPos`

##### setRootQuat()

```ts
protected setRootQuat(node, q): void;
```

Gives a node a rotation in root space, through its parent's.

###### Parameters

| Parameter | Type |
| ------ | ------ |
| `node` | `Object3D` |
| `q` | `Quaternion` |

###### Returns

`void`

###### Inherited from

`BodyLink.setRootQuat`

## Interfaces

### BodyFollowOptions

Options for [BodyFollow](#bodyfollow).

#### Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-forward"></a> `forward?` | [`Forward`](#forward) | The axis the robot faces in its model, as [HumanoidView](#humanoidview) takes it. Default "x". |
| <a id="property-map"></a> `map?` | [`FollowMap`](index.md#followmap) | Robot bodies to humanoid bones. Default [G1\_FOLLOW](index.md#g1_follow). |
| <a id="property-travel"></a> `travel?` | `boolean` | Move the hips with the robot's root body, scaled to the body's hip height. Default true; false turns the body in place. |

***

### FollowBody

A body to drive or read: its root and its bones by VRM 1.0 name, as `@hackbuild/avatar` loads one.

#### Properties

| Property | Type |
| ------ | ------ |
| <a id="property-bones"></a> `bones` | `Partial`\<`Record`\<`string`, `Object3D`\>\> |
| <a id="property-root-1"></a> `root` | `Object3D` |

***

### HumanoidViewOptions

Options for [HumanoidView](#humanoidview).

#### Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-floor"></a> `floor?` | `boolean` | Draw plane geoms (the scene's floor). Default false: the page has its own. |
| <a id="property-forward-1"></a> `forward?` | [`Forward`](#forward) | The axis the robot faces in its model, turned to +Z. Default "x", as MuJoCo Menagerie's humanoids face. |
| <a id="property-groups"></a> `groups?` | `number`[] | Geom groups to draw. Default 0, 1 and 2, MuJoCo's visible groups. |

***

### PoseToRobotOptions

Options for [PoseToRobot](#posetorobot).

#### Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-forward-2"></a> `forward?` | [`Forward`](#forward) | The axis the robot faces in its model, as [HumanoidView](#humanoidview) takes it. Default "x". |
| <a id="property-joints"></a> `joints?` | readonly `string`[] | The joints `read` returns, in this order. Default `G1.joints`. |
| <a id="property-map-1"></a> `map?` | [`FollowMap`](index.md#followmap) | Robot bodies to humanoid bones. Default [G1\_FOLLOW](index.md#g1_follow). |

## Type Aliases

### Forward

```ts
type Forward = "x" | "-x" | "y" | "-y";
```

The axis a robot faces in its model.
