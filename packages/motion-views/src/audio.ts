/**
 * Speech audio through an analyser: an AudioBuffer or a media element is
 * routed to the speakers through one AnalyserNode, so the mouth can follow
 * the level and bands of what is heard. A media element gets one source
 * node for its life, as Web Audio allows, kept in the `sources` map.
 */

import { bandsFromSpectrum, rms, type Bands } from "@hackbuild/lipsync";

/** Audio routed and ready to start. */
export interface Heard {
  analyser: AnalyserNode;
  /** Seconds, when the audio knows its length. */
  duration: number | null;
  /** Settles when the audio ends on its own. */
  ended: Promise<void>;
  start(): void;
  /** Stops and disconnects; safe before start and twice. */
  stop(): void;
}

/** Routes speech audio through a new analyser to the speakers. */
export async function routeAudio(ctx: AudioContext, a: AudioBuffer | HTMLMediaElement, sources: WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>): Promise<Heard> {
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.connect(ctx.destination);
  if (a instanceof AudioBuffer) {
    const node = ctx.createBufferSource();
    node.buffer = a;
    node.connect(analyser);
    return {
      analyser,
      duration: a.duration,
      ended: new Promise((ok) => (node.onended = () => ok())),
      start: () => node.start(),
      stop() {
        node.onended = null;
        try {
          node.stop();
        } catch {
          // never started
        }
        node.disconnect();
      },
    };
  }
  let node = sources.get(a);
  if (!node) sources.set(a, (node = ctx.createMediaElementSource(a)));
  node.disconnect();
  node.connect(analyser);
  if (!(a.duration > 0)) await new Promise((ok) => a.addEventListener("loadedmetadata", ok, { once: true }));
  const src = node;
  return {
    analyser,
    duration: Number.isFinite(a.duration) ? a.duration : null,
    ended: new Promise((ok) => a.addEventListener("ended", () => ok(), { once: true })),
    start() {
      a.currentTime = 0;
      void a.play();
    },
    stop() {
      a.pause();
      src.disconnect();
    },
  };
}

/** Calls `level` each animation frame with the loudness and bands of what the analyser hears, while `alive()` holds. */
export function followLevel(an: AnalyserNode, sampleRate: number, alive: () => boolean, level: (rms: number, bands: Bands) => void): void {
  const wave = new Float32Array(an.fftSize);
  const spectrum = new Uint8Array(an.frequencyBinCount);
  const tick = () => {
    if (!alive()) return;
    an.getFloatTimeDomainData(wave);
    an.getByteFrequencyData(spectrum);
    level(rms(wave), bandsFromSpectrum(spectrum, sampleRate, an.fftSize));
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
