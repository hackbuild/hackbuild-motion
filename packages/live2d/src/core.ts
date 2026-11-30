/**
 * The Live2D Cubism Core: Live2D's own runtime for .moc3 models, under the
 * Live2D Proprietary Software License. This library never bundles or copies
 * it; {@link loadCubismCore} adds Live2D's script from cubism.live2d.com to
 * the page when a model is opened, and says whose licence applies. The types
 * here cover the part of its JavaScript surface the renderer reads.
 */

/** Where Live2D serves the Cubism Core for the web. */
export const CUBISM_CORE_URL = "https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js";

/** The line a page shows the first time the core loads. */
export const CUBISM_CORE_LICENCE =
  "live2d cubism core, under the live2d proprietary software license agreement (https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html). it loads from cubism.live2d.com and is not part of this library.";

/** A model's parameters: ids and live values, with their ranges and defaults. */
export interface CoreParameters {
  count: number;
  ids: string[];
  values: Float32Array;
  minimumValues: Float32Array;
  maximumValues: Float32Array;
  defaultValues: Float32Array;
}

/** A model's parts: ids and live opacities. */
export interface CoreParts {
  count: number;
  ids: string[];
  opacities: Float32Array;
}

/** A model's drawables, the meshes the renderer draws, refreshed by `update()`. */
export interface CoreDrawables {
  count: number;
  ids: string[];
  constantFlags: Uint8Array;
  dynamicFlags: Uint8Array;
  textureIndices: Int32Array;
  renderOrders: Int32Array;
  opacities: Float32Array;
  maskCounts: Int32Array;
  masks: Int32Array[];
  vertexCounts: Int32Array;
  vertexPositions: Float32Array[];
  vertexUvs: Float32Array[];
  indexCounts: Int32Array;
  indices: Uint16Array[];
  /** Cubism 4.2 and later: four floats per drawable. */
  multiplyColors?: Float32Array;
  screenColors?: Float32Array;
  resetDynamicFlags(): void;
}

/** One model instance from a moc. */
export interface CoreModel {
  parameters: CoreParameters;
  parts: CoreParts;
  drawables: CoreDrawables;
  canvasinfo: { CanvasWidth: number; CanvasHeight: number; CanvasOriginX: number; CanvasOriginY: number; PixelsPerUnit: number };
  update(): void;
  release(): void;
}

/** A loaded .moc3. */
export interface CoreMoc {
  _release?(): void;
}

/** The `Live2DCubismCore` global the core script defines. */
export interface CubismCore {
  Version: { csmGetVersion(): number };
  /** `hasMocConsistency` is on the prototype in cores from 4.2 on, and answers 1 for a sound moc. */
  Moc: { fromArrayBuffer(buffer: ArrayBuffer): CoreMoc | null; prototype: { hasMocConsistency?(buffer: ArrayBuffer): number | boolean } };
  Model: { fromMoc(moc: CoreMoc): CoreModel | null };
  Utils: {
    hasBlendAdditiveBit(flags: number): boolean;
    hasBlendMultiplicativeBit(flags: number): boolean;
    hasIsInvertedMaskBit(flags: number): boolean;
    hasIsVisibleBit(flags: number): boolean;
  };
}

/** Options for {@link loadCubismCore}. */
export interface CoreOptions {
  /** Where to load the core from. Default {@link CUBISM_CORE_URL}. */
  url?: string;
  /** Called once with {@link CUBISM_CORE_LICENCE} when the core is added to the page. */
  onLicence?: (text: string) => void;
}

/** A Live2D model the library cannot open, with the reason in words a page can show. */
export class Live2DError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "Live2DError";
  }
}

let loading: Promise<CubismCore> | null = null;
const coreOf = () => (globalThis as { Live2DCubismCore?: CubismCore }).Live2DCubismCore;

/** Adds Live2D's Cubism Core to the page once and resolves to it; a core already on the page is used as is. */
export function loadCubismCore(o: CoreOptions = {}): Promise<CubismCore> {
  const have = coreOf();
  if (have) return Promise.resolve(have);
  if (loading) return loading;
  if (typeof document === "undefined") return Promise.reject(new Live2DError("the cubism core loads into a page; there is no document here."));
  loading = new Promise<CubismCore>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = o.url ?? CUBISM_CORE_URL;
    s.async = true;
    s.onload = () => {
      const core = coreOf();
      if (core) {
        o.onLicence?.(CUBISM_CORE_LICENCE);
        resolve(core);
      } else reject(new Live2DError("the cubism core script loaded but defined nothing."));
    };
    s.onerror = () => {
      loading = null;
      s.remove();
      reject(new Live2DError("the cubism core did not load from cubism.live2d.com. check the connection; live2d models need it."));
    };
    document.head.append(s);
  });
  return loading;
}

/** The core's version as major.minor.patch, from its packed number. */
export function coreVersion(core: CubismCore): string {
  const v = core.Version.csmGetVersion();
  return `${(v >>> 24) & 0xff}.${(v >>> 16) & 0xff}.${v & 0xffff}`;
}

/** Reads a .moc3 with the core and makes one model from it; `release` frees both. */
export function openModel(core: CubismCore, moc: ArrayBuffer, name: string): { model: CoreModel; release(): void } {
  const v = coreVersion(core);
  const check = core.Moc.prototype.hasMocConsistency;
  if (check && !check.call(core.Moc.prototype, moc)) throw new Live2DError(`the cubism core ${v} could not check ${name}.moc3: it is damaged or newer than the core.`);
  const m = core.Moc.fromArrayBuffer(moc);
  if (!m) throw new Live2DError(`the cubism core ${v} could not read ${name}.moc3: it may be newer than the core.`);
  const model = core.Model.fromMoc(m);
  if (!model) {
    m._release?.();
    throw new Live2DError(`the cubism core could not make a model from ${name}.moc3.`);
  }
  return {
    model,
    release() {
      model.release();
      m._release?.();
    },
  };
}
