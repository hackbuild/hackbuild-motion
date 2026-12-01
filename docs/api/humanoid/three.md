# three

## Classes

### BodyFollow

Drives a humanoid body from a [Humanoid](index.md#humanoid): call `update` after each step.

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

#### Properties

| Property | Modifier | Type | Default value | Description |
| ------ | ------ | ------ | ------ | ------ |
| <a id="property-missing"></a> `missing` | `readonly` | `string`[] | `[]` | Bones of the map the body lacks, robot bodies the robot lacks, and segments that could not be posed for want of either; those are left as they are. |

#### Methods

##### reset()

```ts
reset(): void;
```

Puts every bone this follower touched back as it found it.

###### Returns

`void`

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

A body to drive: its root and its bones by VRM 1.0 name, as `@hackbuild/avatar` loads one.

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

## Type Aliases

### Forward

```ts
type Forward = "x" | "-x" | "y" | "-y";
```

The axis a robot faces in its model.
