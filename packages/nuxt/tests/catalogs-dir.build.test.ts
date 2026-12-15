// @vitest-environment node
/**
 * A production build of `fixtures/catalogs-dir`, an app with `comvi.catalogs` and no
 * `comvi.i18n.ts`, against this package's `dist/`: the module's loader over the directory is
 * the only one. The pages are prerendered, so their HTML is the server render as it is served;
 * `/api/title` is a Nitro route that loads through the same map.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const fixture = fileURLToPath(new URL("./fixtures/catalogs-dir", import.meta.url));
const nuxi = join(
  dirname(createRequire(import.meta.url).resolve("nuxt/package.json")),
  "bin/nuxt.mjs",
);
const cache = fileURLToPath(new URL("../node_modules/.cache", import.meta.url));
mkdirSync(cache, { recursive: true });
const out = mkdtempSync(join(cache, "comvi-catalogs-dir-"));
const assets = join(out, ".output/public/_nuxt");

const page = (path: string) =>
  readFileSync(join(out, ".output/public", path, "index.html"), "utf8");

/** The `_nuxt/` files whose code holds `text`. */
const chunksWith = (text: string) =>
  readdirSync(assets).filter(
    (file) => file.endsWith(".js") && readFileSync(join(assets, file), "utf8").includes(text),
  );

beforeAll(() => {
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
  rmSync(join(fixture, "node_modules"), { recursive: true, force: true });
});

describe("a production build with comvi.catalogs and no comvi.i18n.ts", () => {
  it.each([
    ["", "Home [en]"],
    ["uk", "Home [uk]"],
    ["account", "Account [en]"],
  ])("page /%s → the server render shows %s", (path, text) => {
    const html = page(path);

    expect(html).toContain(`<h1 data-testid="title">${text}</h1>`);
  });

  it("page /uk/account, a pair the directory lacks → the fallback locale's text", () => {
    const html = page("uk/account");

    expect(html).toContain(`<h1 data-testid="title">Account [en]</h1>`);
  });

  it("a Nitro route's useTranslation → the directory's catalog", () => {
    const body = JSON.parse(readFileSync(join(out, ".output/public/api/title"), "utf8"));

    expect(body).toEqual({ title: "Home [uk]" });
  });

  it.each(["Home [en]", "Home [uk]", "Account [en]"])(
    "catalog %s → one chunk of its own in _nuxt/",
    (text) => {
      const files = chunksWith(text);

      expect(files).toHaveLength(1);
    },
  );

  it("the catalogs → as many chunks as catalogs, none shared", () => {
    const files = new Set(["Home [en]", "Home [uk]", "Account [en]"].flatMap(chunksWith));

    expect(files.size).toBe(3);
  });

  it.each(["", "uk", "account"])("page /%s → no hint to any catalog chunk", (path) => {
    const catalogs = ["Home [en]", "Home [uk]", "Account [en]"].flatMap(chunksWith);
    const html = page(path);

    const hinted = catalogs.filter((file) => html.includes(`href="/_nuxt/${file}"`));

    expect(hinted).toEqual([]);
  });
});
