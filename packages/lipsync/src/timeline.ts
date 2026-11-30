/**
 * A viseme timeline sampled with coarticulation: neighbouring visemes
 * overlap through raised cosine edges and share the mouth by dominance.
 */

import { OCULUS_VISEMES, type OculusViseme } from "@hackbuild/rig/expressions";
import { phonemeToViseme, type SpeechEvent, wordToVisemes } from "./events.js";

/** One viseme on the timeline, from `start` to `end` in seconds. */
export interface VisemeKey {
  viseme: OculusViseme;
  start: number;
  end: number;
}

/**
 * Dominance per viseme: how strongly a segment holds the mouth against its
 * neighbours (after the Cohen and Massaro coarticulation model, values
 * chosen for this library by eye, inferred). Lip closures and lip to teeth
 * contacts dominate; tongue consonants yield to the vowels around them.
 */
export const DOMINANCE: Record<OculusViseme, number> = {
  sil: 0.6, PP: 3, FF: 2.2, TH: 1, DD: 0.6, kk: 0.5, CH: 1.4, SS: 0.9, nn: 0.6, RR: 1, aa: 1, E: 1, I: 1, O: 1.3, U: 1.5,
};

const SECONDS_PER_WEIGHT = 0.065;

function raised(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return 0.5 - 0.5 * Math.cos(Math.PI * x);
}

/** Timed visemes built from speech events and sampled with coarticulation. */
export class VisemeTimeline {
  keys: VisemeKey[] = [];
  /** Keys of the last word that came without an end, open to rescaling. */
  private open: { start: number; keys: VisemeKey[] } | null = null;

  /**
   * Adds events. A word without `end` gets its length from its letters at
   * once, so the mouth moves in real time; when the next event comes before
   * that estimate runs out, the word's visemes are squeezed to end there.
   */
  push(events: SpeechEvent | readonly SpeechEvent[]): void {
    const list = Array.isArray(events) ? events : [events as SpeechEvent];
    for (const e of [...list].sort((a, b) => a.time - b.time)) {
      if (this.open) {
        const w = this.open;
        const end = w.keys[w.keys.length - 1]?.end ?? w.start;
        if (e.time < end && e.time > w.start) {
          const k = (e.time - w.start) / (end - w.start);
          for (const key of w.keys) {
            key.start = w.start + (key.start - w.start) * k;
            key.end = w.start + (key.end - w.start) * k;
          }
        }
        this.open = null;
      }
      if (e.type === "word") {
        if (e.end !== undefined) this.addWord(e.text, e.time, e.end);
        else {
          const guess = wordToVisemes(e.text).reduce((s, x) => s + x.weight, 0) * SECONDS_PER_WEIGHT;
          this.open = { start: e.time, keys: this.addWord(e.text, e.time, e.time + Math.max(0.08, guess)) };
        }
      } else if (e.type === "phoneme") {
        this.add(phonemeToViseme(e.phoneme), e.time, e.end ?? e.time + 0.08);
      } else if (e.type === "viseme") {
        this.add(e.viseme, e.time, e.end ?? e.time + 0.08);
      } else if (e.type === "end") {
        for (const k of this.keys) {
          if (k.start >= e.time) k.end = k.start;
          else if (k.end > e.time) k.end = e.time;
        }
        this.keys = this.keys.filter((k) => k.end > k.start);
      }
    }
    this.keys.sort((a, b) => a.start - b.start);
  }

  private add(viseme: OculusViseme, start: number, end: number): VisemeKey | null {
    if (!(end > start)) return null;
    const k = { viseme, start, end };
    this.keys.push(k);
    return k;
  }

  private addWord(text: string, start: number, end: number): VisemeKey[] {
    const vs = wordToVisemes(text);
    const total = vs.reduce((s, x) => s + x.weight, 0);
    const out: VisemeKey[] = [];
    if (!total) return out;
    let t = start;
    for (const v of vs) {
      const d = ((end - start) * v.weight) / total;
      const k = this.add(v.viseme, t, t + d);
      if (k) out.push(k);
      t += d;
    }
    return out;
  }

  /** Drops keys that ended before `t`. */
  prune(t: number, keep = 0.5): void {
    let k = 0;
    while (k < this.keys.length && this.keys[k]!.end < t - keep) k++;
    if (k) this.keys.splice(0, k);
  }

  clear(): void {
    this.keys = [];
    this.open = null;
  }

  /** Last end time, or -Infinity. */
  get until(): number {
    return this.keys.reduce((m, k) => Math.max(m, k.end), -Infinity);
  }

  /**
   * Viseme weights at `t` into `out` (indexed like OCULUS_VISEMES). Each
   * key rises and falls over `blend` seconds centred on its edges; weights
   * share by dominance and never sum past 1. Returns the coverage, the
   * largest envelope at `t` (0 between utterances).
   */
  sample(t: number, out: Float32Array, blend = 0.07): number {
    out.fill(0);
    const h = blend / 2;
    let dom = 0;
    let cover = 0;
    for (const k of this.keys) {
      if (k.start - h > t) break;
      if (k.end + h < t) continue;
      const len = k.end - k.start;
      const edge = Math.min(h, len / 2 + 1e-6);
      const env = Math.min(raised((t - (k.start - edge)) / (2 * edge)), raised((k.end + edge - t) / (2 * edge)));
      if (env <= 0) continue;
      const d = env * DOMINANCE[k.viseme];
      out[OCULUS_VISEMES.indexOf(k.viseme)]! += d;
      dom += d;
      cover = Math.max(cover, env);
    }
    if (dom > 0) for (let i = 0; i < out.length; i++) out[i] = (out[i]! / dom) * Math.min(1, cover);
    return cover;
  }
}
