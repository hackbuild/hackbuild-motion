/**
 * Speech events as a TTS engine reports them (words, phonemes, visemes) and
 * the tables that turn phonemes and spelled words into Oculus visemes.
 */

import { OCULUS_VISEMES, type OculusViseme } from "@hackbuild/rig/expressions";

/**
 * Speech events on the caller's clock in seconds (an AudioContext time,
 * or seconds since the utterance started). `end` is optional; a word
 * without one lasts until the next word or an estimate from its letters.
 */
export type SpeechEvent =
  | { type: "word"; time: number; end?: number; text: string }
  | { type: "phoneme"; time: number; end?: number; phoneme: string }
  | { type: "viseme"; time: number; end?: number; viseme: OculusViseme }
  | { type: "end"; time: number };

const ARPABET: Record<string, OculusViseme> = {
  AA: "aa", AE: "aa", AH: "aa", AO: "O", AW: "aa", AY: "aa", EH: "E", ER: "RR", EY: "E", IH: "I", IY: "I", OW: "O", OY: "O", UH: "U", UW: "U",
  B: "PP", P: "PP", M: "PP", F: "FF", V: "FF", TH: "TH", DH: "TH", T: "DD", D: "DD", K: "kk", G: "kk", NG: "kk", HH: "kk",
  CH: "CH", JH: "CH", SH: "CH", ZH: "CH", S: "SS", Z: "SS", N: "nn", L: "nn", R: "RR", W: "U", Y: "I",
};

/**
 * IPA symbols to visemes. Covers every sound bellows-voice emits (its
 * VOCAL_PHONEMES list and aliases, including the dark coda l, the flap and
 * the glottal stop) and the common IPA consonant and vowel charts, so no
 * sound inside a word falls through to sil. Choices by place of
 * articulation and lip shape (inferred): rounded vowels to O or U by
 * height, spread and central vowels to I, E or aa, laryngeal sounds to the
 * neutral kk that yields to the vowels around it.
 */
const IPA: Record<string, OculusViseme> = {
  // vowels
  "ɑ": "aa", a: "aa", "æ": "aa", "ʌ": "aa", "ə": "aa", "ɐ": "aa", "ɶ": "aa", "ä": "aa",
  "ɛ": "E", e: "E", "ɜ": "E", "ɘ": "E", "ɤ": "E", "ɞ": "O",
  "ɝ": "RR", "ɚ": "RR",
  i: "I", "ɪ": "I", "ɨ": "I", "ɯ": "I",
  o: "O", "ɔ": "O", "ɒ": "O", "ɵ": "O", "ø": "O", "œ": "O",
  u: "U", "ʊ": "U", y: "U", "ʏ": "U", "ʉ": "U",
  // lips
  p: "PP", b: "PP", m: "PP", "ɸ": "PP", "β": "PP", "ʙ": "PP",
  f: "FF", v: "FF", "ʋ": "FF", "ɱ": "FF",
  // teeth and ridge
  "θ": "TH", "ð": "TH",
  t: "DD", d: "DD", "ɾ": "DD", "ʈ": "DD", "ɖ": "DD", "ɽ": "DD", "ɗ": "DD",
  n: "nn", l: "nn", "ɫ": "nn", "ɬ": "nn", "ɮ": "nn", "ɭ": "nn", "ɳ": "nn", "ɲ": "nn", "ʎ": "nn", "ɺ": "nn",
  s: "SS", z: "SS", ts: "SS", dz: "SS", "ʦ": "SS", "ʣ": "SS",
  "ʃ": "CH", "ʒ": "CH", "tʃ": "CH", "dʒ": "CH", "ʧ": "CH", "ʤ": "CH", "ʂ": "CH", "ʐ": "CH", "ɕ": "CH", "ʑ": "CH", "tɕ": "CH", "dʑ": "CH",
  "ɹ": "RR", r: "RR", "ɻ": "RR", "ʀ": "RR",
  // back of the mouth and throat
  k: "kk", g: "kk", "ɡ": "kk", "ŋ": "kk", c: "kk", "ɟ": "kk", q: "kk", "ɢ": "kk", "ɴ": "kk", x: "kk", "ɣ": "kk", "χ": "kk", "ʁ": "kk", "ç": "kk", "ʝ": "kk", "ɰ": "kk",
  h: "kk", "ɦ": "kk", "ʔ": "kk", "ħ": "kk", "ʕ": "kk", "ʜ": "kk", "ʢ": "kk", "ʡ": "kk",
  // glides
  w: "U", "ʍ": "U", "ɥ": "U", j: "I",
};

