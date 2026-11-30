/**
 * The wardrobe: a character's meshes as parts in groups (hair, top,
 * shoes and so on) that show and hide together.
 */

import { type Material, Mesh, type Object3D } from "three";
import { alternates, categorize, GROUP_ORDER, type PartGroup, partLabel, type SlotLabel } from "../wardrobe.js";

/** One wardrobe part: its slot, group, meshes and, for a merged mesh, its material. */
export interface Part {
  id: string;
  name: string;
  label: SlotLabel | null;
  group: PartGroup | "other";
  /** Meshes the toggle shows and hides. */
  meshes: Mesh[];
  /** Set when the part is one material of a merged mesh. */
  material?: Material;
  visible: boolean;
}

/**
 * Parts per mesh, or per material when one mesh carries several named
 * materials (merged MMD style meshes). Alternate garment states start
 * hidden. Slots hold several parts; `equip` shows one and hides the rest of
 * its slot.
 */
export class Wardrobe {
  readonly parts: Part[] = [];

  static from(root: Object3D): Wardrobe {
    const w = new Wardrobe();
    const meshes: Mesh[] = [];
    root.traverse((o) => {
      if ((o as Mesh).isMesh) meshes.push(o as Mesh);
    });
    let n = 0;
    for (const mesh of meshes) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const named = mats.filter((m) => m.name);
      const meshCat = categorize(mesh.name);
      if (mats.length > 1 && named.length === mats.length && !(meshCat && meshCat.group !== "base")) {
        for (const m of mats) {
          const c = categorize(m.name);
          w.parts.push({ id: `p${n++}`, name: partLabel(m.name), label: c?.label ?? null, group: c?.group ?? "other", meshes: [mesh], material: m, visible: m.visible });
        }
      } else {
        const c = meshCat ?? (named[0] ? categorize(named[0].name) : null);
        w.parts.push({ id: `p${n++}`, name: partLabel(mesh.name || named[0]?.name || `mesh ${n}`), label: c?.label ?? null, group: c?.group ?? "other", meshes: [mesh], visible: mesh.visible });
      }
    }
    const alt = alternates(w.parts.map((p) => p.name));
    for (const p of w.parts) if (alt.has(p.name)) w.setVisible(p.id, false);
    const rank = (g: Part["group"]) => (g === "other" ? GROUP_ORDER.length - 0.5 : GROUP_ORDER.indexOf(g));
    w.parts.sort((a, b) => rank(a.group) - rank(b.group));
    return w;
  }

  get(id: string): Part | undefined {
    return this.parts.find((p) => p.id === id);
  }

  slot(label: SlotLabel): Part[] {
    return this.parts.filter((p) => p.label === label);
  }

  setVisible(id: string, on: boolean): void {
    const p = this.get(id);
    if (!p) return;
    p.visible = on;
    if (p.material) p.material.visible = on;
    else for (const m of p.meshes) m.visible = on;
  }

  toggle(id: string): boolean {
    const p = this.get(id);
    if (p) this.setVisible(id, !p.visible);
    return p?.visible ?? false;
  }

  /** Shows a part and hides the other parts in its slot. */
  equip(id: string): void {
    const p = this.get(id);
    if (!p) return;
    if (p.label) for (const o of this.slot(p.label)) if (o.id !== id) this.setVisible(o.id, false);
    this.setVisible(id, true);
  }

  snapshot(): Record<string, boolean> {
    return Object.fromEntries(this.parts.map((p) => [p.id, p.visible]));
  }

  restore(s: Record<string, boolean>): void {
    for (const [id, v] of Object.entries(s)) this.setVisible(id, v);
  }
}
