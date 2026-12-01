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