/** Marks that change nothing visible: stress, length, nasal, syllabic, aspiration, release and tie bars. */
const IPA_MARKS = /[ˈˌːˑ\u0303\u0329\u032F\u0325\u032C\u032A\u031A\u0361\u035Cʰʷʲˠˤʼˀ.\u0334]/gu;

/**
 * ARPAbet (stress digits allowed), IPA, or an Oculus viseme name, to a
 * viseme. Upper case ARPAbet wins, then an exact IPA symbol (so IPA y is
 * the rounded vowel), then lower case ARPAbet, then the first IPA letter.
 * Unknown gives sil.
 */
export function phonemeToViseme(p: string): OculusViseme {
  const s = p.trim();
  if ((OCULUS_VISEMES as readonly string[]).includes(s)) return s as OculusViseme;
  const bare = s.replace(/\d$/, "");
  if (bare === bare.toUpperCase() && ARPABET[bare]) return ARPABET[bare];
  const ipa = s.normalize("NFD").replace(IPA_MARKS, "").normalize("NFC");
  return IPA[ipa] ?? ARPABET[bare.toUpperCase()] ?? IPA[[...ipa][0] ?? ""] ?? "sil";
}

const VOWEL_V = new Set<OculusViseme>(["aa", "E", "I", "O", "U"]);

/**
 * Letters to visemes with relative lengths, for engines that give word
 * timings only. English spelling rules, rough on purpose: digraphs first,
 * a silent final e dropped, doubled letters merged. Vowels weigh 2,
 * consonants 1.
 */
export function wordToVisemes(word: string): { viseme: OculusViseme; weight: number }[] {
  let w = word.toLowerCase().replace(/[^a-z']/g, "").replace(/'/g, "");
  if (w.length > 2 && w.endsWith("e") && !/[aeiouy]e$/.test(w) && /[aeiouy]/.test(w.slice(0, -1))) w = w.slice(0, -1);
  const out: { viseme: OculusViseme; weight: number }[] = [];
  const push = (v: OculusViseme) => {
    const last = out[out.length - 1];
    if (last && last.viseme === v) return;
    out.push({ viseme: v, weight: VOWEL_V.has(v) ? 2 : 1 });
  };
  const DI: Record<string, OculusViseme> = { th: "TH", ch: "CH", sh: "CH", ph: "FF", ng: "kk", ck: "kk", qu: "kk", oo: "U", ee: "I", ea: "I", ou: "U", ow: "O", oa: "O", ai: "E", ay: "E", wh: "U" };
  const ONE: Record<string, OculusViseme> = {
    a: "aa", e: "E", i: "I", o: "O", u: "U", y: "I", w: "U",
    p: "PP", b: "PP", m: "PP", f: "FF", v: "FF", t: "DD", d: "DD", k: "kk", g: "kk", c: "kk", q: "kk", x: "kk", h: "kk",
    j: "CH", s: "SS", z: "SS", n: "nn", l: "nn", r: "RR",
  };
  for (let i = 0; i < w.length; ) {
    const two = DI[w.slice(i, i + 2)];
    if (two) {
      push(two);
      i += 2;
      continue;
    }
    const one = ONE[w[i]!];
    if (one) push(one);
    i++;
  }
  return out;
}

/** Vowel groups in a word, at least 1; used to estimate durations. */
export const syllables = (word: string): number => Math.max(1, (word.toLowerCase().replace(/e$/, "").match(/[aeiouy]+/g) ?? []).length);

/**
 * Word events spread over an utterance from `start` to `end` by syllable
 * count, for engines that report only the utterance bounds.
 */
export function estimateWords(text: string, start: number, end: number): SpeechEvent[] {
  const words = text.split(/\s+/).filter((x) => /[a-z]/i.test(x));
  const total = words.reduce((s, x) => s + syllables(x) + 0.5, 0);
  let t = start;
  return words.map((text) => {
    const d = ((syllables(text) + 0.5) / total) * (end - start);
    const e: SpeechEvent = { type: "word", time: t, end: t + d * 0.9, text };
    t += d;
    return e;
  });
}
