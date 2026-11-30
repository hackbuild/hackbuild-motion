/**
 * The lip sync driver: a timeline when timings exist, the audio level when
 * they do not, silence otherwise, as one frame of visemes and vowels.
 */

import { OCULUS_VISEMES, VISEME_TO_VOWELS, VOWEL_TO_VISEME, VRM_VOWELS, type VrmVowel } from "@hackbuild/rig/expressions";
import type { SpeechEvent } from "./events.js";
import { VisemeTimeline } from "./timeline.js";
import { type Bands, follow, vowelFromBands } from "./level.js";

/** Timing, smoothing and gain options of `LipSync`. */
export interface LipSyncOptions {
  /** Seconds the mouth leads the sound. Default 0.04 (inferred; visible speech leads audio). */
  lead?: number;
  /** Coarticulation overlap in seconds. Default 0.07. */
  blend?: number;
  /** Rise half-life of the output, seconds. Default 0.02. */
  rise?: number;
  /** Fall half-life of the output, seconds. Default 0.06. */
  fall?: number;
  /** Audio level below this is silence. Default 0.015. */
  gate?: number;
  /** Level to openness gain. Default 6. */
  gain?: number;
  /** Output scale, 0 to 1. Default 1. */
  strength?: number;
}

/** What moved the mouth this frame: timed events, the audio level, or nothing. */
export type LipSource = "timeline" | "energy" | "silent";

/** The mouth for one frame: viseme weights, VRM vowels, jaw openness and its source. */
export interface LipFrame {
  /** Indexed like OCULUS_VISEMES. */
  visemes: Float32Array;
  vowels: Record<VrmVowel, number>;
  /** Jaw openness, 0 to 1. */
  open: number;
  source: LipSource;
}

/** Oculus viseme weights to the five VRM vowels through the rig table. */
export function visemesToVowels(v: Float32Array): Record<VrmVowel, number> {
  const out: Record<VrmVowel, number> = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
  OCULUS_VISEMES.forEach((name, i) => {
    const w = v[i]!;
    if (!w) return;
    for (const [vowel, k] of Object.entries(VISEME_TO_VOWELS[name]) as [VrmVowel, number][]) out[vowel] += w * k;
  });
  for (const k of VRM_VOWELS) out[k] = Math.min(1, out[k]);
  return out;
}

const JAW: Record<VrmVowel, number> = { aa: 1, oh: 0.7, ee: 0.35, ih: 0.3, ou: 0.25 };

/** The viseme driver: timed events first, the audio level when no timings cover the moment. */
export class LipSync {
  readonly timeline = new VisemeTimeline();
  readonly opts: Required<LipSyncOptions>;
  private level = 0;
  private bands: Bands | null = null;
  private env = 0;
  private readonly raw = new Float32Array(OCULUS_VISEMES.length);
  private readonly frame: LipFrame = { visemes: new Float32Array(OCULUS_VISEMES.length), vowels: { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 }, open: 0, source: "silent" };

  constructor(opts: LipSyncOptions = {}) {
    this.opts = { lead: 0.04, blend: 0.07, rise: 0.02, fall: 0.06, gate: 0.015, gain: 6, strength: 1, ...opts };
  }

  /** Adds speech events to the timeline. */
  push(events: SpeechEvent | readonly SpeechEvent[]): void {
    this.timeline.push(events);
  }

  /** Audio level (RMS 0 to 1) and optional band energies for this frame. */
  setLevel(level: number, bands?: Bands): void {
    this.level = Math.max(0, level);
    this.bands = bands ?? null;
  }

  /** Stops speech now: clears the timeline and the level. */
  stop(): void {
    this.timeline.clear();
    this.level = 0;
    this.bands = null;
  }

  /**
   * The mouth at time `t` on the event clock, smoothed over `dt`. Timed
   * events win while they cover `t`; the audio level fills gaps and runs
   * alone when no timings arrive.
   */
  update(t: number, dt: number): LipFrame {
    const o = this.opts;
    const cover = this.timeline.sample(t + o.lead, this.raw, o.blend);
    const f = this.frame;
    let goalV: Record<VrmVowel, number>;
    if (cover > 0.01) {
      f.source = "timeline";
      goalV = visemesToVowels(this.raw);
    } else if (this.level > o.gate) {
      f.source = "energy";
      this.raw.fill(0);
      const shape = this.bands ? vowelFromBands(this.bands) : { aa: 0.8, ih: 0, ou: 0, ee: 0, oh: 0.2 };
      const open = Math.min(1, (this.level - o.gate) * o.gain);
      goalV = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
      for (const k of VRM_VOWELS) goalV[k] = shape[k] * open;
      // the matching visemes, so Oculus targets move with the audio too
      for (const k of VRM_VOWELS) this.raw[OCULUS_VISEMES.indexOf(VOWEL_TO_VISEME[k])] = goalV[k];
    } else {
      f.source = "silent";
      this.raw.fill(0);
      goalV = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
    }
    const s = o.strength;
    for (let i = 0; i < this.raw.length; i++) f.visemes[i] = follow(f.visemes[i]!, this.raw[i]! * s, dt, o.rise, o.fall);
    let jaw = 0;
    for (const k of VRM_VOWELS) {
      f.vowels[k] = follow(f.vowels[k], goalV[k] * s, dt, o.rise, o.fall);
      jaw = Math.max(jaw, f.vowels[k] * JAW[k]);
    }
    this.env = follow(this.env, jaw, dt, o.rise, o.fall);
    f.open = Math.min(1, this.env);
    this.timeline.prune(t);
    return f;
  }
}
