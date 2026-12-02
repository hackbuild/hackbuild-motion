import { describe, expect, test } from "vitest";
import { Live2DError, findModel, mocVersion, openModel, type CubismCore, joinPath, modelFromFiles, modelFromUrl, readZip, settingsGroup } from "@hackbuild/live2d";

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
    expect(settingsGroup(src.settings, "EyeBlink")).toEqual(["ParamEyeLOpen"]);
    expect(settingsGroup(src.settings, "LipSync")).toEqual([]);
  });

  test("a deflated entry unpacks through the browser's stream", async () => {
    const text = "deflated ".repeat(40);
    const packed = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
    const zip = new Uint8Array(storedZip({ "a.txt": "x".repeat(packed.length) }));
    const v = new DataView(zip.buffer);
    v.setUint16(8, 8, true); // the local header's method
    zip.set(packed, 30 + 5);
    const cd = v.getUint32(zip.length - 6, true);
    v.setUint16(cd + 10, 8, true); // the central directory's method
    const files = await readZip(zip.buffer);
    expect(await files.get("a.txt")!.text()).toBe(text);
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

describe("moc versions", () => {
  const moc = (v: number) => new Uint8Array([0x4d, 0x4f, 0x43, 0x33, v, 0, 0, 0]).buffer;
  const core = (latest: number) =>
    ({
      Version: { csmGetVersion: () => (5 << 24) | (1 << 16), csmGetLatestMocVersion: () => latest },
      Moc: { fromArrayBuffer: () => null, prototype: { hasMocConsistency: () => 0 } },
      Model: { fromMoc: () => null },
      Utils: {} as CubismCore["Utils"],
    }) as CubismCore;

  test("reads the format version from the header", () => {
    expect(mocVersion(moc(6))).toBe(6);
    expect(mocVersion(new TextEncoder().encode("not a moc").buffer)).toBeNull();
    expect(mocVersion(new ArrayBuffer(2))).toBeNull();
  });

  test("a model newer than the core is named by its cubism version, not called damaged", () => {
    expect(() => openModel(core(5), moc(6), "Ren")).toThrow("Ren.moc3 is a cubism 5.3 model. the cubism core 5.1.0 opens models up to cubism 5.2.");
    expect(() => openModel(core(3), moc(4), "Old")).toThrow("Old.moc3 is a cubism 4.2 model. the cubism core 5.1.0 opens models up to cubism 4.1.");
    // a core that cannot say its newest format goes straight to the consistency check
    const older = core(5);
    delete (older.Version as { csmGetLatestMocVersion?: unknown }).csmGetLatestMocVersion;
    expect(() => openModel(older, moc(6), "Ren")).toThrow(/could not check Ren.moc3/);
    // a format the core reads goes on to its consistency check
    expect(() => openModel(core(5), moc(5), "Mao")).toThrow(/could not check Mao.moc3: it is damaged/);
  });
});
