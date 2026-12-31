// @vitest-environment node
/**
 * What the module adds to a static site (`src/static-site.ts`): the script of the root page, run
 * here in a stand-in window and compared with the server's own selection, the addresses added to
 * the prerender, and the files it changes. `static-site.build.test.ts` has the real builds.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ACCEPT_LANGUAGE_CASES } from "@comvi/test-utils/acceptLanguageTable";
import { afterEach, describe, expect, it, vi } from "vitest";
import { redirectsTo, staticSite, visitScript, type StaticRouting } from "../src/static-site";
import {
  finishUrl,
  normalizeRoutingOptions,
  type RoutingOptions,
} from "../src/runtime/_vendor/locale-routing";
import { detectLocale } from "../src/runtime/utils/detect";

type Options = Partial<RoutingOptions> & { trailingSlash?: boolean };
const routingOf = ({ trailingSlash, ...options }: Options = {}): StaticRouting => {
  const { localePrefixes, ...routing } = normalizeRoutingOptions({
    locales: ["en", "de", "pt-BR"],
    defaultLocale: "en",
    ...options,
  });
  return { ...routing, localePrefixes, trailingSlash };
};
/** Each locale's root as `staticSite` gives it to the script. */
const homesOf = (routing: StaticRouting) =>
  Object.fromEntries(
    routing.locales.map((locale) => {
      const url = finishUrl(routing, "/", locale);
      return [locale, url === "/" ? "" : url];
    }),
  );

interface Visit {
  languages?: string[];
  cookie?: string;
  search?: string;
  userAgent?: string;
}
/** Runs the script as the browser would: where it goes, the cookie it writes, the rest hidden. */
function visit(script: string, { languages, cookie = "", search = "", userAgent = "" }: Visit) {
  const written: string[] = [];
  const document = {
    get cookie() {
      return cookie;
    },
    set cookie(value: string) {
      written.push(value);
    },
    write: vi.fn(),
  };
  const location = { search, hash: "#top", replace: vi.fn() };
  new Function("navigator", "document", "location", script)(
    { languages, userAgent },
    document,
    location,
  );
  const [to] = location.replace.mock.calls[0] ?? [];
  expect(document.write.mock.calls).toEqual(to ? [["<plaintext hidden>"]] : []);
  return { to, written };
}
/** The header a browser sends for its languages. */
const headerOf = (languages: string[]) =>
  languages.map((l, i) => (i ? `${l};q=${(1 - i / 10).toFixed(1)}` : l)).join(",");

