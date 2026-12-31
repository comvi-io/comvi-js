// @vitest-environment node
/**
 * `nuxt generate` of `fixtures/static-site` against this package's `dist/`: the files a static
 * server answers with where the Node server's route middleware would redirect. `as-needed`, and
 * `always` with `app.baseURL` and `trailingSlash`.
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const fixture = fileURLToPath(new URL("./fixtures/static-site", import.meta.url));
const nuxi = join(
  dirname(createRequire(import.meta.url).resolve("nuxt/package.json")),
  "bin/nuxt.mjs",
);
const cache = fileURLToPath(new URL("../node_modules/.cache", import.meta.url));
mkdirSync(cache, { recursive: true });

const SETUPS = { "as-needed": "/", always: "/site/" } as const;
type Setup = keyof typeof SETUPS;
const dirs = new Map<Setup, string>();
const publicOf = (setup: Setup) => join(dirs.get(setup)!, ".output/public");
const read = (setup: Setup, route: string) =>
  readFileSync(join(publicOf(setup), route, "index.html"), "utf8");
const refresh = (url: string) =>
  `<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0; url=${url}"></head></html>`;

beforeAll(async () => {
  await Promise.all(
    (Object.keys(SETUPS) as Setup[]).map(async (setup) => {
      const dir = mkdtempSync(join(cache, `static-site-${setup}-`));
      dirs.set(setup, dir);
      const output: string[] = [];
      const code = await new Promise((resolve) => {
        const child = spawn(process.execPath, [nuxi, "generate", fixture], {
          env: {
            ...process.env,
            NODE_ENV: "production",
            STATIC_DIR: dir,
            STATIC_MODE: setup,
            STATIC_BASE: SETUPS[setup],
          },
        });
        child.stdout.on("data", (chunk) => output.push(String(chunk)));
        child.stderr.on("data", (chunk) => output.push(String(chunk)));
        child.on("close", resolve);
      });
      if (code !== 0) throw new Error(`${setup} exited ${code}\n${output.join("")}`);
    }),
  );
}, 240_000);

afterAll(() => {
  for (const dir of dirs.values()) rmSync(dir, { recursive: true, force: true });
  for (const left of ["node_modules", "dist"])
    rmSync(join(fixture, left), { recursive: true, force: true });
});

describe("`nuxt generate`, as-needed", () => {
  it("the root page is the default locale's, with the script that chooses the visitor's", () => {
    const html = read("as-needed", "");

    expect(html).toContain("<h1>Hello</h1>");
    expect(html).toMatch(/<meta charset="utf-8"><script>\(\(\)=>\{/);
    expect(html).toContain(`{"en":"","de":"/de","pt-BR":"/br"}`);
  });

  it("no other page has it", () => {
    const root = publicOf("as-needed");
    const pages = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".html") && file !== "index.html")
      .filter((file) => readFileSync(join(root, file), "utf8").includes("navigator.languages"));

    expect(pages).toEqual([]);
  });

  it("the old address of a translated page, with a parameter too → a refresh page to it", () => {
    expect(read("as-needed", "de/pricing")).toBe(refresh("/de/preise"));
    expect(read("as-needed", "de/blog/first")).toBe(refresh("/de/artikel/first"));
  });

  it("the default locale's switch link → a refresh page that records the choice", () => {
    expect(read("as-needed", "en")).toMatch(
      /<head><script>document\.cookie="comvi_locale=en; .*"<\/script><meta http-equiv="refresh" content="0; url=\/">/,
    );
  });
});

describe("`nuxt generate`, always, with a base and trailingSlash", () => {
  it("the root → a refresh page to the default locale, the script before it", () => {
    const html = read("always", "");

    expect(html).toContain(`{"en":"/site/en/","de":"/site/de/","pt-BR":"/site/br/"}`);
    expect(html).toContain(`</script><meta http-equiv="refresh" content="0; url=/site/en/">`);
  });

  it("the old address of a translated page → a refresh page to it", () => {
    expect(read("always", "de/pricing")).toBe(refresh("/site/de/preise/"));
    expect(read("always", "de/blog/first")).toBe(refresh("/site/de/artikel/first/"));
  });
});
