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
import {
  redirectsTo,
  shellScript,
  staticSite,
  visitScript,
  type StaticRouting,
} from "../src/static-site";
import {
  compilePathnames,
  enabledIn,
  finishUrl,
  normalizeRoutingOptions,
  recordsLocale,
  resolvePath,
  type PathnamesMap,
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
  pathname?: string;
}
/** Runs the script as the browser would: where it goes, the cookie it writes, the rest hidden. */
function visit(
  script: string,
  { languages, cookie = "", search = "", userAgent = "", pathname = "/" }: Visit,
) {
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
  const location = { pathname, search, hash: "#top", replace: vi.fn() };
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
    for (const userAgent of [
      "Mozilla/5.0 (compatible; Googlebot/2.1)",
      "Google-InspectionTool/1",
      "bot",
    ])
      expect(visit(script, { languages: ["de"], userAgent })).toEqual({
        to: undefined,
        written: [],
      });
    expect(visit(script, { languages: undefined }).to).toBeUndefined();
    // a phone whose maker is CUBOT
    const userAgent = "Mozilla/5.0 (Linux; Android 12; CUBOT KINGKONG 7)";
    expect(visit(script, { languages: ["de"], userAgent }).to).toBe("/de#top");
    expect(visit(script, { languages: ["de"], userAgent: "YouBot/1" }).to).toBeUndefined();
  });

  it("detection off, or by a header only → no script", () => {
    expect(visitScript(routingOf({ localeDetection: false }), {})).toBeUndefined();
    const header = routingOf({ localeDetection: { order: ["header"], headerName: "x-l" } });
    expect(visitScript(header, {})).toBeUndefined();
  });

  it("the matcher's source cannot close the script", () => {
    const resolveAcceptLanguage = () =>
      /^<!--$/u.test("<!--") && "</script><!--".length === 13 ? "de" : "en";
    const routing = routingOf({ localeDetection: { resolveAcceptLanguage } });
    const script = visitScript(routing, homesOf(routing))!;

    expect(script).not.toMatch(/<\/script|<!--/i);
    expect(visit(script, { languages: ["en"] }).to).toBe("/de#top");
  });
});

