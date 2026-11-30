// One package per framework (lot 0a, COM-220): an example of a framework binding installs that
// ONE package and imports everything from its root, so no file of it — source, manifest,
// README — names `@comvi/core`. Which examples are framework examples is read from their own
// manifests (a dependency on a binding), not from a list of directories: a new example is
// covered the day it is added. The vanilla example (core only) and Nuxt (not decided yet) are
// not binding examples.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BINDINGS = ["@comvi/react", "@comvi/vue", "@comvi/solid", "@comvi/svelte", "@comvi/next"];

const examples = fs
  .readdirSync(path.join(ROOT, "examples"), { withFileTypes: true })
  .filter(
    (e) => e.isDirectory() && fs.existsSync(path.join(ROOT, "examples", e.name, "package.json")),
  )
  .map((e) => e.name)
  .filter((name) => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(ROOT, "examples", name, "package.json"), "utf8"),
    );
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    return BINDINGS.some((b) => b in deps);
  });

test("finds the binding examples it checks", () => {
  assert.ok(examples.length >= 5, `binding examples: ${examples.join(", ")}`);
});

for (const name of examples) {
  test(`examples/${name} never names @comvi/core`, () => {
    const files = execFileSync("git", ["ls-files", "--", `examples/${name}`], {
      cwd: ROOT,
      encoding: "utf8",
    })
      .split("\n")
      .filter(Boolean);
    const hits = files.flatMap((file) =>
      fs
        .readFileSync(path.join(ROOT, file), "utf8")
        .split("\n")
        .flatMap((line, i) => (/@comvi\/core(?![\w-])/.test(line) ? [`${file}:${i + 1}`] : [])),
    );
    assert.deepEqual(hits, []);
  });
}
