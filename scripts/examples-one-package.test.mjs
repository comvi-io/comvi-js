// One package per framework (lot 0a, COM-220): an example of a framework binding installs that
// ONE package and imports everything from its root, so no file of it — source, manifest,
// README — names `@comvi/core`. Which examples are framework examples is read from their own
// manifests, by the FRAMEWORK they depend on, not by a binding (an example that swapped its
// binding for `@comvi/core` must fail here, not drop out) and not from a list of directories:
// a new example is covered the day it is added. The vanilla example (no framework) and Nuxt
// (its own module, not decided yet) are not binding examples. Each example has ONE primary
// framework (a meta-framework over the library it builds on: Next over React), installs exactly
// that framework's binding among the SDK's packages, and imports only that binding's public
// entry points (tooling such as `@comvi/cli` is not an SDK package).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/**
 * Each framework package and its ONE SDK binding, the meta-framework first: an example's
 * PRIMARY framework is the first of these it depends on (a Next example depends on `react` too).
 */
const FRAMEWORKS = [
  ["nuxt", "@comvi/nuxt"],
  ["next", "@comvi/next"],
  ["react", "@comvi/react"],
  ["vue", "@comvi/vue"],
  ["solid-js", "@comvi/solid"],
  ["svelte", "@comvi/svelte"],
];
/** The SDK's runtime packages (an app installs one); other `@comvi/*` packages are tooling. */
const SDK = new Set(
  ["core", "react", "next", "vue", "solid", "svelte", "nuxt"].map((d) => `@comvi/${d}`),
);

const deps = (name) => {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(ROOT, "examples", name, "package.json"), "utf8"),
  );
  return { ...pkg.dependencies, ...pkg.devDependencies };
};

/** The public entry points of a binding: its `exports` keys but `./internal`, as specifiers. */
const entries = (binding) => {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(ROOT, "packages", binding.split("/")[1], "package.json"), "utf8"),
  );
  return Object.keys(pkg.exports)
    .filter((k) => k !== "./internal" && k !== "./package.json")
    .map((k) => (k === "." ? binding : `${binding}/${k.slice(2)}`));
};

const tracked = (name) =>
  execFileSync("git", ["ls-files", "--", `examples/${name}`], { cwd: ROOT, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);

const examples = fs
  .readdirSync(path.join(ROOT, "examples"), { withFileTypes: true })
  .filter(
    (e) => e.isDirectory() && fs.existsSync(path.join(ROOT, "examples", e.name, "package.json")),
  )
  .map((e) => e.name)
  .filter((name) => {
    const d = deps(name);
    return FRAMEWORKS.some(([f]) => f in d);
  });

test("finds the binding examples it checks", () => {
  assert.ok(
    examples.includes("nuxt") && examples.length >= 6,
    `binding examples: ${examples.join(", ")}`,
  );
});

for (const name of examples) {
  const d = deps(name);
  const [framework, binding] = FRAMEWORKS.find(([f]) => f in d);

  test(`examples/${name} installs exactly the binding of its primary framework (${framework})`, () => {
    assert.deepEqual(
      Object.keys(d).filter((p) => SDK.has(p)),
      [binding],
      `examples/${name} is a ${framework} example: it installs ${binding} and no other SDK package`,
    );
  });

  test(`examples/${name} imports only the public entry points of ${binding}`, () => {
    const allowed = new Set(entries(binding));
    const hits = tracked(name).flatMap((file) =>
      fs
        .readFileSync(path.join(ROOT, file), "utf8")
        .split("\n")
        .flatMap((line, i) =>
          [...line.matchAll(/["'](@comvi\/[\w-]+(?:\/[\w./-]+)?)["']/g)]
            .map((m) => m[1])
            .filter((spec) => SDK.has(spec.split("/").slice(0, 2).join("/")) && !allowed.has(spec))
            .map((spec) => `${file}:${i + 1} ${spec}`),
        ),
    );
    assert.deepEqual(hits, [], `allowed: ${[...allowed].join(", ")}`);
  });

  test(`examples/${name} never names @comvi/core`, () => {
    const hits = tracked(name).flatMap((file) =>
      fs
        .readFileSync(path.join(ROOT, file), "utf8")
        .split("\n")
        .flatMap((line, i) => (/@comvi\/core(?![\w-])/.test(line) ? [`${file}:${i + 1}`] : [])),
    );
    assert.deepEqual(hits, []);
  });
}
