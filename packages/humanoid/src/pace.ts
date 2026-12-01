/**
 * How much of the time a clocked loop was asked to run it ran. A loop that carries at most a cap of
 * time (the driver's 0.1 s) drops what is over the cap when its work outruns the frames, and then
 * runs slower than real time; `share` says by how much, over about the last `window` seconds asked.
 */
export class Pace {
  private asked = 0;
  private ran = 0;
  /** Seconds dropped in all, since the last reset. */
  lost = 0;

  /** `window`: the seconds asked over which `share` is weighed (default 2). */
  constructor(readonly window = 2) {
    if (!(window > 0)) throw new RangeError("pace: the window must be over 0 s.");
  }

  /** Counts `asked` seconds, of which `dropped` were not run (0 to `asked`). */
  add(asked: number, dropped: number): void {
    if (!(asked > 0)) return;
    const d = Math.min(asked, Math.max(0, dropped));
    const keep = Math.exp(-asked / this.window);
    this.asked = this.asked * keep + asked;
    this.ran = this.ran * keep + (asked - d);
    this.lost += d;
  }

  /** The share of asked time that ran, 0 to 1, weighed toward the last `window` seconds; 1 before any. */
  get share(): number {
    return this.asked > 0 ? this.ran / this.asked : 1;
  }

  reset(): void {
    this.asked = this.ran = this.lost = 0;
  }
}
