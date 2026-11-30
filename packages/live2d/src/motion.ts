/**
 * Live2D motions (.motion3.json) and expressions (.exp3.json), written from
 * the published file formats: a motion is curves of points joined by linear,
 * bezier, stepped or inverse stepped segments, aimed at a parameter, a part's
 * opacity or a model group (eye blink, lip sync), with fades in and out. An
 * expression adds, multiplies or overwrites parameters. Pure functions of
 * time, so they test without the Cubism Core.
 */

/** A curve's target kind. */
export type CurveTarget = "Parameter" | "PartOpacity" | "Model";

interface Seg {
  type: 0 | 1 | 2 | 3;
  /** Points: start, then the segment's own (controls for a bezier, then its end). */
  p: number[];
}

/** One curve: its target, id, optional own fades and its segments. */
export interface Curve {
  target: CurveTarget;
  id: string;
  fadeIn: number | null;
  fadeOut: number | null;
  t0: number;
  v0: number;
  segs: Seg[];
}

/** A parsed motion. */
export interface Motion {
  duration: number;
  loop: boolean;
  fadeIn: number;
  fadeOut: number;
  restricted: boolean;
  curves: Curve[];
}

type Json = Record<string, unknown>;

/** Parses a .motion3.json; fades default to the motion's own, then the model's entry, then 1 s and 1 s. */
export function parseMotion(json: unknown, o: { fadeIn?: number; fadeOut?: number } = {}): Motion {
  const j = (json ?? {}) as Json;
  const meta = (j.Meta ?? {}) as Json;
  const curves: Curve[] = [];
  for (const c of (j.Curves ?? []) as Json[]) {
    const s = (c.Segments ?? []) as number[];
    if (s.length < 2) continue;
    const segs: Seg[] = [];
    let i = 2;
    let lastT = s[0]!;
    let lastV = s[1]!;
    while (i < s.length) {
      const type = s[i] as Seg["type"];
      const n = type === 1 ? 6 : 2;
      const pts = s.slice(i + 1, i + 1 + n);
      if (pts.length < n) break;
      segs.push({ type, p: [lastT, lastV, ...pts] });
      lastT = pts[n - 2]!;
      lastV = pts[n - 1]!;
      i += 1 + n;
    }
    curves.push({
      target: (c.Target as CurveTarget) ?? "Parameter",
      id: String(c.Id ?? ""),
      fadeIn: typeof c.FadeInTime === "number" && c.FadeInTime >= 0 ? c.FadeInTime : null,
      fadeOut: typeof c.FadeOutTime === "number" && c.FadeOutTime >= 0 ? c.FadeOutTime : null,
      t0: s[0]!,
      v0: s[1]!,
      segs,
    });
  }
  const num = (v: unknown, d: number) => (typeof v === "number" && v >= 0 ? v : d);
  return {
    duration: num(meta.Duration, 0),
    loop: meta.Loop === true,
    fadeIn: num(meta.FadeInTime, o.fadeIn ?? 1),
    fadeOut: num(meta.FadeOutTime, o.fadeOut ?? 1),
    restricted: meta.AreBeziersRestricted === true,
    curves,
  };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function bez(a: number, b: number, c: number, d: number, s: number): number {
  const ab = lerp(a, b, s), bc = lerp(b, c, s), cd = lerp(c, d, s);
  return lerp(lerp(ab, bc, s), lerp(bc, cd, s), s);
}

/** A curve's value at time t (seconds); before its first point the first value, after its last the last. */
export function curveValue(c: Curve, t: number, restricted = false): number {
  if (!c.segs.length || t <= c.t0) return c.v0;
  for (const s of c.segs) {
    const p = s.p;
    const t0 = p[0]!, v0 = p[1]!;
    const t1 = p[p.length - 2]!, v1 = p[p.length - 1]!;
    if (t > t1) continue;
    const x = t1 > t0 ? (t - t0) / (t1 - t0) : 1;
    if (s.type === 0) return lerp(v0, v1, x);
    if (s.type === 2) return t < t1 ? v0 : v1;
    if (s.type === 3) return t > t0 ? v1 : v0;
    // bezier: restricted curves use x as the parameter; free ones solve x(s) = t by bisection
    const [, , c1t, c1v, c2t, c2v] = p as [number, number, number, number, number, number, number, number];
    if (restricted) return bez(v0, c1v, c2v, v1, x);
    let lo = 0, hi = 1, sp = x;
    for (let k = 0; k < 24; k++) {
      sp = (lo + hi) / 2;
      if (bez(t0, c1t, c2t, t1, sp) < t) lo = sp;
      else hi = sp;
    }
    return bez(v0, c1v, c2v, v1, sp);
  }
  const last = c.segs[c.segs.length - 1]!.p;
  return last[last.length - 1]!;
}

/** Cubism's fade curve: a half cosine from 0 to 1. */
export const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 0.5 - 0.5 * Math.cos(x * Math.PI));

