/**
 * A WebGL renderer for a Cubism model's drawables, written for this library:
 * each drawable is a textured mesh drawn in the model's render order with
 * its opacity, its multiply and screen colours, and one of the three Cubism
 * blend modes (normal, additive, multiplicative) on premultiplied alpha. A
 * drawable with clipping masks is drawn through the stencil buffer: its mask
 * meshes write the stencil where their alpha passes half, and the drawable
 * draws where the stencil is set, or where it is not for an inverted mask.
 */

import type { CoreModel, CubismCore } from "./core.js";

const VS = `attribute vec2 a_pos;
attribute vec2 a_uv;
uniform mat3 u_m;
varying vec2 v_uv;
void main() {
  vec3 p = u_m * vec3(a_pos, 1.0);
  gl_Position = vec4(p.xy, 0.0, 1.0);
  v_uv = vec2(a_uv.x, 1.0 - a_uv.y);
}`;
const FS = `precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_opacity;
uniform vec4 u_mul;
uniform vec4 u_scr;
uniform float u_mask;
void main() {
  vec4 c = texture2D(u_tex, v_uv);
  if (u_mask > 0.5) { if (c.a < 0.5) discard; gl_FragColor = vec4(0.0); return; }
  vec3 rgb = c.a > 0.0 ? c.rgb / c.a : vec3(0.0);
  rgb *= u_mul.rgb;
  rgb = rgb + u_scr.rgb - rgb * u_scr.rgb;
  float a = c.a * u_opacity;
  gl_FragColor = vec4(rgb * a, a);
}`;

/** Where the model sits in the canvas: model units to clip space, as a 3 by 3 column major matrix. */
export type Mat3 = Float32Array;

/** Draws one Cubism model into a WebGL context that has a stencil buffer. */
export class Renderer {
  private prog: WebGLProgram;
  private pos: WebGLBuffer;
  private uv: WebGLBuffer;
  private idx: WebGLBuffer;
  private tex: WebGLTexture[] = [];
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private aPos: number;
  private aUv: number;
  private order: number[] = [];

