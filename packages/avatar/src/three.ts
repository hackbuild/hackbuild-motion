/**
 * The three.js side of @hackbuild/avatar: load a character, repair its
 * materials, put it in the normalized humanoid space, collect wardrobe
 * parts, bind expressions, and hide the head for first person renders.
 * Each concern lives in its own file under three/; this entry re-exports them.
 */

export { roughnessFromShininess, repairMaterials, type RepairOptions, type RepairReport } from "./three/materials.js";
export { readyOf, managerForFiles, fillMaps, applyStartingVisibility, type FileTextures } from "./three/files.js";
export { normalizeHumanoid, type NormalizeOptions, type Humanoid } from "./three/humanoid.js";
export { Wardrobe, type Part } from "./three/wardrobe.js";
export { ExpressionRig, type ExpressionSink } from "./three/expressions.js";
export { HeadHider, posedBounds } from "./three/first-person.js";
export { disposeObject, loadAvatar, type AvatarSource, type VrmHook, type VrmResult, type LoadOptions, type Avatar } from "./three/load.js";
export { bakeScale } from "./bake.js";
export * from "./maps.js";
