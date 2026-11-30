/**
 * @hackbuild/lipsync: a viseme driver. Timed speech events (words,
 * phonemes or visemes, as a TTS engine reports them) build a timeline that
 * is sampled with coarticulation: neighbouring visemes overlap through
 * raised cosine edges and share the mouth by dominance, so closures like
 * p, b, m still close the lips between two open vowels. Without timings,
 * the audio level drives the jaw through a fast attack, slow release
 * follower, and band energies pick a rough vowel shape. Output goes to the
 * 15 Oculus visemes, the five VRM vowels or ARKit blendshapes through the
 * one table in @hackbuild/rig. No three.js, no Web Audio dependency: the
 * caller passes levels or analyser bytes. Each stage has its own file.
 */

import { OCULUS_VISEMES, type OculusViseme, VRM_VOWELS, type VrmVowel } from "@hackbuild/rig/expressions";

export {
  /** The 15 Oculus visemes, silence first, from @hackbuild/rig. */
  OCULUS_VISEMES,
  /** The five VRM mouth vowel presets, from @hackbuild/rig. */
  VRM_VOWELS,
};
export type {
  /** One Oculus viseme. */
  OculusViseme,
  /** One VRM mouth vowel preset. */
  VrmVowel,
};

export { phonemeToViseme, wordToVisemes, syllables, estimateWords, type SpeechEvent } from "./events.js";
export { DOMINANCE, VisemeTimeline, type VisemeKey } from "./timeline.js";
export { rms, bandsFromSpectrum, vowelFromBands, follow, type Bands } from "./level.js";
export { visemesToVowels, LipSync, type LipSyncOptions, type LipSource, type LipFrame } from "./driver.js";
export { drive, type ExpressionSink, type MouthTarget } from "./output.js";
