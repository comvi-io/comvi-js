/**
 * `false` in `pathnames` (routing contract 5.3, design note B.4): a page outside i18n
 * (`"/admin": false`) and a locale switched off for one page (`"/about": { de: false }`).
 * Validation, the `Resolved` shapes `t: 1` / `t: 2`, the ONE reselection an adapter runs,
 * the URL functions (`""` and omission, never a warning) and ownership with disabled records.
 */
import { describe, expect, it } from "vitest";
import {
  alternatesOf,
  collectAlternates,
  compilePathnames,
  enabledIn,
  formatUrl,
  outsideI18n,
  pageUrl,
  pathIn,
  pathOf,
  resolveHref,
  resolvePath,
  selectLocale,
  toCanonical,
  toLocalized,
  validatePathnames,
  type PathnamesMap,
} from "../src/index";

const LOCALES = ["en", "de", "fr"];
const AS_NEEDED = { defaultLocale: "en", localePrefix: "as-needed" } as const;
const compiled = (map: PathnamesMap, emptyRest = false) => {
  validatePathnames(map, LOCALES, "@comvi/next", { emptyRest });
  return compilePathnames(map, emptyRest)!;
};
const thrown = (run: () => void) => {
  try {
    run();
  } catch (error) {
    return error as Error & { code?: string };
  }
  return undefined;
};

