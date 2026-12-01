/**
 * The robot in three.js: one mesh per visible geom (spheres, capsules,
 * cylinders, boxes, ellipsoids, planes and MuJoCo's own meshes, each mesh's
 * geometry shared), coloured from the geom's material or rgba, moved each
 * frame from the geoms' world poses. MuJoCo is z up; the view's root turns
 * that to y up and the robot's forward axis to +Z, the family's humanoid
 * space. Collision geoms (group 3 and up) stay hidden unless asked for.
 */

import { BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry, Vector3, type Material } from "three";
import type { Humanoid } from "./sim.js";
import { TURN, type Forward } from "./frame.js";

/** Options for {@link HumanoidView}. */
export interface HumanoidViewOptions {
  /** Geom groups to draw. Default 0, 1 and 2, MuJoCo's visible groups. */
  groups?: number[];
  /** Draw plane geoms (the scene's floor). Default false: the page has its own. */
  floor?: boolean;
  /** The axis the robot faces in its model, turned to +Z. Default "x", as MuJoCo Menagerie's humanoids face. */
  forward?: Forward;
}

const PLANE = 0, SPHERE = 2, CAPSULE = 3, ELLIPSOID = 4, CYLINDER = 5, BOX = 6, MESH = 7;

/** A three.js group that follows a {@link Humanoid}; add `root` to a scene and call `update` after each step. */
export class HumanoidView {
  readonly root = new Group();
  private inner = new Group();
  private meshes: { mesh: Mesh; geom: number }[] = [];
  private shared = new Map<number, BufferGeometry>();
  private owned: (BufferGeometry | Material)[] = [];

  constructor(private sim: Humanoid, o: HumanoidViewOptions = {}) {
    const m = sim.model as Humanoid["model"] & { geom_matid?: Int32Array; mat_rgba?: Float32Array };
    const groups = new Set(o.groups ?? [0, 1, 2]);
    this.root.name = "humanoid";
    this.root.rotation.y = TURN[o.forward ?? "x"];
    this.inner.rotation.x = -Math.PI / 2;
    this.root.add(this.inner);
    for (let g = 0; g < m.ngeom; g++) {
      const type = m.geom_type[g]!;
      if (!groups.has(m.geom_group[g]!) || (type === PLANE && !o.floor)) continue;
      const geo = this.geometry(g, type);
      if (!geo) continue;
      // a geom's own rgba wins; MuJoCo's default rgba (0.5 0.5 0.5 1) gives way to the geom's material
      const mat = m.geom_matid?.[g] ?? -1;
      const own = m.geom_rgba.subarray(g * 4, g * 4 + 4);
      const plain = own[0] === 0.5 && own[1] === 0.5 && own[2] === 0.5 && own[3] === 1;
      const rgba = plain && mat >= 0 && m.mat_rgba ? m.mat_rgba.subarray(mat * 4, mat * 4 + 4) : own;
      const material = new MeshStandardMaterial({ roughness: 0.6, metalness: 0.1, transparent: rgba[3]! < 1, opacity: rgba[3]! });
      material.color.setRGB(rgba[0]!, rgba[1]!, rgba[2]!);
      this.owned.push(material);
      const mesh = new Mesh(geo, material);
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = mesh.receiveShadow = type !== PLANE;
      this.inner.add(mesh);
      this.meshes.push({ mesh, geom: g });
    }
    this.update();
  }

  private geometry(g: number, type: number): BufferGeometry | null {
    const m = this.sim.model;
    const s = m.geom_size.subarray(g * 3, g * 3 + 3);
    const own = <T extends BufferGeometry>(geo: T) => (this.owned.push(geo), geo);
    switch (type) {
      case SPHERE:
        return own(new SphereGeometry(s[0], 20, 14));
      case ELLIPSOID:
        return own(new SphereGeometry(1, 20, 14).scale(s[0]!, s[1]!, s[2]!));
      case CAPSULE:
        return own(new CapsuleGeometry(s[0], 2 * s[1]!, 6, 16).rotateX(Math.PI / 2));
      case CYLINDER:
        return own(new CylinderGeometry(s[0], s[0], 2 * s[1]!, 20).rotateX(Math.PI / 2));
      case BOX:
        return own(new BoxGeometry(2 * s[0]!, 2 * s[1]!, 2 * s[2]!));
      case PLANE:
        return own(new PlaneGeometry(s[0] ? 2 * s[0] : 40, s[1] ? 2 * s[1] : 40));
      case MESH: {
        const id = m.geom_dataid[g]!;
        if (id < 0) return null;
        const have = this.shared.get(id);
        if (have) return have;
        const v = m.mesh_vertadr[id]!, nv = m.mesh_vertnum[id]!, f = m.mesh_faceadr[id]!, nf = m.mesh_facenum[id]!;
        const geo = new BufferGeometry();
        geo.setAttribute("position", new BufferAttribute(m.mesh_vert.slice(v * 3, (v + nv) * 3), 3));
        geo.setIndex(new BufferAttribute(Uint32Array.from(m.mesh_face.subarray(f * 3, (f + nf) * 3)), 1));
        geo.computeVertexNormals();
        this.shared.set(id, geo);
        return own(geo);
      }
      default:
        return null;
    }
  }

  /** Moves every mesh to its geom's pose after the last step; does nothing once the robot is disposed. */
  update(): void {
    if (this.sim.disposed) return;
    const p = this.sim.data.geom_xpos, r = this.sim.data.geom_xmat;
    for (const { mesh, geom: g } of this.meshes) {
      const a = g * 9, b = g * 3;
      mesh.matrix.set(r[a]!, r[a + 1]!, r[a + 2]!, p[b]!, r[a + 3]!, r[a + 4]!, r[a + 5]!, p[b + 1]!, r[a + 6]!, r[a + 7]!, r[a + 8]!, p[b + 2]!, 0, 0, 0, 1);
      mesh.matrixWorldNeedsUpdate = true;
    }
  }

  /**
   * Where a body of the robot is in the scene, as of the last step: its MuJoCo position through this
   * view's root, so a camera can follow it. Throws for a name the model lacks.
   */
  worldOf(body: string, out = new Vector3()): Vector3 {
    const p = this.sim.pose(body);
    if (!p) throw new RangeError(`humanoid view: the model has no body named ${body}.`);
    this.inner.updateWorldMatrix(true, false);
    return this.inner.localToWorld(out.fromArray(p.pos));
  }

  /** Meshes drawn. */
  get count(): number {
    return this.meshes.length;
  }

  /** Removes the group and frees its geometries and materials. */
  dispose(): void {
    this.root.removeFromParent();
    for (const o of this.owned) o.dispose();
    this.meshes = [];
  }
}

export { BodyFollow, type BodyFollowOptions, type FollowBody } from "./follow-three.js";
export { PoseToRobot, type PoseToRobotOptions } from "./pose-three.js";
export type { Forward } from "./frame.js";
