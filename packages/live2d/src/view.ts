/**
 * The model in its canvas: the drawing buffer matched to the canvas's size
 * on screen at up to twice the pixel ratio, the fit of the model (all of it,
 * or the top half for head and shoulders), and one cleared frame drawn by
 * the renderer.
 */

import type { CoreModel, CubismCore } from "./core.js";
import { fitMatrix, modelBounds, type Mat3, type Renderer } from "./render.js";

/** How much of the model the canvas shows: all of it, or the head and shoulders. */
export type Live2DFrame = "full" | "bust";

/** One model's canvas, fit and frame. */
export class View {
  private matrix: Mat3 | null = null;
  private box: ReturnType<typeof modelBounds> | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private gl: WebGLRenderingContext,
    private renderer: Renderer,
    private model: CoreModel,
    private core: CubismCore,
    private mode: Live2DFrame = "full",
  ) {}

  /** Matches the drawing buffer to the canvas's size on screen. */
  resize(): void {
    const c = this.canvas;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const w = Math.max(1, Math.round((c.clientWidth || c.width) * dpr));
    const h = Math.max(1, Math.round((c.clientHeight || c.height) * dpr));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    this.matrix = null;
  }

  frame(mode: Live2DFrame): void {
    this.mode = mode;
    this.matrix = null;
  }

  /** Clears and draws; the bounds are taken once, from the first updated frame. */
  draw(): void {
    const { gl, canvas } = this;
    this.box ??= modelBounds(this.model, this.core);
    if (!this.matrix) {
      const b = this.box;
      this.matrix = fitMatrix(this.mode === "bust" ? { ...b, minY: b.maxY - (b.maxY - b.minY) * 0.5 } : b, canvas.width, canvas.height);
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    this.renderer.draw(this.matrix);
    this.model.drawables.resetDynamicFlags();
  }
}
