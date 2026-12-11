// @vitest-environment node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The built module's configuration errors are full sentences (review item 13). The tests of
 * this package define `__DEV__`, the published module does not: this runs the file the
 * built `dist/module.mjs` imports, in a plain Node process, with no define at all.
 */
const packageRoot = path.resolve(__dirname, "..");
const vendored = path.join(packageRoot, "dist/runtime/_vendor/locale-routing.js");

describe("the built module's errors", () => {
  it("dist/module.mjs takes its checks from the vendored file run below", () => {
    const module = fs.readFileSync(path.join(packageRoot, "dist/module.mjs"), "utf8");
    expect(module).toContain("/runtime/_vendor/locale-routing.js'");
    expect(module).toMatch(/import \{[^}]*checkRoutingOptions[^}]*\} from/);
  });

  it("without a __DEV__ define, an unknown key is the full sentence", () => {
    const script =
      `const m = await import(${JSON.stringify(vendored)});` +
      `try { m.checkRoutingOptions({ pathname: {} }, m.NUXT_ROUTING_KEYS, "@comvi/nuxt", "comvi."); }` +
      ` catch (e) { console.log(e.message); }`;
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
      encoding: "utf8",
    });
    expect(result.stderr).toBe("");
    expect(result.stdout.trim()).toBe("[@comvi/nuxt] `comvi.pathname` is not an option.");
  });
});
