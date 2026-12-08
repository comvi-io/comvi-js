// @vitest-environment node
/**
 * A production build of `fixtures/catalog-prefetch`, an app whose `comvi.i18n.ts` loads each
 * locale and namespace with a dynamic import (the loader the documentation shows), against this
 * package's `dist/`. Nuxt hints every dynamic import of its entry with `<link rel="prefetch">`;
 * a visitor must download only the catalogs the page needs, so no page may hint a catalog. The
 * pages are prerendered, so their HTML is the server render as it is served.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const fixture = fileURLToPath(new URL("./fixtures/catalog-prefetch", import.meta.url));
const nuxi = join(
  dirname(createRequire(import.meta.url).resolve("nuxt/package.json")),
  "bin/nuxt.mjs",
);
// Under this package's node_modules: the prerender imports the server build from the build
// directory, and `vue` must resolve from there.
const cache = fileURLToPath(new URL("../node_modules/.cache", import.meta.url));
mkdirSync(cache, { recursive: true });
const out = mkdtempSync(join(cache, "comvi-catalog-prefetch-"));
const assets = join(out, ".output/public/_nuxt");

/** The `_nuxt/` file whose code holds `text`; a test fails when there is not exactly one. */
function chunkWith(text: string): string {
  const files = readdirSync(assets).filter(
    (file) => file.endsWith(".js") && readFileSync(join(assets, file), "utf8").includes(text),
  );
  expect(files, `chunks holding ${text}`).toHaveLength(1);
  return files[0]!;
}

/** The `<link>` hints of a prerendered page whose `href` is `file` under `_nuxt/`. */
function hintsTo(page: string, file: string): string[] {
  const html = readFileSync(join(out, ".output/public", page, "index.html"), "utf8");
  return (html.match(/<link [^>]*>/g) ?? []).filter((link) =>
    link.includes(`href="/_nuxt/${file}"`),
  );
}

const CATALOGS = [
  ["default/en", "Home [en]"],
  ["default/uk", "Home [uk]"],
  ["default/ar", "Home [ar]"],
  ["account/en", "Account [en]"],
  ["account/uk", "Account [uk]"],
  ["account/ar", "Account [ar]"],
  // `pages/legal.vue` imports these by a path built at runtime.
  ["legal/en", "Terms [en]"],
  ["legal/uk", "Terms [uk]"],
] as const;
const PAGES = ["", "uk", "ar/account", "legal"];

beforeAll(() => {
  // A production build: none of the variables the test runner sets (`NODE_ENV`, `TEST`,
  // `VITEST*`, and Vite's `import.meta.env` names, which it copies into `process.env`).
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !/^(VITEST.*|NODE_ENV|TEST|BASE_URL|MODE|DEV|PROD|SSR)$/.test(name),
    ),
  );
  const build = spawnSync(process.execPath, [nuxi, "build", fixture], {
    encoding: "utf8",
    env: { ...env, COMVI_FIXTURE_OUT: out },
  });
  if (build.status !== 0)
    throw new Error(`nuxi build exited ${build.status}:\n${build.stdout}\n${build.stderr}`);
}, 300_000);

afterAll(() => {
  rmSync(out, { recursive: true, force: true });
  // Nuxt's and jiti's caches, which the build writes next to the fixture's config.
  rmSync(join(fixture, "node_modules"), { recursive: true, force: true });
});

describe("a production build with a dynamic import per catalog", () => {
  it.each(CATALOGS)("catalog %s → a chunk of its own in _nuxt/", (_catalog, text) => {
    const file = chunkWith(text);

    expect(file).toMatch(/\.js$/);
  });

  it("the catalogs → as many chunks as catalogs, none shared", () => {
    const files = new Set(CATALOGS.map(([, text]) => chunkWith(text)));

    expect(files.size).toBe(CATALOGS.length);
  });

  it.each(PAGES.flatMap((page) => CATALOGS.map(([catalog, text]) => [page, catalog, text])))(
    "page /%s → no hint to the %s catalog",
    (page, _catalog, text) => {
      const file = chunkWith(text);

      const hints = hintsTo(page, file);

      expect(hints).toEqual([]);
    },
  );

  it("page / → a dynamic import that is not a catalog keeps its prefetch hint", () => {
    const file = chunkWith("report-not-a-catalog");

    const hints = hintsTo("", file).filter((link) => link.includes('rel="prefetch"'));

    expect(hints).toHaveLength(1);
  });

  it.each([
    ["uk", "Home [uk]"],
    ["ar/account", "Account [ar]"],
  ])("page /%s → the server render shows %s", (page, text) => {
    const html = readFileSync(join(out, ".output/public", page, "index.html"), "utf8");

    expect(html).toContain(`<h1 data-testid="title">${text}</h1>`);
  });
});
