/**
 * A pose (.pose3.json): groups of parts of which one shows at a time, such
 * as arms down and arms raised. The first part of each group shows at the
 * start; a motion that raises another part of the group past half opacity
 * switches to it. The switch is immediate; the format's fade time is not run.
 */

/** The pose groups of one model, as part indices. */
export class PoseGroups {
  private groups: number[][];
  private shown: number[];

  /** `partIds` in the model's order; parts the model lacks and groups of one are dropped. */
  constructor(json: unknown, partIds: string[]) {
    const index = new Map(partIds.map((id, i) => [id, i]));
    const raw = ((json as { Groups?: { Id: string }[][] } | null)?.Groups ?? []) as { Id: string }[][];
    this.groups = raw.map((g) => g.map((p) => index.get(p.Id)).filter((i): i is number => i !== undefined)).filter((g) => g.length > 1);
    this.shown = this.groups.map((g) => g[0]!);
  }

  get count(): number {
    return this.groups.length;
  }

  /** A motion set part k to opacity v; past half it becomes the one its group shows. */
  raise(k: number, v: number): void {
    if (v <= 0.5) return;
    this.groups.forEach((g, gi) => {
      if (g.includes(k)) this.shown[gi] = k;
    });
  }

  /** Writes each group's opacities: 1 for the part shown, 0 for the rest. */
  apply(opacities: Float32Array): void {
    this.groups.forEach((g, gi) => {
      for (const k of g) opacities[k] = k === this.shown[gi] ? 1 : 0;
    });
  }
}