/** What a motion asks for at one moment: parameter values, part opacities and group factors, each with its weight. */
export interface MotionFrame {
  params: Map<string, { value: number; weight: number }>;
  parts: Map<string, number>;
  /** Factors for model groups: EyeBlink, LipSync. */
  groups: Map<string, number>;
}

/**
 * Samples a motion `elapsed` seconds after it started, with an overall weight;
 * `outAt` is when its fade out began (seconds after start), or null.
 */
export function sampleMotion(m: Motion, elapsed: number, weight = 1, outAt: number | null = null): MotionFrame {
  const t = m.loop && m.duration > 0 ? elapsed % m.duration : Math.min(elapsed, m.duration || elapsed);
  const fadeIn = (f: number) => (f > 0 ? ease(elapsed / f) : 1);
  const fadeOut = (f: number) => (outAt === null ? 1 : f > 0 ? 1 - ease((elapsed - outAt) / f) : 0);
  const base = weight * fadeIn(m.fadeIn) * fadeOut(m.fadeOut);
  const out: MotionFrame = { params: new Map(), parts: new Map(), groups: new Map() };
  for (const c of m.curves) {
    const v = curveValue(c, t, m.restricted);
    if (c.target === "Parameter") {
      const w = c.fadeIn === null && c.fadeOut === null ? base : weight * fadeIn(c.fadeIn ?? m.fadeIn) * fadeOut(c.fadeOut ?? m.fadeOut);
      out.params.set(c.id, { value: v, weight: w });
    } else if (c.target === "PartOpacity") out.parts.set(c.id, v);
    else out.groups.set(c.id, v);
  }
  return out;
}

/** How an expression parameter blends. */
export type ExpressionBlend = "Add" | "Multiply" | "Overwrite";

/** A parsed expression. */
export interface Expression {
  fadeIn: number;
  fadeOut: number;
  params: { id: string; value: number; blend: ExpressionBlend }[];
}

/** Parses a .exp3.json; fades default to 1 s. */
export function parseExpression(json: unknown): Expression {
  const j = (json ?? {}) as Json;
  const num = (v: unknown, d: number) => (typeof v === "number" && v >= 0 ? v : d);
  return {
    fadeIn: num(j.FadeInTime, 1),
    fadeOut: num(j.FadeOutTime, 1),
    params: ((j.Parameters ?? []) as Json[]).map((p) => ({
      id: String(p.Id),
      value: Number(p.Value ?? 0),
      blend: (p.Blend === "Multiply" || p.Blend === "Overwrite" ? p.Blend : "Add") as ExpressionBlend,
    })),
  };
}

/** One parameter value with an expression applied at weight w. */
export function blendExpression(current: number, p: { value: number; blend: ExpressionBlend }, w: number): number {
  if (p.blend === "Add") return current + p.value * w;
  if (p.blend === "Multiply") return current * (1 + (p.value - 1) * w);
  return current * (1 - w) + p.value * w;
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