describe("an app without server rendering: the script in its one empty page", () => {
  /** Where the address bar is when the app starts, and the cookie written. */
  function open(
    options: Options,
    url: string,
    { languages = ["de"], cookie = "" } = {},
    base = "/",
    map?: PathnamesMap,
  ) {
    const script = shellScript(routingOf(options), map);
    if (script === undefined) return undefined;
    const at = new URL(url, "https://app.test");
    const written: string[] = [];
    const document = {
      get cookie() {
        return cookie;
      },
      set cookie(value: string) {
        written.push(value.split(";")[0]!);
      },
    };
    let shown = url;
    const history = { state: null, replaceState: (_: null, __: "", to: string) => (shown = to) };
    new Function("navigator", "document", "location", "history", "window", script)(
      { languages, userAgent: "" },
      document,
      at,
      history,
      { __NUXT__: { config: { app: { baseURL: base } } } },
    );
    return [shown, ...written];
  }

  it("the root path gets the URL of the visitor's locale, query and hash kept", () => {
    expect(open({}, "/?a=1#x")).toEqual(["/de?a=1#x", "comvi_locale=de"]);
    expect(open({}, "/", { languages: ["fr"] })).toEqual(["/", "comvi_locale=en"]);
    expect(open({}, "/", { cookie: "comvi_locale=en" })).toEqual(["/"]);
    expect(open({ localePrefix: "always", trailingSlash: true }, "/")).toEqual([
      "/de/",
      "comvi_locale=de",
    ]);
  });

  it("any other path, which has the same page → nothing", () => {
    for (const url of ["/pricing", "/enter", "/de", "/de/"]) expect(open({}, url)).toEqual([url]);
  });

  it("as-needed: a switch link to the default locale records the choice, as a server does", () => {
    for (const path of ["/en", "/en/", "/en/pricing", "/EN/pricing"]) {
      expect(open({}, path)).toEqual([path, "comvi_locale=en"]);
      expect(open({}, `/app${path}`, {}, "/app/")).toEqual([`/app${path}`, "comvi_locale=en"]);
    }
    expect(open({ localePrefixes: { en: "/us" } }, "/us/a")).toEqual(["/us/a", "comvi_locale=en"]);
    // under these the prefixed URL is the page itself
    for (const localePrefix of ["always", "prefix-and-default"] as const)
      expect(open({ localePrefix }, "/en/pricing")).toEqual(["/en/pricing"]);
    expect(open({ localeCookie: false }, "/en/pricing")).toEqual(["/en/pricing"]);
  });

  describe("as-needed: a switch link to the default locale, on a page some locale does not have", () => {
    const MAP: PathnamesMap = {
      "/about": { de: false },
      "/news": { en: "/latest", de: false },
      "/blog/new": { de: "/blog/neu" },
      "/blog/[slug]": { de: false },
      "/docs/[...path]": { de: false },
      "/shop/[[page]]": { de: false },
      "/über uns": { de: false },
      "/nur": { en: false, de: "/nur-hier" },
      "/where": { de: false, "pt-BR": "/lage" },
      "/outside": false,
    };
    const written = (path: string, cookie: string, base = "") =>
      open({}, `${base}${path}`, { cookie }, `${base}/`, MAP)!.slice(1);

    it.each([
      "/en/about",
      "/en/about/",
      "/en/latest",
      // the key's path redirects to the same page
      "/en/news",
      "/en/blog/first",
      "/en/docs/a/b",
      "/en/shop",
      "/en/shop/2",
      "/en/%C3%BCber%20uns",
      "/en//about",
      "/en/about//",
      // the path of the page in another language
      "/en/lage",
    ])("%s → the stored choice of that locale stays, as on a server", (path) => {
      expect(written(path, "comvi_locale=de")).toEqual([]);
      expect(written(path, "a=1; comvi_locale=de; b=2", "/app")).toEqual([]);
      // of a locale that has the page, or none
      expect(written(path, "comvi_locale=pt-BR")).toEqual(["comvi_locale=en"]);
      expect(written(path, "")).toEqual(["comvi_locale=en"]);
    });

    it.each(["/en", "/en/", "/en/blog/new", "/en/shop/2/3", "/en/unlisted", "/en/%ZZ"])(
      "%s, a page that locale has or none of the map → recorded",
      (path) => {
        expect(written(path, "comvi_locale=de")).toEqual(["comvi_locale=en"]);
      },
    );

    it("every path and cookie → what the server's own rule answers", () => {
      const more: PathnamesMap = {
        ...MAP,
        "/a/[x]": { de: "/bb/[x]" },
        "/a/[x]/c": { de: false },
        "/a/one/[y]": { en: "/eins/[y]", "pt-BR": false },
        "/eins/zwei": { de: "/uno", "pt-BR": false },
        "/shop/sale": { en: "/blog/sale" },
        "/p.q": { de: false },
      };
      const names =
        "a one b c eins zwei blog new sale shop about latest news docs p.q pxq nur nur-hier outside lage uno";
      const parts = names.split(" ");
      const one = parts.map((x) => `/${x}`);
      const two = one.flatMap((x) => parts.map((y) => `${x}/${y}`));
      const three = two.flatMap((x) => [`${x}/c`, `${x}/one`]);
      const wrong: unknown[] = [];
      const routing = routingOf();
      // without a catch-all page and with one
      for (const map of [more, { ...more, "/[...rest]": { "pt-BR": false as const } }]) {
        const compiled = compilePathnames(map, true)!;
        for (const path of ["", ...one, ...two, ...three])
          for (const stored of ["de", "pt-BR"]) {
            const page = resolvePath(compiled, path || "/", "en", ["en"]);
            const records =
              (!page || page.t === 0) && recordsLocale(compiled, routing, page, "en", stored);
            // Not seen by the script: its URL in the stored locale is another page's.
            if (!records && page?.t === 0 && page.key.includes("["))
              if (enabledIn(compiled, page.key, stored)) continue;
            const cookie = `comvi_locale=${stored}`;
            const got = open({}, `/en${path}`, { cookie }, "/", map)!.length === 2;
            if (got !== records) wrong.push([path, stored, page]);
          }
      }

      expect(wrong).toEqual([]);
    });

    it("a page moved onto the key of another one → its own path answers there, as on a server", () => {
      const map: PathnamesMap = {
        "/blog/[slug]": { en: "/news/[slug]" },
        "/news/sale": { en: "/special", de: false },
        "/news/[slug]/more": { de: false },
      };
      const cookie = "comvi_locale=de";
      const at = (path: string) => open({}, path, { cookie }, "/", map)!.slice(1);

      expect(at("/en/news/sale")).toEqual(["comvi_locale=en"]);
      expect(at("/en/special")).toEqual([]);
      expect(at("/en/news/a/more")).toEqual([]);
    });

    it.each(["/en/nur", "/en/nur-hier", "/en/outside"])(
      "%s, a 404 in the default locale → nothing",
      (path) => {
        for (const cookie of ["comvi_locale=de", ""]) expect(written(path, cookie)).toEqual([]);
      },
    );
  });

  it("the root is `app.baseURL` of the running server", () => {
    expect(open({}, "/app/", {}, "/app/")).toEqual(["/app/de", "comvi_locale=de"]);
    expect(open({}, "/app", {}, "/app/")).toEqual(["/app/de", "comvi_locale=de"]);
    expect(open({}, "/", {}, "/app/")).toEqual(["/"]);
    expect(open({}, "/app/app", {}, "/app/")).toEqual(["/app/app"]);
  });

  it("never: the cookie on any path, the URL stays; nothing the app cannot read", () => {
    expect(open({ localePrefix: "never" }, "/pricing")).toEqual(["/pricing", "comvi_locale=de"]);
    expect(open({ localePrefix: "never", localeCookie: false }, "/")).toBeUndefined();
    // with `pathnames` a path can name its language (`/preise`): only the root chooses
    const map = (url: string) => open({ localePrefix: "never" }, url, {}, "/", {});
    expect(map("/pricing")).toEqual(["/pricing"]);
    expect(map("/")).toEqual(["/", "comvi_locale=de"]);
    const order = { order: ["accept-language" as const] };
    expect(open({ localePrefix: "never", localeDetection: order }, "/")).toBeUndefined();
  });

  it("never: a switch link names its language, whatever the browser speaks", () => {
    const never = { localePrefix: "never" } as const;
    for (const map of [undefined, {}])
      for (const [path, locale] of [
        ["/de", "de"],
        ["/de/pricing", "de"],
        ["/en/pricing/", "en"],
        ["/PT-br/pricing", "pt-BR"],
      ] as const) {
        const cookie = `comvi_locale=${locale}`;
        const languages = [locale === "de" ? "en" : "de"];
        expect(open(never, path, { languages }, "/", map)).toEqual([path, cookie]);
        expect(open(never, `/app${path}`, { languages }, "/app/", map)?.[1]).toBe(cookie);
        expect(open(never, path, { languages, cookie }, "/", map)).toEqual([path]);
      }
    // a 404: the page is outside i18n
    const map: PathnamesMap = { "/admin": false, "/pricing": { de: "/preise" } };
    const at = (path: string) => open(never, path, { cookie: "comvi_locale=en" }, "/", map)!;
    expect(at("/de/admin")).toEqual(["/de/admin"]);
    expect(at("/de/pricing")).toEqual(["/de/pricing", "comvi_locale=de"]);
    expect(at("/de")).toEqual(["/de", "comvi_locale=de"]);
    // the script is in every page: one list for the locales that share it
    expect(shellScript(routingOf(never), map)!.split('["admin"]')).toHaveLength(2);
    // no locale's prefix
    expect(open(never, "/deals", { languages: ["en"] })).toEqual(["/deals", "comvi_locale=en"]);
  });

  it("detection off → no script", () => {
    expect(open({ localeDetection: false }, "/")).toBeUndefined();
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

  it("prefix-and-default: the default locale's old address under each of its URLs", () => {
    const both = { localePrefix: "prefix-and-default" } as const;
    expect(["/about-us", "/en/about-us"].map((path) => from(path, both))).toEqual([
      "/about",
      "/en/about",
    ]);
  });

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

  /**
   * Nitro's prerender of `answers` (route → HTML, or an error's status): the routes the module
   * adds, which are written and which fail the build. `publicFiles` are in the app's `public/`,
   * which Nitro copies after it.
   */
  function prerender(
    answers: Record<string, string | number>,
    publicFiles: string[] = [],
    { asked = ["/de/preise"], trailingSlash = false } = {},
  ) {
    const source = mkdtempSync(join(tmpdir(), "comvi-static-"));
    dirs.push(source);
    for (const file of publicFiles) {
      mkdirSync(dirname(join(source, file)), { recursive: true });
      writeFileSync(join(source, file), "own");
    }
    const publicAssets = [{ dir: join(source, "none"), baseURL: "/_nuxt/" }, { dir: source }];
    const hooks: Record<string, (arg: unknown) => void> = {};
    staticSite(
      {
        options: { static: true, output: { publicDir: join(source, "out") }, publicAssets },
        hooks: { hook: (name: string, fn: never) => (hooks[name] = fn) },
      } as never,
      {
        routing: routingOf({ trailingSlash }),
        unprefixed: [],
        pathnames: () => ({ "/pricing": { de: "/preise" } }),
      },
    );
    const routes = new Set(asked.slice(0, 1));
    hooks["prerender:routes"]!(routes);
    // another module's, after this one's hook
    for (const route of asked.slice(1)) routes.add(route);
    const all: string[] = [];
    const written: string[] = [];
    const failed: string[] = [];
    // Nitro takes a route out of the set when it begins it, and begins several at once.
    const next = () => {
      const batch = [...routes].filter((route) => !all.includes(route));
      routes.clear();
      all.push(...batch);
      return batch;
    };
    for (let batch = next(); batch.length; batch = next())
      for (const route of batch) {
        const answer = answers[route] ?? 404;
        const entry = {
          route,
          fileName: `${route}/index.html`,
          contents: typeof answer === "string" ? answer : "<!DOCTYPE html>error",
          ...(typeof answer === "number" && {
            error: Object.assign(new Error(String(answer)), { statusCode: answer }),
          }),
        } as { route: string; error?: Error; skip?: boolean };
        hooks["prerender:generate"]!(entry);
        if (entry.error) failed.push(route);
        else if (!entry.skip) written.push(route);
        hooks["prerender:route"]!(entry);
      }
    return { routes: all, written, failed };
  }

  it("an added address is written with the app's answer; an error is no page", () => {
    const page = { "/de/preise": PAGE };
    const both = ["/de/preise", "/de/pricing"];
    // the module's redirect; the app's own page or redirect
    for (const answer of [refresh("/de/preise"), PAGE, refresh("/de/other")])
      expect(prerender({ ...page, "/de/pricing": answer })).toEqual({
        routes: both,
        written: both,
        failed: [],
      });
    expect(prerender({ ...page, "/de/pricing": 404 })).toEqual({
      routes: both,
      written: ["/de/preise"],
      failed: [],
    });
    // a server error is a defect of the app
    expect(prerender({ ...page, "/de/pricing": 500 }).failed).toEqual(["/de/pricing"]);
    // a route of the app still fails
    expect(prerender({ "/de/preise": 404 }).failed).toEqual(["/de/preise"]);
  });

  it.each([
    ["/de/preise", "/de/pricing"],
    ["/de/pricing", "/de/preise"],
  ])("an old address the app asks for itself still fails the build: %s, %s", (...asked) => {
    const { routes, failed } = prerender({ "/de/preise": PAGE }, [], { asked });

    expect(routes).toEqual(asked);
    expect(failed).toEqual(["/de/pricing"]);
  });

  it.each(["de/pricing/index.html", "de/pricing.html"])(
    "a file of the app's `public/` keeps its address: %s",
    (file) => {
      expect(prerender({ "/de/preise": PAGE }, [file]).routes).toEqual(["/de/preise"]);
    },
  );

  it("so does one without an extension, with `trailingSlash`; a folder there holds no page", () => {
    const page = { "/de/preise/": PAGE };
    const slash = { asked: ["/de/preise/"], trailingSlash: true };

    expect(prerender(page, ["de/pricing"], slash).routes).toEqual(["/de/preise/"]);
    expect(prerender(page, ["de/pricing/logo.svg"], slash).routes).toEqual([
      "/de/preise/",
      "/de/pricing/",
    ]);
  });

  /** Nitro after its prerender wrote `files` (route → HTML); the files once the module is done. */
  function done(
    files: Record<string, string>,
    options: Options = {},
    baseURL = "/",
    map?: PathnamesMap,
  ) {
    const publicDir = mkdtempSync(join(tmpdir(), "comvi-static-"));
    dirs.push(publicDir);
    const hooks: Record<string, (arg: unknown) => void> = {};
    staticSite(
      {
        options: { static: true, baseURL, output: { publicDir } },
        hooks: { hook: (name: string, fn: never) => (hooks[name] = fn) },
      } as never,
      { routing: routingOf(options), unprefixed: [], pathnames: () => map },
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

  const scriptOf = (html: string) => /<script>(.*?)<\/script>/s.exec(html)![1]!;

  it("only languages whose root page is a file are offered; a stored choice of another stays", () => {
    const read = done({ "/": PAGE, "/de": PAGE, "/pt-BR": refresh("/pt-BR/inicio") });

    expect(read("/")).toContain(`{"en":"","de":"/de"}`);
    const script = scriptOf(read("/"));
    const cookie = "comvi_locale=pt-BR";
    expect(visit(script, { languages: ["de"], cookie })).toEqual({ to: undefined, written: [] });
    expect(visit(script, { languages: ["de"] }).to).toBe("/de#top");
  });

  it.each([
    ["/", ["/"], ["/de/user/42", "/missing", "/de"]],
    ["/my app/", ["/my%20app/", "/my%20app"], ["/my%20app/x", "/"]],
  ])(
    "base %s: the script acts on the root only, not where a host answers another address with this file",
    (base, roots, others) => {
      const script = scriptOf(done({ "/": PAGE, "/de": PAGE }, {}, base)("/"));

      for (const pathname of roots)
        expect(visit(script, { languages: ["de"], pathname }).to).toMatch(/\/de#top$/);
      for (const pathname of others)
        expect(visit(script, { languages: ["de"], pathname })).toEqual({
          to: undefined,
          written: [],
        });
    },
  );

  it.each([
    ["the root is a redirect of the app", { "/": refresh("/start"), "/de": PAGE }, {}],
    ["always, to another page", { "/": refresh("/x"), "/en": PAGE, "/de": PAGE }, "always"],
    ["one language only", { "/": PAGE }, {}],
    ["the other language's root redirects back", { "/": PAGE, "/de": refresh("/") }, {}],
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
    const files = {
      "/": PAGE,
      "/de": PAGE,
      "/en/about": refresh("/about"),
      "/x": refresh("/y"),
      // redirects of the app
      "/en/old": refresh("/de/new"),
      "/en/shop": refresh("https://shop.test/"),
    };
    const read = done(files);
    expect(read("/en/old")).toBe(files["/en/old"]);
    expect(read("/en/shop")).toBe(files["/en/shop"]);

    expect(read("/en/about")).toContain(`<script>document.cookie="comvi_locale=en; Path=/;`);
    expect(read("/x")).toBe(files["/x"]);
    expect(done(files, { localeCookie: false })("/en/about")).toBe(files["/en/about"]);
  });

  it("as-needed: on a page some locale does not have, the stored choice of that locale stays", () => {
    const read = done(
      {
        "/": PAGE,
        "/de": PAGE,
        "/en/about": refresh("/about"),
        "/en/blog/first": refresh("/blog/first"),
        "/en/pricing": refresh("/pricing"),
      },
      {},
      "/",
      { "/about": { de: false }, "/blog/[slug]": { de: false }, "/pricing": { de: "/preise" } },
    );
    const written = (route: string, cookie: string) =>
      visit(/<script>(.*?)<\/script>/s.exec(read(route))![1]!, { cookie }).written.map(
        (value) => value.split(";")[0],
      );

    for (const route of ["/en/about", "/en/blog/first"]) {
      expect(written(route, "comvi_locale=de")).toEqual([]);
      expect(written(route, "comvi_locale=pt-BR")).toEqual(["comvi_locale=en"]);
      expect(written(route, "")).toEqual(["comvi_locale=en"]);
    }
    expect(written("/en/pricing", "comvi_locale=de")).toEqual(["comvi_locale=en"]);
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
