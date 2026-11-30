import { describe, expect, test } from "vitest";
import { Blinker, Live2DError, blendExpression, curveValue, ease, findModel, fitMatrix, joinPath, modelFromFiles, modelFromUrl, parseExpression, parseMotion, readZip, sampleMotion } from "@hackbuild/live2d";

/** A zip with stored (uncompressed) entries, built here so no fixture ships. */
function storedZip(files: Record<string, string>): ArrayBuffer {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = enc.encode(name), d = enc.encode(text);
    const l = new DataView(new ArrayBuffer(30));
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(8, 0, true);
    l.setUint32(18, d.length, true);
    l.setUint32(22, d.length, true);
    l.setUint16(26, n.length, true);
    const local = new Uint8Array([...new Uint8Array(l.buffer), ...n, ...d]);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(10, 0, true);
    c.setUint32(20, d.length, true);
    c.setUint32(24, d.length, true);
    c.setUint16(28, n.length, true);
    c.setUint32(42, offset, true);
    centrals.push(new Uint8Array([...new Uint8Array(c.buffer), ...n]));
    locals.push(local);
    offset += local.length;
  }
  const cd = centrals.reduce((a, b) => new Uint8Array([...a, ...b]), new Uint8Array());
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, centrals.length, true);
  e.setUint16(10, centrals.length, true);
  e.setUint32(12, cd.length, true);
  e.setUint32(16, offset, true);
  const all = [...locals, cd, new Uint8Array(e.buffer)].reduce((a, b) => new Uint8Array([...a, ...b]), new Uint8Array());
  return all.buffer as ArrayBuffer;
}

const MODEL3 = JSON.stringify({
  Version: 3,
  FileReferences: { Moc: "m.moc3", Textures: ["tex/t0.png"], Expressions: [{ Name: "smile", File: "exp/smile.exp3.json" }, { Name: "gone", File: "exp/gone.exp3.json" }], Motions: { Idle: [{ File: "mo/idle.motion3.json", FadeInTime: 0.5 }] } },
  Groups: [{ Target: "Parameter", Name: "EyeBlink", Ids: ["ParamEyeLOpen"] }],
});

describe("files", () => {
  test("paths join onto the settings file's folder", () => {
    expect(joinPath("model/haru.model3.json", "tex/t0.png")).toBe("model/tex/t0.png");
    expect(joinPath("a/b/c.model3.json", "../x.png")).toBe("a/x.png");
    expect(joinPath("c.model3.json", "./m.moc3")).toBe("m.moc3");
  });

  test("a stored zip opens, finds the settings in a folder, and lists what is missing", async () => {
    const zip = storedZip({
      "haru/m.model3.json": MODEL3,
      "haru/m.moc3": "MOC3",
      "haru/tex/t0.png": "png",
      "haru/exp/smile.exp3.json": JSON.stringify({ Parameters: [{ Id: "ParamMouthForm", Value: 1, Blend: "Add" }] }),
      "haru/mo/idle.motion3.json": JSON.stringify({ Meta: { Duration: 2, Loop: true }, Curves: [] }),
      "__MACOSX/haru/._m.moc3": "junk",
    });
    const files = await readZip(zip);
    expect([...files.keys()].sort()).toEqual(["haru/exp/smile.exp3.json", "haru/m.moc3", "haru/m.model3.json", "haru/mo/idle.motion3.json", "haru/tex/t0.png"]);
    expect(findModel(files)).toBe("haru/m.model3.json");
    const src = await modelFromFiles(files);
    expect(src.name).toBe("m");
    expect(new TextDecoder().decode(src.moc)).toBe("MOC3");
    expect(src.textures).toHaveLength(1);
    expect(src.expressions.map((e) => e.name)).toEqual(["smile"]);
    expect(src.missing).toEqual(["exp/gone.exp3.json"]);
    expect(src.motions[0]).toMatchObject({ group: "Idle", index: 0, fadeIn: 0.5 });
  });

  test("names a cubism 2 model, a lone moc3 and an empty drop", () => {
    const f = (names: string[]) => new Map(names.map((n) => [n, new Blob(["x"])]));
    expect(() => findModel(f(["a/model.json", "a/a.moc"]))).toThrow(/cubism 2/);
    expect(() => findModel(f(["a.moc3"]))).toThrow(/no \.model3\.json/);
    expect(() => findModel(f(["readme.txt"]))).toThrow(Live2DError);
  });

  test("a missing moc or texture is an error, not a blank model", async () => {
    const files = new Map([["m.model3.json", new Blob([MODEL3])], ["m.moc3", new Blob(["M"])]]);
    await expect(modelFromFiles(files)).rejects.toThrow(/texture tex\/t0\.png/);
  });
});

