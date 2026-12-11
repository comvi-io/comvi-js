/**
 * The built plugin against a Vite that exports nothing the plugin may not rely on: Node links
 * `dist/index.js` to the `vite` the app installed, and Vite 5 and 6 do not export
 * `defaultExternalConditions` (added in 7), so a named runtime import of it failed the app's config
 * load on every Vite 5 and 6. Real Vite 5 and 6 are not installed here: as devDependencies they
 * replace the esbuild the workspace hoists, which the size gate bundles with. `vite` is a stub
 * with no exports; each probe runs in a Node process of its own. Needs `dist/` (turbo builds it
 * before `test`).
 */
import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DIST = path.resolve(import.meta.dirname, "../dist/index.js");
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

/** Runs `script` in an app whose `vite` exports nothing; returns what Node printed. */
function run(script: string): string {
  if (!fs.existsSync(DIST)) throw new Error(`${DIST} is missing: run pnpm build first`);
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "comvi-vite-peer-")));
  roots.push(root);
  const vite = path.join(root, "node_modules/vite");
  fs.mkdirSync(vite, { recursive: true });
  fs.writeFileSync(
    path.join(vite, "package.json"),
    JSON.stringify({ name: "vite", type: "module", exports: "./index.js" }),
  );
  fs.writeFileSync(path.join(vite, "index.js"), "export {};\n");
  fs.mkdirSync(path.join(root, "node_modules/@comvi/vite-plugin"), { recursive: true });
  fs.copyFileSync(DIST, path.join(root, "node_modules/@comvi/vite-plugin/index.mjs"));
  fs.writeFileSync(path.join(root, "probe.mjs"), script);
  // A plain `vite dev`: without the VITEST this test process has.
  const env = { ...process.env };
  delete env.VITEST;
  return execFileSync(process.execPath, ["probe.mjs"], { cwd: root, encoding: "utf8", env }).trim();
}

describe("the built plugin under a Vite without defaultExternalConditions (Vite 5, 6)", () => {
  it("loads, and on the dev server falls back to Vite 6's external conditions", () => {
    const out = run(
      `import { comviTypes } from "@comvi/vite-plugin/index.mjs";
const plugin = comviTypes({ from: "./src/locales" });
const env = plugin.configEnvironment.handler("ssr", {}, { command: "serve", mode: "development" });
console.log(JSON.stringify(env.resolve.externalConditions));
`,
    );
    expect(JSON.parse(out)).toEqual(["development", "node"]);
  });
});