describe("the root page's script chooses the locale the server chooses for `/`", () => {
  const ALL = ["query", "cookie", "accept-language"] as const;
  const OPTIONS: [string, Options][] = [
    ["the defaults", {}],
    ["always", { localePrefix: "always" }],
    ["prefix-and-default", { localePrefix: "prefix-and-default" }],
    ["custom prefixes, trailingSlash", { localePrefixes: { "pt-BR": "/br" }, trailingSlash: true }],
    ["a query parameter", { localeDetection: { queryParam: "lang" } }],
    ["the browser's languages before the cookie", { localeDetection: { order: [ALL[2], ALL[1]] } }],
    ["the cookie only", { localeDetection: { order: ["cookie"] } }],
    ["no cookie", { localeCookie: false }],
    ["a cookie of another name", { localeCookie: "lang.x" }],
    ["another default", { defaultLocale: "de" }],
    [
      "the app's own matcher",
      {
        localeDetection: {
          resolveAcceptLanguage: (header, locales, fallback) =>
            header.startsWith("fr") ? "nowhere" : header.startsWith("es") ? "pt-BR" : fallback,
        },
      },
    ],
  ];
  const VISITS: Visit[] = [
    { languages: ["de-AT", "de", "en"] },
    { languages: ["fr-FR", "pt-PT"] },
    { languages: ["fr-FR"] },
    { languages: ["es"] },
    { languages: ["en-US"] },
    { languages: ["de"], cookie: "a=b; comvi_locale=en; c=d" },
    { languages: ["en"], cookie: "comvi_locale=pt-BR" },
    { languages: ["de"], cookie: "comvi_locale=xx; not_comvi_locale=en" },
    { languages: ["en"], cookie: "lang.x=de" },
    { languages: ["en"], search: "?a=1&lang=de" },
    { languages: ["de"], search: "?lang=xx" },
  ];

  it.each(OPTIONS)("%s", (_, options) => {
    const routing = routingOf(options);
    const script = visitScript(routing, homesOf(routing))!;
    const name = routing.localeCookie ? routing.localeCookie.name : undefined;
    const custom = routing.localeDetection
      ? routing.localeDetection.resolveAcceptLanguage
      : undefined;
    for (const v of VISITS) {
      const stored = v.cookie
        ?.split("; ")
        .find((c) => c.startsWith(`${name}=`))
        ?.split("=")[1];
      const { locale } = detectLocale(
        routing as never,
        {
          pathname: "/",
          query: Object.fromEntries(new URLSearchParams(v.search)),
          cookie: stored,
          header: (h) => (h === "accept-language" ? headerOf(v.languages!) : undefined),
        },
        custom,
      );
      const home = finishUrl(routing, "/", locale);

      const { to, written } = visit(script, v);

      expect([v, to]).toEqual([v, home === "/" ? undefined : `${home}${v.search ?? ""}#top`]);
      // The server writes the cookie of the locale it answers `/` in, when it differs.
      expect(written.map((c) => c.split(";")[0])).toEqual(
        name && stored !== locale ? [`${name}=${locale}`] : [],
      );
    }
  });

  it.each(
    ACCEPT_LANGUAGE_CASES.filter(({ header }) => /^[\w-]+(,\s*[\w-]+)*$/.test(header)).map(
      (row) => [row.header, row] as const,
    ),
  )("the shared Accept-Language table: %s", (_, { header, locales, expected }) => {
    const homes = Object.fromEntries(locales.map((l) => [l, `/${l}`]));
    const routing = routingOf({ locales: [...locales], defaultLocale: locales[0] });

    const { to } = visit(visitScript(routing, homes)!, { languages: header.split(/,\s*/) });

    expect(to).toBe(`/${expected ?? locales[0]}#top`);
  });

  it("a crawler, no languages → it stays, and only a visitor's choice is recorded", () => {
    const script = visitScript(routingOf(), homesOf(routingOf()))!;
    for (const userAgent of ["Mozilla/5.0 (compatible; Googlebot/2.1)", "Google-InspectionTool/1"])
      expect(visit(script, { languages: ["de"], userAgent })).toEqual({
        to: undefined,
        written: [],
      });
    expect(visit(script, { languages: undefined }).to).toBeUndefined();
  });

  it("detection off, or by a header only → no script", () => {
    expect(visitScript(routingOf({ localeDetection: false }), {})).toBeUndefined();
    const header = routingOf({ localeDetection: { order: ["header"], headerName: "x-l" } });
    expect(visitScript(header, {})).toBeUndefined();
  });

  it("the matcher's source cannot close the script", () => {
    const resolveAcceptLanguage = () => "</script><!--".slice(0, 0) || "de";
    const routing = routingOf({ localeDetection: { resolveAcceptLanguage } });
    const script = visitScript(routing, homesOf(routing))!;

    expect(script).not.toMatch(/<\/script|<!--/i);
    expect(visit(script, { languages: ["en"] }).to).toBe("/de#top");
  });
});

describe("the address the server redirects to a generated page", () => {
  const pathnames = {
    "/pricing": { de: "/preise" },
    "/blog/[slug]": { de: "/artikel/[slug]" },
    "/a": { de: "/b" },
    "/b": { de: "/a" },
    "/about": { en: "/about-us" },
    "/legal": false,
  } as const;
  const from = (path: string, options: Options = {}, map: object | null = pathnames) =>
    redirectsTo(path, {
      routing: routingOf(options),
      unprefixed: [],
      pathnames: () => (map ?? undefined) as never,
    });

  it.each([
    ["/de/preise", "/de/pricing"],
    ["/de/artikel/hallo%20du", "/de/blog/hallo%20du"],
    ["/about-us", "/about"],
    // its own path, an address that redirects, one that is another page's here, outside i18n
    ["/pricing", undefined],
    ["/pt-BR/pricing", undefined],
    ["/de/pricing", undefined],
    ["/de/b", undefined],
    ["/legal", undefined],
    ["/de", undefined],
    ["/unknown", undefined],
  ])("%s ← %s", (path, old) => expect(from(path)).toBe(old));

  it("always: the root of the default locale ← /, once; an unprefixed path is none", () => {
    const always = { localePrefix: "always", trailingSlash: true } as const;
    expect(["/en/", "/de/", "/about-us", "/de/preise/"].map((path) => from(path, always))).toEqual([
      "/",
      undefined,
      undefined,
      "/de/pricing/",
    ]);
    expect(from("/en", always, null)).toBe("/");
    expect(from("/de/preise", {}, null)).toBeUndefined();
  });
});

