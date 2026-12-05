import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Every published package (`private` not set) with its `engines.node`. */
export function publishedEngines(root = ROOT) {
  const dir = path.join(root, "packages");
  return readdirSync(dir)
    .map((name) => path.join(dir, name, "package.json"))
    .filter((file) => existsSync(file))
    .map((file) => JSON.parse(readFileSync(file, "utf8")))
    .filter((manifest) => manifest.private !== true)
    .map((manifest) => ({ name: manifest.name, node: manifest.engines?.node }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Owner decision 02.12.2026: one Node floor for the whole family; no exception.
test("every published package declares the same engines.node floor (>=22)", () => {
  const engines = publishedEngines();
  assert.ok(engines.length >= 10, `only ${engines.length} published packages found`);
  assert.deepEqual(
    engines.filter((e) => e.node !== ">=22"),
    [],
    "packages whose engines.node is not >=22",
  );
});

/**
 * The lowest Svelte a fresh install of `@comvi/svelte` compiles with. Svelte 5.3.0–5.14.2 declare
 * `esrap ^1.2.3`, which resolves to an esrap that cannot print the typed snippet parameters of
 * `dist/T.svelte` ("Not implemented type annotation EmptyStatement"); 5.14.3 compiles it.
 */
export const SVELTE_COMPILES_FROM = "5.14.3";

/** The minimum version of a `^x.y.z` range, or undefined for any other shape. */
export function caretMinimum(range) {
  const m = /^\^(\d+)\.(\d+)\.(\d+)$/.exec(range ?? "");
  return m ? m.slice(1).map(Number) : undefined;
}

/** Whether version `a` ([major, minor, patch]) is lower than `b`. */
export function below(a, b) {
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i] < b[i];
}

test("caretMinimum and below read a caret range", () => {
  assert.deepEqual(caretMinimum("^5.14.3"), [5, 14, 3]);
  assert.equal(caretMinimum(">=5"), undefined);
  assert.equal(below([5, 3, 0], [5, 14, 3]), true);
  assert.equal(below([5, 14, 2], [5, 14, 3]), true);
  assert.equal(below([5, 14, 3], [5, 14, 3]), false);
  assert.equal(below([6, 0, 0], [5, 14, 3]), false);
});

test("@comvi/svelte's svelte peer starts no lower than the first Svelte a fresh install compiles with", () => {
  const manifest = JSON.parse(
    readFileSync(path.join(ROOT, "packages", "svelte", "package.json"), "utf8"),
  );
  const range = manifest.peerDependencies?.svelte;
  const min = caretMinimum(range);
  assert.ok(min, `peerDependencies.svelte must be one caret range, got ${JSON.stringify(range)}`);
  assert.equal(
    below(min, SVELTE_COMPILES_FROM.split(".").map(Number)),
    false,
    `peerDependencies.svelte ${range} admits Svelte below ${SVELTE_COMPILES_FROM}, which does not compile dist/T.svelte on a fresh install`,
  );
  // The README's install line states the same range.
  const readme = readFileSync(path.join(ROOT, "packages", "svelte", "README.md"), "utf8");
  assert.match(readme, new RegExp(`# peer: svelte ${range.replace(/[.^]/g, "\\$&")}\\b`));
  // The root README's "Supported versions" names the same floor.
  const root = readFileSync(path.join(ROOT, "README.md"), "utf8");
  const floor = min.join(".");
  assert.match(
    root,
    new RegExp(`Svelte\\s+${floor.replace(/\./g, "\\.")}\\s+or\\s+newer`),
    `README.md does not say "Svelte ${floor} or newer"`,
  );
});
