// @vitest-environment node
/**
 * `nuxt generate` of `fixtures/static-site` against this package's `dist/`: the files a static
 * server answers with where the Node server's route middleware would redirect. `as-needed`, and
 * `always` with `app.baseURL` and `trailingSlash`; `edge`, an app that already answers some of
 * these addresses itself; `spa`, an app with `ssr: false`.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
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

const SETUPS = {
  "as-needed": {},
  always: { STATIC_MODE: "always", STATIC_BASE: "/site/" },
  edge: { STATIC_EDGE: "1" },
  spa: { STATIC_SPA: "1" },
} as const;
type Setup = keyof typeof SETUPS;
const dirs = new Map<Setup, string>();
const publicOf = (setup: Setup) => join(dirs.get(setup)!, ".output/public");
const read = (setup: Setup, route: string) =>
  readFileSync(join(publicOf(setup), route, "index.html"), "utf8");
const refresh = (url: string) =>
  `<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0; url=${url}"></head></html>`;

beforeAll(async () => {
  // Every build ends before a failure is reported: none is left running.
  const failures = await Promise.all(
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
            ...SETUPS[setup],
          },
        });
        child.stdout.on("data", (chunk) => output.push(String(chunk)));
        child.stderr.on("data", (chunk) => output.push(String(chunk)));
        child.on("close", resolve);
      });
      return code === 0 ? "" : `${setup} exited ${code}\n${output.join("")}`;
    }),
  );
  if (failures.some(Boolean)) throw new Error(failures.join(""));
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

  it("the same link of a page German does not have → not over the stored choice of German", () => {
    expect(read("as-needed", "en/about")).toMatch(
      /<script>if\(!\["de"\]\.some\(.*\)\)document\.cookie="comvi_locale=en; .*"<\/script>/,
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

describe("`nuxt generate` of an app that answers such an address itself", () => {
  it("its catch-all page rejects the old address → no page there, and the build does not fail", () => {
    expect(existsSync(join(publicOf("edge"), "de/pricing"))).toBe(false);
    expect(read("edge", "de/preise")).toContain("<h1>de pricing</h1>");
  });

  it("its own file in `public/` stays", () => {
    expect(read("edge", "de/blog/first")).toBe("<p>own page</p>\n");
  });

  it("its own redirect of an old address stays", () => {
    expect(read("edge", "de/artikel/second")).toContain("<h1>");
    expect(read("edge", "de/blog/second")).toBe(refresh("/de"));
  });

  it("a language whose root goes back to `/` is not offered", () => {
    expect(read("edge", "br")).toBe(refresh("/"));
    expect(read("edge", "")).toContain(`{"en":"","de":"/de"}`);
  });

  it("its own redirect under the default locale's prefix records nothing", () => {
    expect(read("edge", "en/old")).toBe(refresh("/de/preise"));
  });
});

describe("`nuxt generate` with `ssr: false`", () => {
  it("the empty page of every route has the script once, after Nuxt's config and before the app", () => {
    for (const file of ["index.html", "de/index.html", "200.html", "404.html"]) {
      const html = readFileSync(join(publicOf("spa"), file), "utf8");
      const script = html.indexOf("history.replaceState");
      expect([file, html.split("history.replaceState").length]).toEqual([file, 2]);
      expect(script).toBeGreaterThan(html.indexOf("window.__NUXT__.config="));
    }
  });

  it("the script knows the pages a language does not have", () => {
    expect(read("spa", "")).toContain(`[["about"],0,["de"]]`);
  });
});
