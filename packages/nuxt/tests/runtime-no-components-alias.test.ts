/**
 * No runtime file imports from `#components`.
 *
 * unimport 7.2.0 (2026-12-15) lost its oxc detector, and with it the imports a
 * module's runtime file takes from `#components`: `nuxt build` failed with
 * `[unimport] failed to find "NuxtLink" imported from "#components"` in every
 * app on @comvi/nuxt 0.8.0. `<NuxtLinkLocale>` takes NuxtLink from Nuxt's own
 * module (`#app/components/nuxt-link`), the file `#components` maps it to.
 *
 * The end-to-end proof is `pnpm examples:e2e --only nuxt` on a fresh install;
 * this is the same claim on every commit.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const RUNTIME = resolve(__dirname, "../src/runtime");

const listFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path) : path.endsWith(".ts") ? [path] : [];
  });

describe("the runtime files", () => {
  it("import nothing from #components", () => {
    const offenders = listFiles(RUNTIME)
      .filter((file) => /["']#components["']/.test(readFileSync(file, "utf8")))
      .map((file) => relative(RUNTIME, file));

    expect(offenders).toEqual([]);
  });
});
