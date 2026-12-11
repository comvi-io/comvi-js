import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Vitest 5 keeps its transform cache in ONE directory per workspace by default
 * (`<root>/node_modules/.vitest-cache`); turbo runs the packages' suites in parallel, and the
 * first parallel run after a lockfile change raced on it (`ENOTEMPTY … .vitest-cache`). Every
 * Vitest config of the workspace names a cache of its own package.
 */
const configs = ["packages", "apps"].flatMap((dir) =>
  fs
    .readdirSync(path.join(ROOT, dir))
    .map((name) => path.join(dir, name, "vitest.config.ts"))
    .filter((file) => fs.existsSync(path.join(ROOT, file))),
);

test("finds the workspace's Vitest configs", () => {
  assert.ok(configs.length >= 12, configs.join(", "));
});

for (const file of configs)
  test(`${file} keeps its fsModuleCache in its own package`, () => {
    const text = fs.readFileSync(path.join(ROOT, file), "utf8");
    assert.match(
      text,
      /fsModuleCachePath:\s*fileURLToPath\(new URL\("\.\/node_modules\/\.vitest-cache", import\.meta\.url\)\)/,
    );
  });
