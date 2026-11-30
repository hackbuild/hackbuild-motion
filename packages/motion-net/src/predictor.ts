/**
 * The page side of the network: starts the engine in a dedicated worker
 * built from a Blob URL, so it runs from file://, or in the page behind a
 * MessageChannel, where each message is a task of its own and the browser
 * can paint between two evaluations; then sends inputs and matches answers.
 */

import type { Weights } from "./weights.js";
import { type EngineIn, engineMain, type EngineMode, type EngineOut, type Port, type RawPrediction } from "./engine.js";

/** Options of `Predictor.create`: worker choice, wasm source and worker start timeout. */
export interface PredictorOptions {
  /** "auto" tries a worker and falls back to the page; true insists on a worker; false runs in the page. */
  worker?: boolean | "auto";
  /** The wasm: a URL or bytes. Defaults to the base64 copy shipped in the package. */
  wasm?: URL | string | ArrayBuffer | ArrayBufferView;
  /** How long a worker may take to report ready before the page fallback takes over, ms. */
  workerTimeoutMs?: number;
}

interface Waiter {
  resolve(p: RawPrediction): void;
  reject(e: Error): void;
}

interface Channel {
  post(msg: EngineIn, transfer: Transferable[]): void;
  close(): void;
}

/** Why a blob worker cannot be made here, or null when one can be tried. */
function workerBlocker(): string | null {
  if (typeof Worker !== "function") return "no worker support in this runtime";
  if (typeof Blob !== "function" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return "no blob urls in this runtime";
  return null;
}

async function wasmBytesFrom(src: PredictorOptions["wasm"]): Promise<ArrayBuffer> {
  if (src === undefined) {
    const v = (await import("./wasm/inline.js")).wasmBytes();
    return v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) as ArrayBuffer;
  }
  if (src instanceof ArrayBuffer) return src.slice(0);
  if (ArrayBuffer.isView(src)) return src.buffer.slice(src.byteOffset, src.byteOffset + src.byteLength) as ArrayBuffer;
  const res = await fetch(String(src));
  if (!res.ok) throw new Error(`motion-net: fetch ${String(src)} answered ${res.status}`);
  return res.arrayBuffer();
}

function setupMessage(w: Weights, wasm: ArrayBuffer): [EngineIn, Transferable[]] {
  const blob = w.bin.slice(0);
  const wasmCopy = wasm.slice(0);
  return [{ kind: "configure-network", wasm: wasmCopy, dims: { ...w.dims }, blob, tensors: w.tensors.map((t) => ({ ...t })) }, [wasmCopy, blob]];
}

/** Starts the engine in a blob worker. Resolves with the channel, or rejects with the reason it could not. */
function startWorker(setup: [EngineIn, Transferable[]], timeoutMs: number, onMessage: (m: EngineOut) => void, onCrash: (why: string) => void): Promise<Channel> {
  const blocked = workerBlocker();
  if (blocked) return Promise.reject(new Error(blocked));
  const text = `"use strict";\n(${engineMain.toString()})(self);\n`;
  const url = URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
  let worker: Worker;
  try {
    worker = new Worker(url);
  } catch (e) {
    URL.revokeObjectURL(url);
    return Promise.reject(new Error(`blob workers refused: ${(e as Error).message}`));
  }
  return new Promise<Channel>((resolve, reject) => {
    let settled = false;
    const channel: Channel = {
      post: (msg, transfer) => worker.postMessage(msg, transfer),
      close: () => worker.terminate(),
    };
    const give = (why: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      reject(new Error(why));
    };
    const timer = setTimeout(() => give(`the worker did not set up within ${timeoutMs} ms`), timeoutMs);
    worker.onmessage = (ev: MessageEvent<EngineOut>) => {
      const m = ev.data;
      if (!settled) {
        if (m.kind === "network-configured") {
          settled = true;
          clearTimeout(timer);
          URL.revokeObjectURL(url);
          resolve(channel);
        } else if (m.kind === "network-configure-failed") give(m.message);
        return;
      }
      onMessage(m);
    };
    worker.onerror = (ev: ErrorEvent) => {
      ev.preventDefault?.();
      const msg = ev.message || "the worker script failed to start";
      if (!settled) give(`the worker failed: ${msg}`);
      else onCrash(`motion-net: the network worker crashed: ${msg}`);
    };
    worker.onmessageerror = () => {
      if (settled) onCrash("motion-net: the network worker sent a message the page could not read");
    };
    worker.postMessage(setup[0], setup[1]);
  });
}