describe("the files of a static site", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });
  const PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>x</title></head><body></body></html>`;
  const refresh = (url: string) =>
    `<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0; url=${url}"></head></html>`;

  /** Nitro after its prerender wrote `files` (route → HTML); the files once the module is done. */
  function done(files: Record<string, string>, options: Options = {}, baseURL = "/") {
    const publicDir = mkdtempSync(join(tmpdir(), "comvi-static-"));
    dirs.push(publicDir);
    const hooks: Record<string, (arg: unknown) => void> = {};
    staticSite(
      {
        options: { static: true, baseURL, output: { publicDir } },
        hooks: { hook: (name: string, fn: never) => (hooks[name] = fn) },
      } as never,
      { routing: routingOf(options), unprefixed: [], pathnames: () => undefined },
    );
    const prerenderedRoutes = Object.entries(files).map(([route, html]) => {
      const fileName = join(route, "index.html");
      mkdirSync(dirname(join(publicDir, fileName)), { recursive: true });
      writeFileSync(join(publicDir, fileName), html);
      return { route, fileName };
    });
    hooks["prerender:done"]!({ prerenderedRoutes });
    return (route: string) => readFileSync(join(publicDir, route, "index.html"), "utf8");
  }

  it("the script comes right after the charset, before anything is drawn", () => {
    const read = done({ "/": PAGE, "/de": PAGE });

    expect(read("/")).toMatch(/<head><meta charset="utf-8"><script>.*<\/script><title>/s);
    expect(read("/de")).toBe(PAGE);
  });

  it("after a content policy of the page, which decides about it too", () => {
    const policy = `<meta http-equiv="Content-Security-Policy" content="script-src 'self'">`;
    const read = done({ "/": PAGE.replace("<title>", `${policy}<title>`), "/de": PAGE });

    expect(read("/")).toContain(`${policy}<script>`);
  });

  it("only languages whose root page is a file are offered", () => {
    const read = done({ "/": PAGE, "/de": PAGE });

    expect(read("/")).toContain(`{"en":"","de":"/de"}`);
  });

  it.each([
    ["the root is a redirect of the app", { "/": refresh("/start"), "/de": PAGE }, {}],
    ["always, to another page", { "/": refresh("/x"), "/en": PAGE, "/de": PAGE }, "always"],
    ["one language only", { "/": PAGE }, {}],
    ["no root", { "/de": PAGE }, {}],
    ["never", { "/": PAGE }, "never"],
  ])("%s → no file changes", (_, files, mode) => {
    const read = done(
      files as never,
      typeof mode === "string" ? { localePrefix: mode as never } : {},
    );

    for (const [route, html] of Object.entries(files)) expect(read(route)).toBe(html);
  });

  it("always with a base → the script stands before the redirect to the default locale", () => {
    const files = { "/": refresh("/app/en"), "/en": PAGE, "/de": PAGE };
    const html = done(files, { localePrefix: "always" }, "/app/")("/");

    expect(html).toContain(`{"en":"/app/en","de":"/app/de"}`);
    expect(html).toMatch(/<head><script>.*<\/script><meta http-equiv="refresh"/s);
  });

  it("as-needed: a refresh page under the default locale's prefix records the choice", () => {
    const files = { "/": PAGE, "/de": PAGE, "/en/about": refresh("/about"), "/x": refresh("/y") };
    const read = done(files);

    expect(read("/en/about")).toContain(`<script>document.cookie="comvi_locale=en; Path=/;`);
    expect(read("/x")).toBe(files["/x"]);
    expect(done(files, { localeCookie: false })("/en/about")).toBe(files["/en/about"]);
  });

  it("a server build → nothing is hooked", () => {
    const hook = vi.fn();
    staticSite(
      { options: { static: false, output: { publicDir: "/x" } }, hooks: { hook } } as never,
      { routing: routingOf(), unprefixed: [], pathnames: () => undefined },
    );
    expect(hook).not.toHaveBeenCalled();
  });
});