describe("validation of `false`", () => {
  it("accepts a page outside i18n and a locale switched off, with or without the adapter's options", () => {
    const map = { "/admin": false, "/admin/[...path]": false, "/about": { de: false } } as const;
    expect(() =>
      validatePathnames(map, LOCALES, "@comvi/next", { emptyRest: false }),
    ).not.toThrow();
    expect(() =>
      validatePathnames({ "/admin": false, "/about": { de: false } }, LOCALES, "@comvi/next"),
    ).not.toThrow();
  });

  it("rejects `{ de: false }` where the locales share one unprefixed route table (never)", () => {
    const error = thrown(() =>
      validatePathnames({ "/about": { de: false } }, LOCALES, "@comvi/next", {
        emptyRest: false,
        unprefixed: LOCALES,
      }),
    );
    expect(error?.code).toBe("unprefixed_false");
    expect(error?.message).toBe(
      '[@comvi/next] `pathnames["/about"]["de"]` cannot be `false` where locales share one unprefixed route table (`localePrefix: "never"`): one URL serves every locale there.',
    );
  });

  it("accepts a page outside i18n under never (it has one URL, the same in every locale)", () => {
    expect(() =>
      validatePathnames({ "/admin": false, "/about": { de: "/ueber" } }, LOCALES, "@comvi/next", {
        emptyRest: false,
        unprefixed: LOCALES,
      }),
    ).not.toThrow();
  });

  it("rejects a page switched off in every locale, the default included", () => {
    const error = thrown(() =>
      validatePathnames({ "/about": { en: false, de: false, fr: false } }, LOCALES, "@comvi/next"),
    );
    expect(error?.code).toBe("all_false");
    expect(error?.message).toBe(
      '[@comvi/next] `pathnames["/about"]` is `false` in every locale: write `false` for the page to take it out of i18n, or remove the page.',
    );
    // every locale but one is fine; the default alone switched off too
    expect(() =>
      validatePathnames({ "/about": { de: false, fr: false } }, LOCALES, "@comvi/next"),
    ).not.toThrow();
    expect(() =>
      validatePathnames({ "/about": { en: false } }, LOCALES, "@comvi/next"),
    ).not.toThrow();
  });

  it("a key of a `false` page still follows the grammar", () => {
    expect(thrown(() => validatePathnames({ "/über": false }, LOCALES, "@comvi/next"))?.code).toBe(
      "key_chars",
    );
    expect(
      thrown(() =>
        validatePathnames({ "/a/[x]/[x]": false }, LOCALES, "@comvi/next", { emptyRest: false }),
      )?.code,
    ).toBe("segment");
  });

  it("a disabled locale has no record in its namespace: no overlap or duplicate with it", () => {
    const opts = { emptyRest: false } as const;
    // without `false` these are an overlap and a duplicate in "de"
    expect(
      thrown(() =>
        validatePathnames(
          { "/a/[x]": { de: "/r/[x]" }, "/r/[y]": {} },
          LOCALES,
          "@comvi/next",
          opts,
        ),
      )?.code,
    ).toBe("overlap");
    expect(() =>
      validatePathnames(
        { "/a/[x]": { de: "/r/[x]" }, "/r/[y]": { de: false } },
        LOCALES,
        "@comvi/next",
        opts,
      ),
    ).not.toThrow();
    expect(() =>
      validatePathnames(
        { "/a": { de: "/x" }, "/b": { de: false, fr: "/x" } },
        LOCALES,
        "@comvi/next",
        opts,
      ),
    ).not.toThrow();
  });

  it("a page outside i18n starts with a literal segment (Next's [locale] folder takes the rest)", () => {
    expect(
      thrown(() =>
        validatePathnames({ "/[x]/admin": false }, LOCALES, "@comvi/next", { emptyRest: false }),
      )?.code,
    ).toBe("false_param");
    expect(() =>
      validatePathnames({ "/admin/[x]": false }, LOCALES, "@comvi/next", { emptyRest: false }),
    ).not.toThrow();
  });

  it("a page outside i18n has ONE unprefixed URL in every mode: a record that outranks it in one locale only is an error", () => {
    const opts = { emptyRest: false } as const;
    expect(
      thrown(() =>
        validatePathnames(
          { "/b/[...x]": false, "/b/b/b": { en: "/b/a" } },
          LOCALES,
          "@comvi/next",
          opts,
        ),
      )?.code,
    ).toBe("unprefixed_overlap");
    // switched off where it would win: still two pages by cookie
    expect(
      thrown(() =>
        validatePathnames(
          { "/b/[...x]": false, "/b/a": { de: false } },
          LOCALES,
          "@comvi/next",
          opts,
        ),
      )?.code,
    ).toBe("unprefixed_overlap");
    // the same record in every locale and as the key: one page for every reader
    expect(() =>
      validatePathnames({ "/b/[...x]": false, "/b/a": {} }, LOCALES, "@comvi/next", opts),
    ).not.toThrow();
  });

  it("a page outside i18n has its key as its record in every locale", () => {
    // `/r/[y]: false` is the record `/r/[y]` in "de", which overlaps `/r/[x]`
    expect(
      thrown(() =>
        validatePathnames({ "/a/[x]": { de: "/r/[x]" }, "/r/[y]": false }, LOCALES, "@comvi/next", {
          emptyRest: false,
        }),
      )?.code,
    ).toBe("overlap");
    // and a value may not be its key
    expect(
      thrown(() =>
        validatePathnames({ "/admin": false, "/b": { de: "/admin" } }, LOCALES, "@comvi/next"),
      )?.code,
    ).toBe("value_is_key");
  });
});

