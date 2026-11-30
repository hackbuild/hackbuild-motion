/**
 * Physics (.physics3.json), written for this library from the file's own
 * fields: each setting is a chain of particles hung from a root. The inputs
 * (head and body parameters, each mapped from its own range into the
 * setting's normalization range, weighted, and flipped when Reflect is set)
 * move the root sideways and up and tilt the direction the chain falls.
 * The particles follow with Verlet steps at a fixed 60 Hz: Acceleration
 * scales the pull, Delay slows the step, Mobility keeps that share of the
 * velocity each step, and each particle stays Radius from the one before.
 * The outputs read a particle's angle against its parent (radians times
 * Scale; the first segment's parent is the rest direction in the head's
 * frame) or its offset from rest (units times Scale), and set their
 * parameter at Weight. The chain rests along the direction its vertices
 * are laid out in the file, so a still head gives outputs of 0. How close
 * this comes to Live2D's own runtime is unknown: no reference ran beside it.
 */

type Json = Record<string, unknown>;
const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);

/** What physics reads and writes on the model's parameters. */
export interface PhysicsParams {
  /** The parameter's range and default, or null for an id the model lacks. */
  range(id: string): { min: number; max: number; def: number } | null;
  get(id: string): number;
  /** Moves a value toward v by w, 0 to 1. */
  mix(id: string, v: number, w: number): void;
}

interface Input { id: string; weight: number; type: "X" | "Y" | "Angle"; reflect: boolean }
interface Output { id: string; vertex: number; scale: number; weight: number; type: "X" | "Y" | "Angle"; reflect: boolean }
interface Particle { x: number; y: number; px: number; py: number; restX: number; restY: number; radius: number; mobility: number; delay: number; acceleration: number }
interface Range { min: number; def: number; max: number }
interface Setting { inputs: Input[]; outputs: Output[]; particles: Particle[]; pos: Range; angle: Range; down: [number, number] }

/** Gravity in physics units per second squared: a chain of radius 8 swings about once a second (computed, 4 pi squared times 8). */
const GRAVITY = 316;
const STEP = 1 / 60;

/** Maps v from a parameter's range onto a target range, each side of the defaults on its own. */
export function normalizePhysicsInput(v: number, from: Range, to: Range): number {
  const n = v >= from.def ? (from.max > from.def ? (v - from.def) / (from.max - from.def) : 0) : from.def > from.min ? (v - from.def) / (from.def - from.min) : 0;
  const c = Math.max(-1, Math.min(1, n));
  return to.def + (c >= 0 ? c * (to.max - to.def) : c * (to.def - to.min));
}

const kind = (t: unknown): "X" | "Y" | "Angle" => (t === "Y" ? "Y" : t === "Angle" ? "Angle" : "X");
const range = (r: unknown, d: Range): Range => {
  const o = (r ?? {}) as Json;
  return { min: num(o.Minimum, d.min), def: num(o.Default, d.def), max: num(o.Maximum, d.max) };
};

/** A model's physics settings, stepped each frame after the motions, look and breath. */
export class Physics {
  private settings: Setting[];
  private acc = 0;

  constructor(json: unknown) {
    const j = (json ?? {}) as Json;
    this.settings = ((j.PhysicsSettings ?? []) as Json[]).map((s) => {
      const norm = (s.Normalization ?? {}) as Json;
      const verts = ((s.Vertices ?? []) as Json[]).map((v) => {
        const p = (v.Position ?? {}) as Json;
        const x = num(p.X), y = num(p.Y);
        return { x, y, px: x, py: y, restX: x, restY: y, radius: num(v.Radius), mobility: num(v.Mobility, 1), delay: num(v.Delay, 1), acceleration: num(v.Acceleration, 1) };
      });
      // the direction the chain falls at rest: from the root to its last vertex as laid out
      const last = verts[verts.length - 1];
      const len = last ? Math.hypot(last.restX - verts[0]!.restX, last.restY - verts[0]!.restY) : 0;
      const down: [number, number] = len > 1e-6 ? [(last!.restX - verts[0]!.restX) / len, (last!.restY - verts[0]!.restY) / len] : [0, 1];
      return {
        inputs: ((s.Input ?? []) as Json[]).map((i) => ({ id: String(((i.Source ?? {}) as Json).Id ?? ""), weight: num(i.Weight) / 100, type: kind(i.Type), reflect: i.Reflect === true })),
        outputs: ((s.Output ?? []) as Json[]).map((o) => ({ id: String(((o.Destination ?? {}) as Json).Id ?? ""), vertex: Math.max(1, Math.floor(num(o.VertexIndex, 1))), scale: num(o.Scale, 1), weight: num(o.Weight) / 100, type: kind(o.Type), reflect: o.Reflect === true })),
        particles: verts,
        pos: range(norm.Position, { min: -10, def: 0, max: 10 }),
        angle: range(norm.Angle, { min: -10, def: 0, max: 10 }),
        down,
      };
    }).filter((s) => s.particles.length > 1);
  }