  constructor(private gl: WebGLRenderingContext, private core: CubismCore, private model: CoreModel) {
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`live2d shader: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    this.prog = gl.createProgram()!;
    gl.attachShader(this.prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(this.prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(this.prog);
    if (!gl.getProgramParameter(this.prog, gl.LINK_STATUS)) throw new Error(`live2d program: ${gl.getProgramInfoLog(this.prog)}`);
    for (const n of ["u_m", "u_tex", "u_opacity", "u_mul", "u_scr", "u_mask"]) this.loc[n] = gl.getUniformLocation(this.prog, n);
    this.aPos = gl.getAttribLocation(this.prog, "a_pos");
    this.aUv = gl.getAttribLocation(this.prog, "a_uv");
    this.pos = gl.createBuffer()!;
    this.uv = gl.createBuffer()!;
    this.idx = gl.createBuffer()!;
  }

  /** Uploads the model's textures, premultiplied, with mipmaps. */
  async textures(images: Blob[]): Promise<void> {
    const gl = this.gl;
    for (const b of images) {
      // an ImageBitmap ignores the unpack flags: it is premultiplied as it is made
      const bmp = await createImageBitmap(b, { premultiplyAlpha: "premultiply", colorSpaceConversion: "none" });
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      bmp.close();
      this.tex.push(t);
    }
  }

  private mesh(i: number) {
    const gl = this.gl, d = this.model.drawables;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pos);
    gl.bufferData(gl.ARRAY_BUFFER, d.vertexPositions[i]!, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(this.aPos);
    gl.vertexAttribPointer(this.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uv);
    gl.bufferData(gl.ARRAY_BUFFER, d.vertexUvs[i]!, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(this.aUv);
    gl.vertexAttribPointer(this.aUv, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d.indices[i]!, gl.DYNAMIC_DRAW);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[d.textureIndices[i]!] ?? null);
    gl.drawElements(gl.TRIANGLES, d.indexCounts[i]!, gl.UNSIGNED_SHORT, 0);
  }

  /** Draws the model with the matrix; the caller has run `model.update()`. */
  draw(m: Mat3): void {
    const gl = this.gl, d = this.model.drawables, U = this.core.Utils;
    gl.useProgram(this.prog);
    gl.uniformMatrix3fv(this.loc.u_m!, false, m);
    gl.uniform1i(this.loc.u_tex!, 0);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    if (this.order.length !== d.count) this.order = Array.from({ length: d.count }, (_, i) => i);
    this.order.sort((a, b) => d.renderOrders[a]! - d.renderOrders[b]!);
    const visible = (i: number) => U.hasIsVisibleBit(d.dynamicFlags[i]!) && d.opacities[i]! > 0.001;
    for (const i of this.order) {
      if (!visible(i) || d.indexCounts[i] === 0) continue;
      const masks = d.maskCounts[i]! > 0 ? d.masks[i]! : null;
      if (masks) {
        gl.enable(gl.STENCIL_TEST);
        gl.clear(gl.STENCIL_BUFFER_BIT);
        gl.stencilFunc(gl.ALWAYS, 1, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
        gl.colorMask(false, false, false, false);
        gl.uniform1f(this.loc.u_mask!, 1);
        for (let k = 0; k < d.maskCounts[i]!; k++) {
          const mi = masks[k]!;
          if (mi >= 0 && d.indexCounts[mi]! > 0) this.mesh(mi);
        }
        gl.colorMask(true, true, true, true);
        gl.uniform1f(this.loc.u_mask!, 0);
        gl.stencilFunc(U.hasIsInvertedMaskBit(d.constantFlags[i]!) ? gl.NOTEQUAL : gl.EQUAL, 1, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      } else gl.disable(gl.STENCIL_TEST);
      const f = d.constantFlags[i]!;
      if (U.hasBlendAdditiveBit(f)) gl.blendFunc(gl.ONE, gl.ONE);
      else if (U.hasBlendMultiplicativeBit(f)) gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA);
      else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1f(this.loc.u_opacity!, d.opacities[i]!);
      const mc = d.multiplyColors, sc = d.screenColors;
      gl.uniform4f(this.loc.u_mul!, mc ? mc[i * 4]! : 1, mc ? mc[i * 4 + 1]! : 1, mc ? mc[i * 4 + 2]! : 1, 1);
      gl.uniform4f(this.loc.u_scr!, sc ? sc[i * 4]! : 0, sc ? sc[i * 4 + 1]! : 0, sc ? sc[i * 4 + 2]! : 0, 1);
      this.mesh(i);
    }
    gl.disable(gl.STENCIL_TEST);
  }

  dispose(): void {
    const gl = this.gl;
    for (const t of this.tex) gl.deleteTexture(t);
    gl.deleteBuffer(this.pos);
    gl.deleteBuffer(this.uv);
    gl.deleteBuffer(this.idx);
    gl.deleteProgram(this.prog);
  }
}

/** The bounds of the model's visible vertices, in model units. */
export function modelBounds(model: CoreModel, core: CubismCore): { minX: number; minY: number; maxX: number; maxY: number } {
  const d = model.drawables;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < d.count; i++) {
    if (!core.Utils.hasIsVisibleBit(d.dynamicFlags[i]!) || d.opacities[i]! <= 0.001) continue;
    const v = d.vertexPositions[i]!;
    for (let k = 0; k < v.length; k += 2) {
      const x = v[k]!, y = v[k + 1]!;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (!Number.isFinite(minX)) {
    const c = model.canvasinfo, w = c.CanvasWidth / c.PixelsPerUnit, h = c.CanvasHeight / c.PixelsPerUnit;
    return { minX: -w / 2, minY: -h / 2, maxX: w / 2, maxY: h / 2 };
  }
  return { minX, minY, maxX, maxY };
}

/** A matrix fitting a box of model units into a canvas of w by h pixels, keeping the aspect, with a margin. */
export function fitMatrix(box: { minX: number; minY: number; maxX: number; maxY: number }, w: number, h: number, margin = 0.04): Mat3 {
  const bw = box.maxX - box.minX, bh = box.maxY - box.minY;
  // one scale that fits the box both ways in clip units, then x corrected for the canvas aspect
  const sy = Math.min((2 * (1 - margin)) / bh, ((2 * (1 - margin)) / bw) * (w / h));
  const sx = sy * (h / w);
  const cx = (box.minX + box.maxX) / 2, cy = (box.minY + box.maxY) / 2;
  return new Float32Array([sx, 0, 0, 0, sy, 0, -cx * sx, -cy * sy, 1]);
}
