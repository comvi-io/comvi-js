/**
 * The review round of the pathnames core (lot B1r): one block per finding, each seen red
 * before its fix.
 */
import { describe, expect, it } from "vitest";
import {
  canonicalOf,
  compilePathnames,
  finishUrl,
  formatUrl,
  localeFreeSegment,
  normalizeRoutingOptions,
  pathOf,
  resolveHref,
  resolvePath,
  rootTail,
  routingWork,
  selectLocale,
  slugLocale,
  validatePathnames,
  type Captures,
  type PathnamesMap,
} from "../src/index";

const LOCALES = ["en", "de", "fr"];
const compiled = (map: PathnamesMap, emptyRest: boolean) => {
  validatePathnames(map, LOCALES, "@comvi/test", { emptyRest });
  return compilePathnames(map, emptyRest)!;
};
const read = (c: ReturnType<typeof compiled>, path: string, locale: string) => {
  const r = resolvePath(c, path, locale);
  return r && r.t === 0 ? { key: r.key, captures: { ...r.captures } } : r;
};

describe("1. captures are prototype-safe", () => {
  // Names an object inherits: read as a capture they were a function (`constructor`) or
  // the prototype (`__proto__`); assigned, `__proto__` was lost.
  // `__proto__` itself is rejected since B1r2 item 4 (the routers drop it): see below.
  const NAMES = ["constructor", "toString", "hasOwnProperty", "prototype"];

  it("__proto__ is not a parameter name: the validator and compile reject it", () => {
    expect(() =>
      validatePathnames({ "/a/[__proto__]": {} }, LOCALES, "@comvi/test", { emptyRest: false }),
    ).toThrow(/cannot be named __proto__/);
    expect(() => compilePathnames({ "/a/[__proto__]": {} }, false)).toThrow(
      expect.objectContaining({ code: "segment" }),
    );
  });

  for (const name of NAMES) {
    it(`Next: an optional catch-all named ${name}, absent and present`, () => {
      const c = compiled({ [`/docs/[[...${name}]]`]: { de: `/doku/[[...${name}]]` } }, false);
      expect(read(c, "/docs", "en")).toEqual({ key: `/docs/[[...${name}]]`, captures: {} });
      expect(read(c, "/doku/a/b", "de")).toEqual({
        key: `/docs/[[...${name}]]`,
        captures: { [name]: ["a", "b"] },
      });
      const ref = resolveHref(c, "/docs")!;
      expect(pathOf(c, ref, "de")).toBe("/doku");
      expect(canonicalOf(c, ref)).toBe("/docs");
    });

    it(`Next: a scalar [${name}], kept when present`, () => {
      const c = compiled({ [`/a/[${name}]`]: { de: `/b/[${name}]` } }, false);
      const r = read(c, "/b/q", "de") as { key: string; captures: Captures };
      expect(Object.prototype.hasOwnProperty.call(r.captures, name)).toBe(true);
      expect(r.captures[name]).toBe("q");
      expect(pathOf(c, r, "en")).toBe("/a/q");
    });

    it(`Nuxt: [[${name}]] and [...${name}], absent and present`, () => {
      const c = compiled(
        { [`/p/[[${name}]]`]: { de: `/q/[[${name}]]` }, [`/r/[...${name}]`]: {} },
        true,
      );
      expect(read(c, "/q", "de")).toEqual({ key: `/p/[[${name}]]`, captures: {} });
      expect(read(c, "/q/z", "de")).toEqual({ key: `/p/[[${name}]]`, captures: { [name]: "z" } });
      expect(read(c, "/r", "en")).toEqual({ key: `/r/[...${name}]`, captures: {} });
      expect(read(c, "/r/x/y", "en")).toEqual({
        key: `/r/[...${name}]`,
        captures: { [name]: ["x", "y"] },
      });
    });
  }

  it("a supplied PageRef is read by own properties: inherited names are absent", () => {
    const c = compiled({ "/docs/[[...constructor]]": {}, "/t/[[...toString]]": {} }, false);
    expect(pathOf(c, { key: "/docs/[[...constructor]]", captures: {} }, "de")).toBe("/docs");
    expect(canonicalOf(c, { key: "/t/[[...toString]]", captures: {} })).toBe("/t");
  });
});