describe("motions and expressions", () => {
  // points (0, 0); linear to (1, 10); bezier to (2, 20); stepped to (3, 30); inverse stepped to (4, 40)
  const motion = parseMotion({
    Meta: { Duration: 4, Loop: false, FadeInTime: 0.5, FadeOutTime: 0.5, AreBeziersRestricted: true },
    Curves: [
      { Target: "Parameter", Id: "P", Segments: [0, 0, 0, 1, 10, 1, 1.33, 13.3, 1.66, 16.6, 2, 20, 2, 3, 30, 3, 4, 40] },
      { Target: "PartOpacity", Id: "PartArmA", Segments: [0, 1, 0, 4, 1] },
      { Target: "Model", Id: "EyeBlink", Segments: [0, 1, 0, 4, 0] },
    ],
  });

  test("each segment type evaluates as the format describes", () => {
    const c = motion.curves[0]!;
    expect(curveValue(c, -1)).toBe(0);
    expect(curveValue(c, 0.5)).toBeCloseTo(5);
    expect(curveValue(c, 1.5, true)).toBeCloseTo(15, 0);
    expect(curveValue(c, 2.5)).toBe(20); // stepped holds the start until the end
    expect(curveValue(c, 3)).toBe(30);
    expect(curveValue(c, 3.2)).toBe(40); // inverse stepped jumps to the end
    expect(curveValue(c, 9)).toBe(40);
  });

  test("a free bezier solves time on its control points", () => {
    const m = parseMotion({ Curves: [{ Id: "Q", Segments: [0, 0, 1, 0.9, 0, 1, 0, 1, 1] }] });
    // controls pull time late: at t 0.5 the curve is still near its start, below a straight line
    expect(curveValue(m.curves[0]!, 0.5)).toBeLessThan(0.5);
  });

  test("fades in and out on the half cosine, and targets split by kind", () => {
    expect(ease(0.5)).toBeCloseTo(0.5);
    const early = sampleMotion(motion, 0.25);
    expect(early.params.get("P")!.weight).toBeCloseTo(0.5);
    expect(sampleMotion(motion, 1).params.get("P")!.weight).toBe(1);
    expect(sampleMotion(motion, 3.75, 1, 3.5).params.get("P")!.weight).toBeCloseTo(0.5);
    expect(early.parts.get("PartArmA")).toBe(1);
    expect(early.groups.get("EyeBlink")).toBeCloseTo(0.94, 1);
  });

  test("a looping motion wraps", () => {
    const m = parseMotion({ Meta: { Duration: 2, Loop: true }, Curves: [{ Id: "L", Segments: [0, 0, 0, 2, 2] }] });
    expect(sampleMotion(m, 3).params.get("L")!.value).toBeCloseTo(1);
  });

  test("expressions add, multiply and overwrite with their weight", () => {
    const e = parseExpression({ FadeInTime: 0.2, Parameters: [{ Id: "A", Value: 1 }, { Id: "B", Value: 2, Blend: "Multiply" }, { Id: "C", Value: 5, Blend: "Overwrite" }] });
    expect(e.fadeIn).toBe(0.2);
    expect(blendExpression(0.5, e.params[0]!, 0.5)).toBeCloseTo(1);
    expect(blendExpression(3, e.params[1]!, 1)).toBeCloseTo(6);
    expect(blendExpression(1, e.params[2]!, 0.5)).toBeCloseTo(3);
  });

  test("the blink closes and opens within 0.3 s, then waits", () => {
    const b = new Blinker(() => 0, 0); // first blink at 2 s
    expect(b.open(1)).toBe(1);
    expect(b.open(2)).toBe(1);
    expect(b.open(2.05)).toBeCloseTo(0.5);
    expect(b.open(2.12)).toBe(0);
    expect(b.open(2.4)).toBe(1);
    expect(b.open(3)).toBe(1);
  });

  test("the fit keeps the aspect and the margin", () => {
    const m = fitMatrix({ minX: -1, minY: -2, maxX: 1, maxY: 2 }, 400, 400, 0);
    expect(m[4]).toBeCloseTo(0.5); // the 4 unit tall box fills the 2 clip units
    expect(m[0]).toBeCloseTo(0.5);
    const wide = fitMatrix({ minX: -1, minY: -2, maxX: 1, maxY: 2 }, 800, 400, 0);
    expect(wide[0]).toBeCloseTo(0.25);
  });
});

describe("urls", () => {
  test("a model by url fetches every file beside its settings, and a relative url resolves against the page", async () => {
    const seen: string[] = [];
    const body: Record<string, string> = {
      "https://x.test/m/m.model3.json": JSON.stringify({ FileReferences: { Moc: "m.moc3", Textures: ["t/0.png"] } }),
      "https://x.test/m/m.moc3": "MOC3",
      "https://x.test/m/t/0.png": "png",
    };
    const f = (async (u: string) => (seen.push(u), body[u] ? new Response(body[u]) : new Response("no", { status: 404 }))) as unknown as typeof fetch;
    const g = globalThis as { location?: { href: string } | undefined };
    const had = g.location;
    g.location = { href: "https://x.test/page/" };
    try {
      const src = await modelFromUrl("/m/m.model3.json", f);
      expect(src.name).toBe("m");
      expect(src.missing).toEqual([]);
      expect(seen.sort()).toEqual(Object.keys(body).sort());
    } finally {
      g.location = had;
    }
  });
});
