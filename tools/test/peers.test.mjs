// A package's peers outside @hackbuild are ranges, never one exact version, so a page that installs
// a newer release of the peer beside the package does not meet a peer conflict (lipsync 0.1.6 pinned
// bellows-voice 0.8.0 and bellowsjs 0.5.0 exactly and refused bellowsjs 0.5.2). Exact pins between
// @hackbuild packages stay, by the family's rule.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import semver from "semver";

const root = join(import.meta.dirname, "..", "..", "packages");

test("peers outside the family are ranges, not exact versions", () => {
  const exact = [];
  for (const dir of readdirSync(root)) {
    const file = join(root, dir, "package.json");
    if (!existsSync(file)) continue;
    const pkg = JSON.parse(readFileSync(file, "utf8"));
    for (const [name, range] of Object.entries(pkg.peerDependencies ?? {})) {
      if (name.startsWith("@hackbuild/")) continue;
      // one comparator with no operator, as semver reads it ("0.8.0", "=0.8.0", "v0.8.0+b"), is one version
      const set = new semver.Range(range).set;
      if (set.length === 1 && set[0].length === 1 && (set[0][0].operator === "" || set[0][0].operator === "=")) exact.push(`${pkg.name}: ${name} ${range}`);
    }
  }
  assert.deepEqual(exact, []);
});