describe("resolvePath: the `Resolved` shapes of design note A.1 / B.4", () => {
  const c = compiled({
    "/about": { de: false, fr: "/a-propos" },
    "/admin": false,
    "/tools/[...path]": false,
    "/article/[s]": { de: false, fr: "/artikel/[s]" },
    "/news/[id]": { de: "/neu/[id]" },
    "/news/sale": { de: false },
  });

  it("a page switched off in the locale: t 1 with its identity, from its displaced key", () => {
    expect(resolvePath(c, "/about", "de")).toEqual({ t: 1, key: "/about", captures: {} });
    expect(resolvePath(c, "/about", "en")).toMatchObject({ t: 0, key: "/about", via: 1 });
  });

  it("from another locale's literal value of exactly one page (step 5)", () => {
    expect(resolvePath(c, "/a-propos", "de")).toEqual({ t: 1, key: "/about", captures: {} });
  });

  it("another locale's template is not tried for a disabled locale: unmapped", () => {
    expect(resolvePath(c, "/artikel/x", "de")).toBeUndefined();
    expect(resolvePath(c, "/article/x", "de")).toEqual({
      t: 1,
      key: "/article/[s]",
      captures: { s: "x" },
    });
  });

  it("a page outside i18n: t 2 in every locale; a deeper path inherits nothing", () => {
    for (const l of LOCALES)
      expect(resolvePath(c, "/admin", l)).toEqual({ t: 2, key: "/admin", captures: {} });
    expect(resolvePath(c, "/admin/users", "en")).toBeUndefined();
    expect(resolvePath(c, "/tools/a/b", "de")).toEqual({
      t: 2,
      key: "/tools/[...path]",
      captures: { path: ["a", "b"] },
    });
    expect(resolvePath(c, "/tools", "de")).toBeUndefined();
  });

  it("the canonical owner outside i18n: t 2 with the owner's identity, whose URL is another (one redirect there)", () => {
    const own = compiled({ "/c/[x]": { de: "/k/[x]" }, "/c/admin": false });
    const r = resolvePath(own, "/k/admin", "de");
    expect(r).toEqual({ t: 2, key: "/c/admin", captures: {} });
    expect(pathOf(own, r as never, "de")).toBe("/c/admin");
  });

  it("the canonical owner switched off in the locale stops the fixed point: t 1 for the owner", () => {
    // `/de/neu/sale` is the news page with id `sale`, whose canonical path is the sale page's,
    // which German switches off: 404, never the news item.
    expect(resolvePath(c, "/neu/sale", "de")).toEqual({ t: 1, key: "/news/sale", captures: {} });
    expect(resolvePath(c, "/neu/7", "de")).toMatchObject({ t: 0, key: "/news/[id]" });
    // the render locale decides the state: read in German, answered in English
    expect(resolvePath(c, "/neu/sale", "de", undefined, "en")).toMatchObject({
      t: 0,
      key: "/news/sale",
    });
  });

  it("enabledIn and outsideI18n", () => {
    expect(enabledIn(c, "/about", "de")).toBe(false);
    expect(enabledIn(c, "/about", "fr")).toBe(true);
    expect(enabledIn(c, "/admin", "de")).toBe(true);
    expect(enabledIn(c, "/missing", "de")).toBe(false);
    expect(outsideI18n(c, "/admin")).toBe(true);
    expect(outsideI18n(c, "/about")).toBe(false);
  });

  it('toCanonical reads a disabled page; toLocalized gives `""` for it', () => {
    expect(toCanonical(c, "/a-propos", "de")).toBe("/about");
    expect(toLocalized(c, "/about", "de")).toBe("");
    expect(toLocalized(c, "/admin", "de")).toBe("/admin");
  });
});

describe("the ONE reselection (B.4): the same sources in the same order, the page kept", () => {
  const c = compiled({ "/about": { de: false } });
  const config = {
    locales: LOCALES,
    defaultLocale: "en",
    localePrefix: "always" as const,
    localeDetection: {
      order: ["cookie" as const, "accept-language" as const],
      redirectOn: "all" as const,
    },
  };
  /** what an adapter does on `t: 1`: `ok` is "the page has a URL there" (`pathIn`) */
  const reselect = (read: Record<string, string>) => {
    const r = resolvePath(c, "/about", "de");
    expect(r?.t).toBe(1);
    const ref = r as { key: string; captures: {} };
    const ok = (l: string) => pathIn(c, ref, l) !== undefined;
    const again = selectLocale(config, "/about", (s) => read[s], undefined, { ok });
    return ok(again.locale) ? again.locale : 404;
  };

  it("the cookie names the disabled locale: the next source, never the disabled one", () => {
    expect(reselect({ cookie: "de", "accept-language": "fr" })).toBe("fr");
    expect(reselect({ cookie: "de" })).toBe("en");
  });

  it("the default switched off too: no candidate, 404", () => {
    const off = compiled({ "/about": { de: false, en: false } });
    const r = resolvePath(off, "/about", "de") as { key: string; captures: {} };
    const ok = (l: string) => pathIn(off, r, l) !== undefined;
    const again = selectLocale(
      config,
      "/about",
      (s) => (s === "cookie" ? "de" : undefined),
      undefined,
      { ok },
    );
    expect(ok(again.locale)).toBe(false);
  });
});

