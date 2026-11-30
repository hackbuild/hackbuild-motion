/**
 * A Live2D model on a canvas: the Cubism Core reads the .moc3, and this
 * library plays its motions and expressions, blinks, breathes, turns toward
 * a point, moves the mouth from a level, and draws it. Each frame starts
 * from the parameters' defaults, then motions (crossfaded), the expression,
 * the blink, breath, look and mouth, then any value set by hand, clamped to
 * each parameter's range. Physics (.physics3.json) is not run.
 */

import { coreVersion, loadCubismCore, Live2DError, type CoreModel, type CoreOptions, type CubismCore } from "./core.js";
import type { ModelSource } from "./files.js";
import { Blinker, blendExpression, ease, parseExpression, parseMotion, sampleMotion, type Expression, type Motion } from "./motion.js";
import { fitMatrix, modelBounds, Renderer, type Mat3 } from "./render.js";

/** How much of the model the canvas shows: all of it, or the head and shoulders. */
export type Live2DFrame = "full" | "bust";

/** Options for {@link createLive2D}. */
export interface Live2DOptions extends CoreOptions {
  /** A core already loaded; default {@link loadCubismCore}. */
  core?: CubismCore;
  /** Default "full". */
  frame?: Live2DFrame;
  /** Idle motions, blink and breath on their own. Default true. */
  autoplay?: boolean;
  /** Run its own animation frame loop. Default true; false means you call `update(dt)`. */
  loop?: boolean;
  /** 0 to 1, for blink timing and idle picks. Default a seeded generator. */
  rng?: () => number;
}

/** A model on a canvas, with its controls. */
export interface Live2DModel {
  readonly name: string;
  readonly coreVersion: string;
  /** Expression names from the settings. */
  readonly expressions: string[];
  /** Motion groups and how many motions each holds that loaded. */
  readonly motions: Record<string, number>;
  /** Parameter ids. */
  readonly parameters: string[];
  /** Files the settings name that the source did not hold. */
  readonly missing: string[];
  /** Fades to an expression by name, or back to none. */
  expression(name: string | null): boolean;
  /** Plays a motion of a group, by index or at random; returns false when the group has none. */
  motion(group: string, index?: number): boolean;
  /** The mouth, 0 shut to 1 open, as from a lip sync level. */
  mouth(open: number): void;
  /** Where to look, x and y from -1 to 1 (right and up are positive). */
  look(x: number, y: number): void;
  /** Holds a parameter at a value until set to null. */
  set(id: string, value: number | null): void;
  frame(mode: Live2DFrame): void;
  /** Matches the drawing buffer to the canvas's size on screen. */
  resize(): void;
  /** Advances by dt seconds and draws; the own loop calls it. */
  update(dt: number): void;
  dispose(): void;
}

function seeded(seed = 0x2f6b) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// the breath, as sine sways on the standard parameter ids: offset, peak, cycle in seconds
const BREATH: [string, number, number, number][] = [
  ["ParamAngleX", 0, 15, 6.5345],
  ["ParamAngleY", 0, 8, 3.5345],
  ["ParamAngleZ", 0, 10, 5.5345],
  ["ParamBodyAngleX", 0, 4, 15.5345],
  ["ParamBreath", 0.5, 0.5, 3.2345],
];

