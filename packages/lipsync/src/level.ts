/**
 * The audio level path for speech without timings: loudness, band energies
 * from an analyser spectrum, a rough vowel from the bands, and a follower
 * with a fast attack and a slow release.
 */

import type { VrmVowel } from "@hackbuild/rig/expressions";

/** RMS of time domain samples, as floats in -1 to 1 or analyser bytes centred on 128. */
export function rms(samples: Float32Array | Uint8Array): number {
  if (!samples.length) return 0;
  let s = 0;
  if (samples instanceof Uint8Array) for (const v of samples) s += ((v - 128) / 128) ** 2;
  else for (const v of samples) s += v * v;
  return Math.sqrt(s / samples.length);
}

/** Energy in three formant bands of an audio spectrum. */
export interface Bands {
  /** Energy near the first formant of open vowels, 250 to 900 Hz. */
  low: number;
  /** Second formant region, 900 to 2200 Hz. */
  mid: number;
  /** Front vowel and fricative region, 2200 to 4500 Hz. */
  high: number;
}

/**
 * Band energies from an analyser spectrum: `getFloatFrequencyData` in dB
 * or `getByteFrequencyData` bytes, with the context sample rate and the
 * FFT size.
 */
export function bandsFromSpectrum(spectrum: Float32Array | Uint8Array, sampleRate: number, fftSize: number): Bands {
  const hz = sampleRate / fftSize;
  const lin = (i: number) => (spectrum instanceof Uint8Array ? spectrum[i]! / 255 : 10 ** (spectrum[i]! / 20));
  const band = (a: number, b: number) => {
    let s = 0;
    const i0 = Math.max(0, Math.floor(a / hz));
    const i1 = Math.min(spectrum.length - 1, Math.ceil(b / hz));
    for (let i = i0; i <= i1; i++) s += lin(i) ** 2;
    return s / Math.max(1, i1 - i0 + 1);
  };
  return { low: band(250, 900), mid: band(900, 2200), high: band(2200, 4500) };
}

/**
 * A rough vowel shape from band energies (inferred from formant ranges):
 * strong high band means a front vowel (ee, ih), a low band with little
 * mid means a rounded vowel (oh, ou), otherwise an open aa.
 */
export function vowelFromBands(b: Bands): Record<VrmVowel, number> {
  const total = b.low + b.mid + b.high + 1e-12;
  const lo = b.low / total;
  const mi = b.mid / total;
  const hi = b.high / total;
  const out: Record<VrmVowel, number> = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
  const front = Math.max(0, hi - 0.2) / 0.8;
  const round = Math.max(0, lo - 0.55) / 0.45 * Math.max(0, 1 - mi * 2);
  out.ee = front * 0.7;
  out.ih = front * 0.3;
  out.oh = round * 0.6;
  out.ou = round * 0.4;
  out.aa = Math.max(0, 1 - front - round);
  return out;
}

/** Exponential smoothing toward a goal with separate rise and fall half-lives. */
export function follow(cur: number, goal: number, dt: number, rise: number, fall: number): number {
  const hl = goal > cur ? rise : fall;
  return goal + (cur - goal) * 2 ** (-dt / Math.max(1e-6, hl));
}
