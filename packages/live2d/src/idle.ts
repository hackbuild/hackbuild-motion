/**
 * What a model does with nothing asked of it: it blinks, breathes, and
 * turns smoothly toward where it is told to look. Each part returns offsets
 * by standard Cubism parameter ids; ids a model lacks are ignored where the
 * offsets are applied. Pure functions of time, so they test without the core.
 */

/** A small seeded generator, 0 to 1, for blink timing and idle picks when none is given. */
export function seeded(seed = 0x2f6b): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * An eye blink in the rhythm people blink: open, then about every 2 to 6 s a
 * close of 0.1 s, a hold of 0.05 s and an open of 0.15 s (inferred from
 * blink studies). Returns the eye openness, 1 open to 0 shut. `rng` is 0 to 1.
 */
export class Blinker {
  private next: number;
  private start = -1;
  constructor(private rng: () => number, now = 0) {
    this.next = now + 2 + rng() * 4;
  }
  open(now: number): number {
    if (this.start < 0 && now >= this.next) this.start = now;
    if (this.start < 0) return 1;
    const t = now - this.start;
    if (t < 0.1) return 1 - t / 0.1;
    if (t < 0.15) return 0;
    if (t < 0.3) return (t - 0.15) / 0.15;
    this.start = -1;
    this.next = now + 2 + this.rng() * 4;
    return 1;
  }
}

// the breath as sine sways: id, offset, peak, cycle in seconds (inferred from the cubism samples' idle sway)
const BREATH: [string, number, number, number][] = [
  ["ParamAngleX", 0, 15, 6.5345],
  ["ParamAngleY", 0, 8, 3.5345],
  ["ParamAngleZ", 0, 10, 5.5345],
  ["ParamBodyAngleX", 0, 4, 15.5345],
  ["ParamBreath", 0.5, 0.5, 3.2345],
];

/** The breath at time t (seconds): an offset to add for each id, at half the sway's peak. */
export function breathAt(t: number): [string, number][] {
  return BREATH.map(([id, off, peak, cycle]) => [id, (off + peak * Math.sin((2 * Math.PI * t) / cycle)) * 0.5]);
}

/** Where the model looks, eased toward the point it is told, as head, body and eye offsets. */
export class Gaze {
  private x = 0;
  private y = 0;
  private sx = 0;
  private sy = 0;

  /** x and y from -1 to 1, right and up positive; values outside are clamped. */
  to(x: number, y: number): void {
    this.x = Math.min(1, Math.max(-1, x));
    this.y = Math.min(1, Math.max(-1, y));
  }

  /** Eases toward the point over dt seconds and returns the offsets to add. */
  step(dt: number): [string, number][] {
    const k = 1 - Math.exp(-dt * 8);
    this.sx += (this.x - this.sx) * k;
    this.sy += (this.y - this.sy) * k;
    const { sx, sy } = this;
    return [
      ["ParamAngleX", sx * 30],
      ["ParamAngleY", sy * 30],
      ["ParamAngleZ", sx * sy * -30],
      ["ParamBodyAngleX", sx * 10],
      ["ParamEyeBallX", sx],
      ["ParamEyeBallY", sy],
    ];
  }
}