/** Opens a model source on a canvas and starts it. */
export async function createLive2D(canvas: HTMLCanvasElement, source: ModelSource, o: Live2DOptions = {}): Promise<Live2DModel> {
  const gl = canvas.getContext("webgl", { stencil: true, premultipliedAlpha: true, alpha: true, antialias: true });
  if (!gl) throw new Live2DError("this browser gives no webgl here. live2d models draw with webgl.");
  const core = o.core ?? (await loadCubismCore(o));
  const consistent = (core.Moc as { hasMocConsistency?: (b: ArrayBuffer) => boolean }).hasMocConsistency;
  if (consistent && !consistent(source.moc)) throw new Live2DError(`the cubism core ${coreVersion(core)} could not check ${source.name}.moc3: it is damaged or newer than the core.`);
  const moc = core.Moc.fromArrayBuffer(source.moc);
  if (!moc) throw new Live2DError(`the cubism core ${coreVersion(core)} could not read ${source.name}.moc3: it may be newer than the core.`);
  const made: CoreModel | null = core.Model.fromMoc(moc);
  if (!made) throw new Live2DError(`the cubism core could not make a model from ${source.name}.moc3.`);
  const model: CoreModel = made;
  const renderer = new Renderer(gl, core, model);
  await renderer.textures(source.textures);

  const P = model.parameters;
  const index = new Map(P.ids.map((id, i) => [id, i]));
  const defaults = Float32Array.from(P.defaultValues);
  const has = (id: string) => index.has(id);
  const group = (name: string) => source.settings.Groups?.find((g) => g.Name === name)?.Ids.filter(has) ?? [];
  const eyes = group("EyeBlink").length ? group("EyeBlink") : ["ParamEyeLOpen", "ParamEyeROpen"].filter(has);
  const lips = group("LipSync").length ? group("LipSync") : ["ParamMouthOpenY"].filter(has);

  const motions = new Map<string, Motion[]>();
  for (const m of source.motions) {
    if (!m.json) continue;
    const list = motions.get(m.group) ?? [];
    list.push(parseMotion(m.json, { ...(m.fadeIn !== undefined ? { fadeIn: m.fadeIn } : {}), ...(m.fadeOut !== undefined ? { fadeOut: m.fadeOut } : {}) }));
    motions.set(m.group, list);
  }
  const expressions = new Map<string, Expression>(source.expressions.map((e) => [e.name, parseExpression(e.json)]));
  const idleGroup = [...motions.keys()].find((g) => /idle/i.test(g)) ?? null;

  // pose: in each group one part shows; the first at the start, then whichever a motion raises
  const partIndex = new Map(model.parts.ids.map((id, i) => [id, i]));
  const poseGroups = (((source.pose as { Groups?: { Id: string }[][] } | null)?.Groups ?? []) as { Id: string }[][])
    .map((g) => g.map((p) => partIndex.get(p.Id)).filter((i): i is number => i !== undefined))
    .filter((g) => g.length > 1);
  const shown = poseGroups.map((g) => g[0]!);

  const rng = o.rng ?? seeded();
  const auto = o.autoplay !== false;
  const blink = new Blinker(rng);
  const holds = new Map<number, number>();
  let now = 0;
  type Playing = { m: Motion; start: number; outAt: number | null };
  let cur: Playing | null = null;
  let prev: Playing | null = null;
  let exp: { e: Expression; start: number } | null = null;
  let expOut: { e: Expression; start: number } | null = null;
  let mouthOpen = 0;
  const lookAt = { x: 0, y: 0, sx: 0, sy: 0 };
  let frameMode: Live2DFrame = o.frame ?? "full";
  let matrix: Mat3 | null = null;
  let box: ReturnType<typeof modelBounds> | null = null;

  const add = (id: string, v: number) => {
    const i = index.get(id);
    if (i !== undefined) P.values[i]! += v;
  };

  function play(group: string, i?: number): boolean {
    const list = motions.get(group);
    if (!list?.length) return false;
    const m = list[i ?? Math.floor(rng() * list.length)] ?? list[0]!;
    if (cur) prev = { ...cur, outAt: cur.outAt ?? now - cur.start };
    cur = { m, start: now, outAt: null };
    return true;
  }

  function step(dt: number) {
    now += dt;
    P.values.set(defaults);
    if (auto && !cur && idleGroup) play(idleGroup);
    if (cur && !cur.m.loop && cur.outAt === null && now - cur.start >= Math.max(cur.m.duration - cur.m.fadeOut, 0)) cur.outAt = now - cur.start;
    if (cur && cur.outAt !== null && now - cur.start - cur.outAt >= cur.m.fadeOut) {
      prev = null;
      cur = null;
      if (auto && idleGroup) play(idleGroup);
    }
    if (prev && prev.outAt !== null && now - prev.start - prev.outAt >= prev.m.fadeOut) prev = null;
    let eyeFactor = 1;
    let lipFactor = 1;
    for (const p of [prev, cur]) {
      if (!p) continue;
      const f = sampleMotion(p.m, now - p.start, 1, p.outAt);
      for (const [id, { value, weight }] of f.params) {
        const k = index.get(id);
        if (k !== undefined) P.values[k] = P.values[k]! * (1 - weight) + value * weight;
      }
      for (const [id, v] of f.parts) {
        const k = partIndex.get(id);
        if (k === undefined) continue;
        model.parts.opacities[k] = v;
        poseGroups.forEach((g, gi) => { if (g.includes(k) && v > 0.5) shown[gi] = k; });
      }
      if (f.groups.has("EyeBlink")) eyeFactor = f.groups.get("EyeBlink")!;
      if (f.groups.has("LipSync")) lipFactor = f.groups.get("LipSync")!;
    }
    poseGroups.forEach((g, gi) => { for (const k of g) model.parts.opacities[k] = k === shown[gi] ? 1 : 0; });
    for (const [x, w] of [[expOut, -1], [exp, 1]] as const) {
      if (!x) continue;
      const t = now - x.start;
      const weight = w > 0 ? ease(x.e.fadeIn > 0 ? t / x.e.fadeIn : 1) : 1 - ease(x.e.fadeOut > 0 ? t / x.e.fadeOut : 1);
      if (w < 0 && weight <= 0) { expOut = null; continue; }
      for (const p of x.e.params) {
        const k = index.get(p.id);
        if (k !== undefined) P.values[k] = blendExpression(P.values[k]!, p, weight);
      }
    }
    if (auto) {
      const open = blink.open(now);
      for (const id of eyes) {
        const k = index.get(id)!;
        P.values[k] = P.values[k]! * (1 - (1 - open) * eyeFactor);
      }
      for (const [id, off, peak, cycle] of BREATH) add(id, (off + peak * Math.sin((2 * Math.PI * now) / cycle)) * 0.5);
    }
    const k = 1 - Math.exp(-dt * 8);
    lookAt.sx += (lookAt.x - lookAt.sx) * k;
    lookAt.sy += (lookAt.y - lookAt.sy) * k;
    add("ParamAngleX", lookAt.sx * 30);
    add("ParamAngleY", lookAt.sy * 30);
    add("ParamAngleZ", lookAt.sx * lookAt.sy * -30);
    add("ParamBodyAngleX", lookAt.sx * 10);
    add("ParamEyeBallX", lookAt.sx);
    add("ParamEyeBallY", lookAt.sy);
    for (const id of lips) add(id, mouthOpen * 0.8 * lipFactor);
    for (const [i, v] of holds) P.values[i] = v;
    for (let i = 0; i < P.count; i++) P.values[i] = Math.min(P.maximumValues[i]!, Math.max(P.minimumValues[i]!, P.values[i]!));
    model.update();
  }

  function sizeCanvas() {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const w = Math.max(1, Math.round((canvas.clientWidth || canvas.width) * dpr));
    const h = Math.max(1, Math.round((canvas.clientHeight || canvas.height) * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    matrix = null;
  }

  function draw() {
    if (!box) box = modelBounds(model, core);
    if (!matrix) {
      const b = frameMode === "bust" ? { ...box, minY: box.maxY - (box.maxY - box.minY) * 0.5 } : box;
      matrix = fitMatrix(b, canvas.width, canvas.height);
    }
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.STENCIL_BUFFER_BIT);
    renderer.draw(matrix);
    model.drawables.resetDynamicFlags();
  }

  sizeCanvas();
  step(0);
  draw();
  let raf = 0;
  let last = 0;
  let gone = false;
  const tick = (t: number) => {
    if (gone) return;
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 1 / 60;
    last = t;
    step(dt);
    draw();
    raf = requestAnimationFrame(tick);
  };
  if (o.loop !== false && typeof requestAnimationFrame === "function") raf = requestAnimationFrame(tick);

  const groups: Record<string, number> = {};
  for (const [g, l] of motions) groups[g] = l.length;
  return {
    name: source.name,
    coreVersion: coreVersion(core),
    expressions: [...expressions.keys()],
    motions: groups,
    parameters: [...P.ids],
    missing: [...source.missing],
    expression(name) {
      if (name === null) {
        if (exp) expOut = { e: exp.e, start: now };
        exp = null;
        return true;
      }
      const e = expressions.get(name);
      if (!e) return false;
      if (exp) expOut = { e: exp.e, start: now };
      exp = { e, start: now };
      return true;
    },
    motion: play,
    mouth(v) { mouthOpen = Math.min(1, Math.max(0, v)); },
    look(x, y) { lookAt.x = Math.min(1, Math.max(-1, x)); lookAt.y = Math.min(1, Math.max(-1, y)); },
    set(id, v) {
      const i = index.get(id);
      if (i === undefined) return;
      if (v === null) holds.delete(i);
      else holds.set(i, v);
    },
    frame(mode) { frameMode = mode; matrix = null; },
    resize: sizeCanvas,
    update(dt) { step(dt); draw(); },
    dispose() {
      gone = true;
      cancelAnimationFrame(raf);
      renderer.dispose();
      model.release();
    },
  };
}