describe("2. decode locale and render locale: one call", () => {
  /**
   * A custom detector (Next's `detectLocale`) answers `fr` for `/de/d/k/z`. The path is
   * DECODED in `de` (page `/a/[p]/[q]`, `p = k, q = z`), but the response is French. The
   * fixed point in `de` is that page; in `fr` its path `/f/k/z` is won by `/c/k/[r]`, whose
   * canonical path `/c/k/z` is owned by `/c/k/z`, public in French as `/sale`. Stabilized
   * in the decode locale the answer was `/fr/f/k/z`, which then redirected to `/fr/sale`.
   */
  const MAP = {
    "/a/[p]/[q]": { de: "/d/[p]/[q]", fr: "/f/[p]/[q]" },
    "/c/k/[r]": { fr: "/f/k/[r]" },
    "/c/k/z": { fr: "/sale" },
  };

  it("the identity is stabilized for the render locale: one redirect to /fr/sale", () => {
    const c = compiled(MAP, false);
    const r = resolvePath(c, "/d/k/z", "de", undefined, "fr");
    expect(r && r.t === 0 && { key: r.key, path: pathOf(c, r, "fr") }).toEqual({
      key: "/c/k/z",
      path: "/sale",
    });
    // The French URL of that identity is itself a fixed point: no second redirect.
    const again = resolvePath(c, "/sale", "fr");
    expect(again && again.t === 0 && again.key).toBe("/c/k/z");
  });

  it("a path the decode locale does not know is decoded in the render locale", () => {
    // The gate's counterexample: `/en/d/m/n` with a detector answering `de` passed through
    // to `/de/d/m/n`, which German then redirected to `/de/t`.
    const c = compiled(
      {
        "/k/[x]/[y]": { de: "/d/[x]/[y]" },
        "/q/m/[y]": { de: "/d/m/[y]" },
        "/q/m/n": { de: "/t" },
      },
      false,
    );
    expect(resolvePath(c, "/d/m/n", "en")).toBeUndefined();
    const r = resolvePath(c, "/d/m/n", "en", undefined, "de");
    expect(r && r.t === 0 && pathOf(c, r, "de")).toBe("/t");
  });

  it("without a render locale the decode locale renders, as before", () => {
    const c = compiled(MAP, false);
    const r = resolvePath(c, "/d/k/z", "de");
    expect(r && r.t === 0 && { key: r.key, captures: { ...r.captures } }).toEqual({
      key: "/a/[p]/[q]",
      captures: { p: "k", q: "z" },
    });
  });
});

describe("6. a malformed percent-escape is not matched by the table", () => {
  for (const emptyRest of [false, true]) {
    const grammar = emptyRest ? "Nuxt" : "Next";
    const c = () =>
      compiled(
        {
          "/blog/[slug]": { de: "/artikel/[slug]" },
          "/docs/[...path]": {},
          "/about": { de: "/ueber-uns" },
        },
        emptyRest,
      );

    it(`${grammar}: %ZZ and a lone % resolve as unmapped (row 4: no redirect)`, () => {
      for (const path of ["/artikel/%ZZ", "/artikel/50%", "/docs/a/%E0%A4%A", "/ueber-uns/%"])
        expect(resolvePath(c(), path, "de"), path).toBeUndefined();
      expect(resolveHref(c(), "/blog/%")).toBeUndefined();
    });

    it(`${grammar}: a valid escape keeps the raw bytes, a%2Fb one segment`, () => {
      expect(read(c(), "/artikel/a%2Fb", "de")).toEqual({
        key: "/blog/[slug]",
        captures: { slug: "a%2Fb" },
      });
    });
  }
});