  /** Settings that have a chain of two or more particles. */
  get count(): number {
    return this.settings.length;
  }

  /** Back to rest. */
  reset(): void {
    for (const s of this.settings) for (const p of s.particles) { p.x = p.px = p.restX; p.y = p.py = p.restY; }
  }

  /** Advances by dt seconds in fixed 60 Hz steps, then writes the outputs. */
  update(dt: number, params: PhysicsParams): void {
    this.acc = Math.min(this.acc + Math.max(0, dt), 0.25);
    const drive = this.settings.map((s) => this.inputsOf(s, params));
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.settings.forEach((s, k) => this.step(s, drive[k]!));
    }
    this.settings.forEach((s) => this.write(s, params));
  }

  private inputsOf(s: Setting, params: PhysicsParams) {
    let x = 0, y = 0, a = 0;
    for (const i of s.inputs) {
      const r = params.range(i.id);
      if (!r) continue;
      const from = { min: r.min, def: r.def, max: r.max };
      const v = params.get(i.id);
      const sign = i.reflect ? -1 : 1;
      if (i.type === "Angle") a += sign * i.weight * normalizePhysicsInput(v, from, s.angle);
      else if (i.type === "X") x += sign * i.weight * normalizePhysicsInput(v, from, s.pos);
      else y += sign * i.weight * normalizePhysicsInput(v, from, s.pos);
    }
    return { x, y, angle: (a * Math.PI) / 180 };
  }

  private step(s: Setting, d: { x: number; y: number; angle: number }) {
    const ps = s.particles;
    const root = ps[0]!;
    root.px = root.x; root.py = root.y;
    root.x = root.restX + d.x;
    root.y = root.restY + d.y;
    // the chain falls along its rest direction turned by the input angle
    const c = Math.cos(d.angle), sn = Math.sin(d.angle);
    const gx = s.down[0] * c - s.down[1] * sn, gy = s.down[0] * sn + s.down[1] * c;
    for (let i = 1; i < ps.length; i++) {
      const p = ps[i]!, prev = ps[i - 1]!;
      const h = STEP * p.delay;
      const vx = (p.x - p.px) * p.mobility, vy = (p.y - p.py) * p.mobility;
      p.px = p.x; p.py = p.y;
      let nx = p.x + vx + gx * GRAVITY * p.acceleration * h * h;
      let ny = p.y + vy + gy * GRAVITY * p.acceleration * h * h;
      const dx = nx - prev.x, dy = ny - prev.y, l = Math.hypot(dx, dy);
      if (l > 1e-9) { nx = prev.x + (dx / l) * p.radius; ny = prev.y + (dy / l) * p.radius; }
      p.x = nx; p.y = ny;
    }
  }

  private write(s: Setting, params: PhysicsParams) {
    const ps = s.particles;
    for (const o of s.outputs) {
      const r = params.range(o.id);
      const p = ps[Math.min(o.vertex, ps.length - 1)]!, prev = ps[Math.min(o.vertex, ps.length - 1) - 1]!;
      if (!r || !p || !prev) continue;
      let v: number;
      if (o.type === "Angle") {
        // the segment against its parent: the segment before it, or for the first one the rest direction in the head's frame,
        // so a tilted head (gravity turned by the input angle) leaves the hair hanging toward the floor
        const gp = ps[Math.min(o.vertex, ps.length - 1) - 2];
        const [bx, by] = gp ? [prev.x - gp.x, prev.y - gp.y] : s.down;
        const ax = p.x - prev.x, ay = p.y - prev.y;
        v = Math.atan2(bx * ay - by * ax, bx * ax + by * ay);
      } else v = o.type === "X" ? p.x - p.restX : p.y - p.restY;
      v *= o.scale * (o.reflect ? -1 : 1);
      params.mix(o.id, Math.max(r.min, Math.min(r.max, v)), Math.max(0, Math.min(1, o.weight)));
    }
  }
}
