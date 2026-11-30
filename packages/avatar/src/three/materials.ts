/**
 * Material repair for loaded characters: Phong and Lambert turned into
 * standard materials, alpha cutouts, black bases under textures whitened,
 * duplicate and failed maps dropped, colour maps set to sRGB.
 */

import { type Color, type Material, Mesh, MeshLambertMaterial, MeshPhongMaterial, MeshStandardMaterial, type Object3D, type SkinnedMesh, SRGBColorSpace, Texture } from "three";

/** Alpha cutoff, double sided faces and the broken texture test of the material repair. */
export interface RepairOptions {
  /** Alpha cutoff for materials turned into cutouts. Default 0.5. */
  cutoff?: number;
  /** Render both faces for meshes whose name passes, or for all when true. */
  doubleSided?: boolean | ((mesh: Mesh) => boolean);
  /** A texture whose image failed; default checks for a finished image of zero width. */
  isBroken?: (t: Texture) => boolean;
}

/** What the material repair changed, counted per kind. */
export interface RepairReport {
  /** Phong and Lambert materials replaced by MeshStandardMaterial. */
  converted: number;
  /** Materials turned into alpha cutouts. */
  cutouts: number;
  /** Black base colors under a texture reset to white. */
  whitened: number;
  /** Duplicate alpha maps and failed maps removed. */
  droppedMaps: number;
  /** Color maps set to sRGB. */
  colorSpace: number;
  /** Missing color maps filled from a dropped file named like the material. */
  byName: number;
  /** Missing color maps filled from the file that owns the material's UV tile. */
  byTile: number;
  /** Missing color maps filled from the image that covers the material's UVs best. */
  byCoverage: number;
  /** Texture references and materials no file was found for. */
  misses: string[];
}

const MAP_SLOTS = ["map", "normalMap", "emissiveMap", "alphaMap", "roughnessMap", "metalnessMap", "aoMap", "bumpMap", "specularMap"] as const;

function defaultBroken(t: Texture): boolean {
  const img = t.image as { width?: number; naturalWidth?: number; complete?: boolean } | null | undefined;
  if (!img) return false;
  const w = img.naturalWidth ?? img.width;
  return img.complete === true && w === 0;
}

/**
 * Blinn-Phong shininess to a roughness: sqrt(2 / (n + 2)), the usual
 * Beckmann correspondence (inferred), clamped to 0.15 to 1.
 */
export const roughnessFromShininess = (n: number): number => Math.min(1, Math.max(0.15, Math.sqrt(2 / (Math.max(0, n) + 2))));

type AnyMat = Material & Record<string, unknown>;

function toStandard(m: MeshPhongMaterial | MeshLambertMaterial): MeshStandardMaterial {
  const s = new MeshStandardMaterial({
    name: m.name,
    color: m.color.clone(),
    map: m.map,
    emissive: m.emissive.clone(),
    emissiveMap: m.emissiveMap,
    emissiveIntensity: m.emissiveIntensity,
    alphaMap: m.alphaMap,
    normalMap: (m as MeshPhongMaterial).normalMap ?? null,
    transparent: m.transparent,
    opacity: m.opacity,
    side: m.side,
    alphaTest: m.alphaTest,
    vertexColors: m.vertexColors,
    roughness: m instanceof MeshPhongMaterial ? roughnessFromShininess(m.shininess) : 0.9,
    metalness: 0,
  });
  s.userData = { ...m.userData, repairedFrom: m.type };
  return s;
}

/**
 * Fixes the exporter errors that make dropped models look wrong: Phong and
 * Lambert become MeshStandardMaterial; an opaque material flagged
 * transparent becomes a cutout (teeth and eye sorting); zero opacity over a
 * texture becomes a cutout (Blender alpha setup); black base color under a
 * texture becomes white; an alpha map that repeats the color map is
 * dropped (FBXLoader reads it from the green channel); failed maps are
 * dropped; color maps are sRGB; skinned meshes are never frustum culled,
 * since their bounds stay at the rest pose.
 */
export function repairMaterials(root: Object3D, opts: RepairOptions = {}): RepairReport {
  const r: RepairReport = { converted: 0, cutouts: 0, whitened: 0, droppedMaps: 0, colorSpace: 0, byName: 0, byTile: 0, byCoverage: 0, misses: [] };
  const cutoff = opts.cutoff ?? 0.5;
  const broken = opts.isBroken ?? defaultBroken;
  const done = new Map<Material, Material>();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    if ((mesh as SkinnedMesh).isSkinnedMesh) mesh.frustumCulled = false;
    const two = typeof opts.doubleSided === "function" ? opts.doubleSided(mesh) : opts.doubleSided === true;
    const fix = (m: Material): Material => {
      const seen = done.get(m);
      if (seen) return seen;
      let out: Material = m;
      if (m instanceof MeshPhongMaterial || m instanceof MeshLambertMaterial) {
        out = toStandard(m);
        r.converted++;
      }
      const a = out as AnyMat;
      for (const slot of MAP_SLOTS) {
        const t = a[slot] as Texture | null | undefined;
        if (t && broken(t)) {
          a[slot] = null;
          r.droppedMaps++;
        }
      }
      const map = a.map as Texture | null | undefined;
      const alphaMap = a.alphaMap as Texture | null | undefined;
      if (map && alphaMap && (alphaMap === map || (alphaMap.image != null && alphaMap.image === map.image))) {
        a.alphaMap = null;
        r.droppedMaps++;
      }
      const color = a.color as Color | undefined;
      if (map && color && color.r === 0 && color.g === 0 && color.b === 0) {
        color.setRGB(1, 1, 1);
        r.whitened++;
      }
      if (map && out.opacity <= 0.001) {
        out.opacity = 1;
        out.transparent = false;
        out.alphaTest = cutoff;
        out.depthWrite = true;
        r.cutouts++;
      } else if (out.transparent && out.opacity >= 0.99 && !(a.alphaMap as Texture | null)) {
        out.transparent = false;
        out.alphaTest = Math.max(out.alphaTest, cutoff);
        out.depthWrite = true;
        r.cutouts++;
      }
      for (const slot of ["map", "emissiveMap"] as const) {
        const t = a[slot] as Texture | null | undefined;
        if (t && t.colorSpace !== SRGBColorSpace) {
          t.colorSpace = SRGBColorSpace;
          t.needsUpdate = true;
          r.colorSpace++;
        }
      }
      if (two) out.side = 2;
      out.needsUpdate = true;
      // the replaced material is unused now; its maps live on in the new one
      if (out !== m) m.dispose();
      done.set(m, out);
      return out;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(fix) : fix(mesh.material);
  });
  return r;
}