describe("7. compilePathnames on an unvalidated map: the configuration error, never a TypeError", () => {
  it.each([
    [
      "an unbalanced bracket in a key, Next",
      { "/a/[x": {} },
      false,
      "segment",
      "@comvi/next",
      '`pathnames["/a/[x"]`',
    ],
    [
      "a bad bracket in a value, Nuxt",
      { "/a/[x]": { de: "/b/[[...x]]" } },
      true,
      "segment",
      "@comvi/nuxt",
      '`pathnames["/a/[x]"]["de"]`',
    ],
    [
      "a tail before the end",
      { "/a/[...x]/b": {} },
      false,
      "optional_not_last",
      "@comvi/next",
      '`pathnames["/a/[...x]/b"]`',
    ],
  ] as const)("%s", (_why, map, emptyRest, code, pkg, where) => {
    let thrown: unknown;
    try {
      compilePathnames(map as PathnamesMap, emptyRest);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect(thrown).not.toBeInstanceOf(TypeError);
    expect((thrown as { code?: string }).code).toBe(code);
    expect((thrown as Error).message.startsWith(`[${pkg}] ${where} `)).toBe(true);
  });
});

describe("8. slugLocale walks each locale once; a failing slug does not swallow accept-language", () => {
  it("a map with templates: at most (locales + 1) × patterns tests for a path off the map", () => {
    // Four pattern pages, each with a value in all three locales: the old walk tested a
    // locale's list once per page that has a value there (4 × 3 × 4 = 48, plus the keys).
    const map: PathnamesMap = {};
    for (const p of ["a", "b", "c", "d"])
      map[`/${p}/[x]`] = { en: `/${p}1/[x]`, de: `/${p}2/[x]`, fr: `/${p}3/[x]` };
    const c = compiled(map, false);
    const patterns = 4;
    const before = routingWork.tests;
    expect(slugLocale(c, "/zz/q")).toBeUndefined();
    expect(routingWork.tests - before).toBe((LOCALES.length + 1) * patterns);
  });

  it("the slug's locale fails `ok`: the accept-language source after it is still read", () => {
    const config = normalizeRoutingOptions({
      locales: ["en", "de", "fr"],
      defaultLocale: "en",
      localePrefix: "never",
    });
    const read = (source: string) => (source === "accept-language" ? "fr" : undefined);
    expect(selectLocale(config, "/x", read, "de", { ok: (l) => l !== "de" })).toEqual({
      locale: "fr",
      via: "detected",
    });
    expect(selectLocale(config, "/x", read, "de")).toEqual({ locale: "de", via: "detected" });
  });
});

describe("9. generated relative URLs stay on the origin (parsed, not compared as text)", () => {
  const BASE = "https://app.test/de/page";
  const origin = (url: string) => new URL(url, BASE).origin;
  const AS_NEEDED = { defaultLocale: "en", localePrefix: "as-needed" } as const;
  const ALWAYS = { defaultLocale: "en", localePrefix: "always" } as const;

  it.each([
    "/\t/evil.com",
    "/\n/evil.com",
    "/\r/evil.com",
    "\t//evil.com",
    "/\t\t/evil.com/x",
    "/\t\\evil.com",
    "/\\\t/evil.com",
    "//\t/evil.com",
  ])("TAB, CR and LF before the leading-slash collapse: %j", (path) => {
    for (const routing of [AS_NEEDED, ALWAYS]) {
      expect(origin(finishUrl(routing, path, "en"))).toBe("https://app.test");
      // An href the app wrote that starts with `//` is external by formatUrl's stage 0.
      if (!path.startsWith("//"))
        expect(origin(formatUrl(undefined, routing, path, "en"))).toBe("https://app.test");
    }
  });

  it.each(["/evil.com", "//evil.com", "\\evil.com", "\t/evil.com", "de/../../evil.com"])(
    "a locale prefix is one safe segment: %j",
    (locale) => {
      for (const path of ["/x", "/"]) {
        const url = finishUrl(ALWAYS, path, locale);
        expect(origin(url)).toBe("https://app.test");
        expect(new URL(url, BASE).pathname.split("/").length).toBe(path === "/" ? 2 : 3);
      }
    },
  );

  it("an ordinary locale and path are unchanged", () => {
    expect(finishUrl(ALWAYS, "/x/y", "pt-BR")).toBe("/pt-BR/x/y");
    expect(finishUrl(AS_NEEDED, "/über", "en")).toBe("/über");
  });
});

describe("12. the two Nuxt generation helpers the gate proves", () => {
  it("rootTail: a catch-all at the root only", () => {
    expect(["/[...x]", "/[...slug]"].map(rootTail)).toEqual([true, true]);
    expect(["/a/[...x]", "/[x]", "/[[...x]]", "/[x]/[...y]", "/about"].map(rootTail)).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it("localeFreeSegment: one segment, not a locale code, `)` escaped for vue-router", () => {
    expect(localeFreeSegment(["en", "pt-BR"])).toBe("(?!(?:en|pt-BR\\)(?:/|$\\)\\)[^/]+");
    expect(localeFreeSegment(["a.b"])).toBe("(?!(?:a\\.b\\)(?:/|$\\)\\)[^/]+");
  });
});