describe('URL functions: `""` / `undefined` / left out for a disabled locale, no warning', () => {
  const c = compiled({
    "/about": { de: false, fr: "/a-propos" },
    "/admin": false,
    "/blog/[slug]": { de: "/artikel/[slug]", fr: false },
  });
  const about = { key: "/about", captures: {} };
  const post = { key: "/blog/[slug]", captures: { slug: "x" } };

  it("pathOf and pathIn", () => {
    expect(pathOf(c, about, "de")).toBeUndefined();
    expect(pathIn(c, about, "de")).toBeUndefined();
    expect(pathIn(c, about, "fr")).toBe("/a-propos");
    expect(pathIn(c, post, "fr")).toBeUndefined();
    expect(pathIn(c, post, "de")).toBe("/artikel/x");
    expect(pathIn(c, { key: "/admin", captures: {} }, "de")).toBe("/admin");
  });

  it('formatUrl and pageUrl: `""` for a disabled locale; a page outside i18n is never prefixed', () => {
    const warn = console.warn;
    const calls: unknown[] = [];
    console.warn = (...args: unknown[]) => calls.push(args);
    try {
      expect(formatUrl(c, AS_NEEDED, "/about?q=1#h", "de")).toBe("");
      expect(formatUrl(c, AS_NEEDED, "/a-propos", "de", { op: 1 })).toBe("");
      expect(formatUrl(c, AS_NEEDED, "/about", "fr")).toBe("/fr/a-propos");
      expect(formatUrl(c, AS_NEEDED, "/admin?x=1", "de")).toBe("/admin?x=1");
      expect(
        formatUrl(c, { ...AS_NEEDED, localePrefix: "always" }, "/admin", "en", { op: 1 }),
      ).toBe("/admin");
      expect(pageUrl(c, AS_NEEDED, about, "de")).toBe("");
      expect(pageUrl(c, AS_NEEDED, post, "de", { op: 2 })).toBe("/de/artikel/x");
      expect(pageUrl(c, AS_NEEDED, { key: "/admin", captures: {} }, "fr")).toBe("/admin");
    } finally {
      console.warn = warn;
    }
    expect(calls).toEqual([]);
  });

  it("alternates: a disabled locale is left out; the page in a disabled locale has none; a page outside i18n has none", () => {
    expect(alternatesOf(c, { ...AS_NEEDED, locales: LOCALES }, about, "en", true)).toEqual({
      canonical: "/about",
      languages: { en: "/about", fr: "/fr/a-propos", "x-default": "/about" },
    });
    expect(alternatesOf(c, { ...AS_NEEDED, locales: LOCALES }, about, "de", true)).toEqual({});
    expect(
      alternatesOf(
        c,
        { ...AS_NEEDED, locales: LOCALES },
        { key: "/admin", captures: {} },
        "en",
        true,
      ),
    ).toEqual({});
    // the same through collectAlternates and the adapter's own urlOf
    expect(
      collectAlternates(
        LOCALES,
        "en",
        "en",
        true,
        (l) => formatUrl(c, AS_NEEDED, "/about", l, { op: 2 }) || undefined,
      ),
    ).toEqual({
      canonical: "/about",
      languages: { en: "/about", fr: "/fr/a-propos", "x-default": "/about" },
    });
  });

  it("resolveHref still names a disabled page (the href is the app's, the locale decides)", () => {
    expect(resolveHref(c, "/a-propos")).toEqual(about);
  });
});