/** Starts the engine in this page behind a MessageChannel. */
function startPage(setup: [EngineIn, Transferable[]], onMessage: (m: EngineOut) => void): Promise<Channel> {
  const mc = new MessageChannel();
  const engineSide = mc.port1;
  const pageSide = mc.port2;
  engineMain(engineSide as unknown as Port);
  // in node a listening port holds the process open; the engine should not
  for (const p of [engineSide, pageSide]) (p as unknown as { unref?: () => void }).unref?.();
  const channel: Channel = {
    post: (msg, transfer) => pageSide.postMessage(msg, transfer),
    close: () => {
      pageSide.onmessage = null;
      engineSide.onmessage = null;
      pageSide.close();
      engineSide.close();
    },
  };
  return new Promise<Channel>((resolve, reject) => {
    let settled = false;
    pageSide.onmessage = (ev: MessageEvent<EngineOut>) => {
      const m = ev.data;
      if (!settled) {
        if (m.kind === "network-configured") {
          settled = true;
          resolve(channel);
        } else if (m.kind === "network-configure-failed") {
          settled = true;
          channel.close();
          reject(new Error(m.message));
        }
        return;
      }
      onMessage(m);
    };
    pageSide.postMessage(setup[0], setup[1]);
  });
}

/** Evaluates the network, in a worker or in the page. */
export class Predictor {
  private readonly waiting = new Map<number, Waiter>();
  private nextId = 1;
  private channel: Channel | null = null;
  private dead: string | null = null;
  /** Why the worker was not used, when it was not. */
  fallbackReason: string | null = null;
  /** Raw input length the network takes; set by `create`. */
  inputLength = 0;

  private constructor(readonly mode: EngineMode) {}

  /** Runs one evaluation on a raw input of 339 values. */
  predict(input: Float32Array): Promise<RawPrediction> {
    if (this.dead) return Promise.reject(new Error(this.dead));
    if (input.length !== this.inputLength) return Promise.reject(new Error(`motion-net: the input has ${input.length} values, the network takes ${this.inputLength} values`));
    const requestId = this.nextId++;
    // a copy goes to the engine, so the caller may refill its buffer at once
    const copy = input.slice();
    return new Promise<RawPrediction>((resolve, reject) => {
      this.waiting.set(requestId, { resolve, reject });
      try {
        this.channel!.post({ kind: "infer", requestId, input: copy }, [copy.buffer]);
      } catch (e) {
        this.fail(`motion-net: the engine could not take the request: ${(e as Error).message}`);
      }
    });
  }

  dispose(): void {
    if (this.dead) return;
    this.dead = "motion-net: the predictor was disposed. the run was dropped.";
    this.rejectAll(this.dead);
    this.shutdown();
  }

  /** @internal Rejects every pending run and every later one. */
  fail(message: string): void {
    if (this.dead) return;
    this.dead = message;
    console.warn(message);
    this.rejectAll(message);
    this.shutdown();
  }

  /** @internal */
  receive(m: EngineOut): void {
    if (this.dead) return;
    if (m.kind === "inference-done" || m.kind === "inference-failed") {
      const w = this.waiting.get(m.requestId);
      if (!w) return;
      this.waiting.delete(m.requestId);
      if (m.kind === "inference-done") w.resolve({ frames: m.frames, code: m.code, code0: m.code0, ms: m.inferenceMs });
      else w.reject(new Error(m.message));
    } else if (m.kind === "network-crashed") this.fail(m.message);
  }

  private rejectAll(message: string): void {
    const all = [...this.waiting.values()];
    this.waiting.clear();
    for (const w of all) w.reject(new Error(message));
  }

  private shutdown(): void {
    const c = this.channel;
    this.channel = null;
    if (!c) return;
    try {
      c.post({ kind: "teardown" }, []);
    } catch {
      // the engine is already gone
    }
    c.close();
  }

  static async create(weights: Weights, opts: PredictorOptions = {}): Promise<Predictor> {
    const want = opts.worker ?? "auto";
    const wasm = await wasmBytesFrom(opts.wasm);
    let reason: string | null = want === false ? null : "";
    if (want !== false) {
      const p = new Predictor("worker");
      try {
        p.channel = await startWorker(
          setupMessage(weights, wasm),
          opts.workerTimeoutMs ?? 15000,
          (m) => p.receive(m),
          (why) => p.fail(why),
        );
        p.inputLength = weights.dims.dIn;
        return p;
      } catch (e) {
        reason = (e as Error).message;
        if (want === true) throw new Error(`motion-net: no network worker. ${reason}.`);
      }
    }
    const p = new Predictor("page");
    p.fallbackReason = reason;
    p.channel = await startPage(setupMessage(weights, wasm), (m) => p.receive(m));
    p.inputLength = weights.dims.dIn;
    return p;
  }
}
