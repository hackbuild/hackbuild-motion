# three

## Classes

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

### HumanoidViewOptions

Options for [HumanoidView](#humanoidview).

#### Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-floor"></a> `floor?` | `boolean` | Draw plane geoms (the scene's floor). Default false: the page has its own. |
| <a id="property-forward"></a> `forward?` | `"x"` \| `"-x"` \| `"y"` \| `"-y"` | The axis the robot faces in its model, turned to +Z. Default "x", as MuJoCo Menagerie's humanoids face. |
| <a id="property-groups"></a> `groups?` | `number`[] | Geom groups to draw. Default 0, 1 and 2, MuJoCo's visible groups. |
