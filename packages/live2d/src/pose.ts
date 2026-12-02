/**
 * A pose (.pose3.json): groups of parts of which one shows at a time, such
 * as arms down and arms raised, each part with linked parts that follow it.
 * The first part of each group shows at the start; a motion that raises
 * another part of the group past half opacity switches to it. The switch
 * fades over the file's FadeInTime (0.5 s when it gives none): the new part
 * comes in over the old, which stays whole until the new one is half in and
 * then goes as the new one comes, so the old never thins over an empty
 * place. A part linked from two parts takes the more opaque one.
 */

interface Group {
  parts: number[];
  /** Per part, the parts linked to it. */
  links: number[][];
  /** Per part, its opacity now. */
  shown: number[];
  /** The part the group fades to. */
  target: number;
}

/** The pose groups of one model, as part indices. */
export class PoseGroups {
  private groups: Group[];
  /** Seconds a switch takes. */
  readonly fade: number;

  /** `partIds` in the model's order; parts the model lacks and groups of one are dropped. */
  constructor(json: unknown, partIds: string[]) {
    const index = new Map(partIds.map((id, i) => [id, i]));
    const file = json as { FadeInTime?: number; Groups?: { Id: string; Link?: string[] }[][] } | null;
    const fade = file?.FadeInTime;
    this.fade = typeof fade === "number" && fade >= 0 ? fade : 0.5;
    this.groups = (file?.Groups ?? [])
      .map((g) => g.filter((p) => index.has(p.Id)))
      .filter((g) => g.length > 1)
      .map((g) => ({
        parts: g.map((p) => index.get(p.Id)!),
        // a link naming a part of the group itself is dropped: the group writes those
        links: g.map((p) => (p.Link ?? []).map((id) => index.get(id)).filter((i): i is number => i !== undefined && !g.some((q) => index.get(q.Id) === i))),
        shown: g.map((_, i) => (i === 0 ? 1 : 0)),
        target: 0,
      }));
  }

  get count(): number {
    return this.groups.length;
  }

  /** A motion set part k to opacity v; past half it becomes the one its group fades to. */
  raise(k: number, v: number): void {
    if (v <= 0.5) return;
    for (const g of this.groups) {
      const i = g.parts.indexOf(k);
      if (i >= 0) g.target = i;
    }
  }

  /**
   * Moves each group `dt` seconds along its fade and writes the opacities of
   * its parts and their links. Without `dt` a switch is whole at once.
   */
  apply(opacities: Float32Array, dt = Infinity): void {
    const step = this.fade > 0 ? (dt > 0 ? dt : 0) / this.fade : Infinity;
    const linked = new Map<number, number>();
    for (const g of this.groups) {
      const on = Math.min(1, g.shown[g.target]! + step);
      // the others stay whole until the new part is half in, then go as it comes
      const rest = on < 0.5 ? 1 : (1 - on) / 0.5;
      g.shown = g.shown.map((v, i) => (i === g.target ? on : Math.min(v, rest)));
      g.parts.forEach((k, i) => {
        opacities[k] = g.shown[i]!;
        for (const l of g.links[i]!) linked.set(l, Math.max(linked.get(l) ?? 0, g.shown[i]!));
      });
    }
    for (const [l, v] of linked) opacities[l] = v;
  }
}
