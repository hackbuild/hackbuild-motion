#!/usr/bin/env node
// CI job browser: every single file build (*.iife.js) in every packed
// tarball loads from a file:// page in headless Chrome with no network, sets
// its global, and throws nothing. A build that reads the THREE page global
// is loaded the way docs/concepts.md tells a page to: a module script
// imports the devDependency three.js over http with CORS (a local server
// standing in for the CDN, since Chrome refuses module scripts from file
// URLs) and sets globalThis.THREE, then the build loads with defer. Such a build is also opened with no THREE and must
// stop with its own message, not a ReferenceError. When three is not
// installed it is listed as not run, never as a pass. Run
// node tools/lint-packages.mjs first (it fills .pack/).
// Fails when no Chrome is found: this job exists to run in one.
// Usage: node tools/check-browser.mjs   (HB_CHROME overrides the browser)
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";
import puppeteer from "puppeteer-core";

const root = resolve(import.meta.dirname, "..");
const PACK = join(root, ".pack");
const CANDIDATES = [process.env.HB_CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
const chrome = CANDIDATES.find((p) => p && existsSync(p));
if (!chrome) {
  console.error("check-browser: no chrome found, set HB_CHROME");
  process.exit(1);
}
if (!existsSync(PACK)) {
  console.error("check-browser: no .pack/, run node tools/lint-packages.mjs first");
  process.exit(1);
}

function untar(gz) {
  const buf = gunzipSync(gz);
  const files = new Map();
  for (let o = 0; o + 512 <= buf.length; ) {
    const name = buf.toString("utf8", o, o + 100).replace(/\0.*$/s, "");
    if (!name) break;
    const prefix = buf.toString("utf8", o + 345, o + 500).replace(/\0.*$/s, "");
    const size = parseInt(buf.toString("utf8", o + 124, o + 136).replace(/\0.*$/s, "").trim() || "0", 8);
    if (buf[o + 156] === 0 || buf[o + 156] === 48) files.set((prefix ? `${prefix}/${name}` : name).replace(/^package\//, ""), buf.subarray(o + 512, o + 512 + size));
    o += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

const work = mkdtempSync(join(tmpdir(), "hb-browser-"));
// three.js as a page imports it: its build folder over http with CORS, as a CDN serves it
let threeModule = null;
let cdn = null;
const threeBuild = join(root, "node_modules", "three", "build");
if (existsSync(join(threeBuild, "three.module.js"))) {
  cdn = createServer((req, res) => {
    const file = join(threeBuild, new URL(req.url, "http://x").pathname.replace(/^\/+/, ""));
    let body;
    try {
      if (!file.startsWith(threeBuild)) throw new Error("outside");
      body = readFileSync(file);
    } catch {
      return void res.writeHead(404).end();
    }
    res.writeHead(200, { "content-type": "text/javascript", "access-control-allow-origin": "*" }).end(body);
  });
  await new Promise((r) => cdn.listen(0, "127.0.0.1", r));
  threeModule = `http://127.0.0.1:${cdn.address().port}/three.module.js`;
} else console.log("check-browser: three is not installed, builds that read THREE are not run");
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox"] });
const rows = [];
let failed = 0;
try {
  for (const tgz of readdirSync(PACK).filter((f) => f.endsWith(".tgz")).sort()) {
    const files = untar(readFileSync(join(PACK, tgz)));
    for (const [path, bytes] of files) {
      if (!path.endsWith(".iife.js")) continue;
      const src = bytes.toString("utf8");
      const global = /^(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=/m.exec(src)?.[1];
      const dir = join(work, tgz.replace(/\.tgz$/, ""), path.replace(/[^/]+$/, ""));
      mkdirSync(dir, { recursive: true });
      const file = path.split("/").pop();
      writeFileSync(join(dir, file), bytes);
      // a build that imports three takes it as the IIFE's last argument
      const wantsThree = /\(\{\}[^()]*\bTHREE\)\s*;?\s*$/.test(src);
      const pre = wantsThree && threeModule ? `<script type="module">import * as THREE from "${threeModule}"; globalThis.THREE = THREE;</script>` : "";
      const open = async (name, html) => {
        writeFileSync(join(dir, name), html);
        const page = await browser.newPage();
        const errors = [];
        page.on("pageerror", (e) => errors.push(String(e.message ?? e) + (process.env.HB_DEBUG ? ` at ${e.stack}` : "")));
        await page.setRequestInterception(true);
        const local = (u) => u.startsWith("file:") || u.startsWith("data:") || (threeModule && u.startsWith(new URL("./", threeModule).href));
        page.on("request", (r) => (local(r.url()) ? r.continue() : (errors.push(`network request ${r.url()}`), r.abort())));
        await page.goto(pathToFileURL(join(dir, name)).href, { waitUntil: "load" });
        const keys = global ? await page.evaluate((g) => (window[g] && typeof window[g] === "object" ? Object.keys(window[g]).length : -1), global) : -1;
        await page.close();
        return { errors, keys };
      };
      const { errors, keys } = await open(`${file}.html`, `<!doctype html><meta charset="utf-8">${pre}<script defer src="./${file}"></script>`);
      // with no THREE the build must stop with its own message naming the fix
      const bare = wantsThree ? await open(`${file}.bare.html`, `<!doctype html><meta charset="utf-8"><script src="./${file}"></script>`) : null;
      const guarded = !bare || bare.errors.some((e) => /no THREE on the page.*globalThis\.THREE/.test(e));
      let status;
      if (wantsThree && !threeModule) status = "not run: needs a THREE page global";
      else if (errors.length) {
        status = `fail: ${errors.join("; ")}`;
        failed++;
      } else if (keys <= 0) {
        status = `fail: global ${global ?? "(none found)"} not set`;
        failed++;
      } else if (!guarded) {
        status = `fail: with no THREE it threw ${bare.errors.join("; ") || "nothing"}, not its own message`;
        failed++;
      } else status = `pass: ${global} with ${keys} exports${wantsThree ? ", three.js from a module script first, its message with none" : ""}`;
      rows.push(`| \`${tgz}\` | \`${path}\` | ${status} |`);
      console.log(`check-browser: ${tgz} ${path} ${status}`);
    }
  }
} finally {
  await browser.close();
  cdn?.close();
  rmSync(work, { recursive: true, force: true });
}
const text = ["### single file builds from file://", "", `headless ${chrome}, no network (measured).`, "", "| tarball | file | result |", "|---|---|---|", ...rows, ""].join("\n");
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + "\n");
console.log(`check-browser: ${rows.length} builds, ${failed} failures`);
process.exitCode = failed || !rows.length ? 1 : 0;
