/**
 * A Live2D model on a canvas. This file wires the parts and fixes the order
 * of each frame: the parameters' defaults, then motions (crossfaded, their
 * part opacities and blink and lip factors blended by each motion's fade),
 * the pose, the expression, the blink, the breath, the look and the mouth,
 * then physics on what they made, then values held by hand, clamped to each
 * parameter's range. The parts live in their own files: params, player,
 * pose, idle, physics, view and render.
 */

import { coreVersion, loadCubismCore, Live2DError, openModel, type CoreOptions, type CubismCore } from "./core.js";
import { settingsGroup, type ModelSource } from "./files.js";
import { Blinker, breathAt, Gaze, seeded } from "./idle.js";
import { Params } from "./params.js";
import { Physics } from "./physics.js";
import { applyMotions, ExpressionPlayer, MotionPlayer } from "./player.js";
import { PoseGroups } from "./pose.js";
import { Renderer } from "./render.js";
import { View, type Live2DFrame } from "./view.js";

export type { Live2DFrame };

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
  /** Run the model's .physics3.json when it has one. Default true. */
  physics?: boolean;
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
  /** Physics chains running: 0 without a physics file or with physics off. */
  readonly physics: number;
  /** A parameter's value after the last frame, or NaN for an id the model lacks. */
  value(id: string): number;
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

/** How far the mouth parameter opens at a level of 1, so a shout does not clip the jaw (inferred). */
const MOUTH_GAIN = 0.8;

/** Opens a model source on a canvas and starts it. */
export async function createLive2D(canvas: HTMLCanvasElement, source: ModelSource, o: Live2DOptions = {}): Promise<Live2DModel> {
  const gl = canvas.getContext("webgl", { stencil: true, premultipliedAlpha: true, alpha: true, antialias: true });
  if (!gl) throw new Live2DError("this browser gives no webgl here. live2d models draw with webgl.");
  const core = o.core ?? (await loadCubismCore(o));
  const { model, release } = openModel(core, source.moc, source.name);
  const renderer = new Renderer(gl, core, model);
  try {
    await renderer.textures(source.textures);
  } catch (e) {
    renderer.dispose();
    release();
    throw e;
  }

  const rng = o.rng ?? seeded();
  const auto = o.autoplay !== false;
  const params = new Params(model.parameters);
  const parts = new Map(model.parts.ids.map((id, i) => [id, i]));
  const motions = new MotionPlayer(source.motions, rng, auto);
  const faces = new ExpressionPlayer(source.expressions);
  const pose = new PoseGroups(source.pose, model.parts.ids);
  const physics = o.physics !== false && source.physics ? new Physics(source.physics) : null;
  const ids = (group: string, fallback: string[]) => {
    const named = settingsGroup(source.settings, group).filter((id) => params.has(id));
    return named.length ? named : fallback.filter((id) => params.has(id));
  };
  const eyes = ids("EyeBlink", ["ParamEyeLOpen", "ParamEyeROpen"]);
  const lips = ids("LipSync", ["ParamMouthOpenY"]);
  const blink = new Blinker(rng);
  const gaze = new Gaze();
  const view = new View(canvas, gl, renderer, model, core, o.frame);
  let now = 0;
  let mouthOpen = 0;

  function step(dt: number) {
    now += dt;
    params.reset();
    const { eye: eyeFactor, lip: lipFactor } = applyMotions(motions.step(now), { params, opacities: model.parts.opacities, parts, pose });
    pose.apply(model.parts.opacities, dt);
    for (const { e, weight } of faces.step(now)) for (const p of e.params) params.blend(p.id, p, weight);
    if (auto) {
      const shut = 1 - blink.open(now);
      for (const id of eyes) params.scale(id, 1 - shut * eyeFactor);
      for (const [id, v] of breathAt(now)) params.add(id, v);
    }
    for (const [id, v] of gaze.step(dt)) params.add(id, v);
    for (const id of lips) params.add(id, mouthOpen * MOUTH_GAIN * lipFactor);
    physics?.update(dt, params);
    params.finish();
    model.update();
  }

  view.resize();
  step(0);
  view.draw();
  const loop = o.loop !== false && typeof requestAnimationFrame === "function" ? frameLoop((dt) => (step(dt), view.draw())) : null;

  return {
    name: source.name,
    coreVersion: coreVersion(core),
    expressions: faces.names,
    motions: motions.counts,
    parameters: params.ids,
    missing: [...source.missing],
    physics: physics?.count ?? 0,
    value: (id) => params.get(id),
    expression: (name) => faces.set(name, now),
    motion: (group, index) => motions.play(group, now, index),
    mouth(v) {
      mouthOpen = Math.min(1, Math.max(0, v));
    },
    look: (x, y) => gaze.to(x, y),
    set: (id, v) => params.hold(id, v),
    frame: (mode) => view.frame(mode),
    resize: () => view.resize(),
    update(dt) {
      step(dt);
      view.draw();
    },
    dispose() {
      loop?.stop();
      renderer.dispose();
      release();
    },
  };
}

/** Calls `tick` each animation frame with the seconds since the last, capped at 0.1 so a hidden tab does not jump. */
function frameLoop(tick: (dt: number) => void): { stop(): void } {
  let raf = 0;
  let last = 0;
  let gone = false;
  const run = (t: number) => {
    if (gone) return;
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 1 / 60;
    last = t;
    tick(dt);
    raf = requestAnimationFrame(run);
  };
  raf = requestAnimationFrame(run);
  return {
    stop() {
      gone = true;
      cancelAnimationFrame(raf);
    },
  };
}
