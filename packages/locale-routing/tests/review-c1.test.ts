/**
 * Review round of lot C1-core (2026-12-01): the items that become permanent at 1.0, each
 * pinned here (S1–S4, N1–N9 of the review).
 */
import { describe, expect, it } from "vitest";
import {
  alternatesOf,
  collectAlternates,
  compilePathnames,
  encodeCaptures,
  formatUrl,
  localizedRef,
  templateRef,
  pageUrl,
  resolvePath,
  toCanonical,
  validatePathnames,
  type PathnamesMap,
} from "../src/index";
import { toLocalized } from "./helpers/test-only";

const LOCALES = ["en", "de", "fr"];
const AS_NEEDED = { defaultLocale: "en", localePrefix: "as-needed" } as const;
const compiled = (map: PathnamesMap, emptyRest = false) => {
  validatePathnames(map, LOCALES, "@comvi/next", { emptyRest });
  return compilePathnames(map, emptyRest)!;
};

describe("S1: a named switch on a page outside i18n is inert", () => {
  const c = compiled({ "/admin": false, "/about": { de: "/ueber" } });
  const admin = { key: "/admin", captures: {} };

  it('op 1 gives "" in every locale; op 0 keeps the unprefixed key path', () => {
    for (const l of LOCALES) {
      expect(pageUrl(c, AS_NEEDED, admin, l, { op: 1 })).toBe("");
      expect(formatUrl(c, AS_NEEDED, "/admin?x=1", l, { op: 1 })).toBe("");
      expect(pageUrl(c, AS_NEEDED, admin, l)).toBe("/admin");
      expect(formatUrl(c, AS_NEEDED, "/admin?x=1", l)).toBe("/admin?x=1");
    }
  });
});

describe("S3: one answer for the alternates of a page outside i18n, whichever way they are built", () => {
  const c = compiled({ "/admin": false, "/about": { de: "/ueber" } });
  const routing = { ...AS_NEEDED, locales: LOCALES };

  it("collectAlternates over formatUrl(op 2) is alternatesOf: {}", () => {
    const viaFormat = collectAlternates(
      LOCALES,
      "en",
      "en",
      true,
      (l) => formatUrl(c, AS_NEEDED, "/admin", l, { op: 2 }) || undefined,
    );
    expect(viaFormat).toEqual({});
    expect(alternatesOf(c, routing, { key: "/admin", captures: {} }, "en", true)).toEqual({});
    expect(pageUrl(c, AS_NEEDED, { key: "/admin", captures: {} }, "de", { op: 2 })).toBe("");
    // a localized page: the two ways agree too
    expect(
      collectAlternates(
        LOCALES,
        "en",
        "de",
        true,
        (l) => formatUrl(c, AS_NEEDED, "/about", l, { op: 2 }) || undefined,
      ),
    ).toEqual(alternatesOf(c, routing, { key: "/about", captures: {} }, "de", true));
  });
});

describe("S2: a URL read back as a locale prefix does not exist", () => {
  const map = { "/[section]/[slug]": {}, "/blog/[slug]": { de: "/artikel/[slug]" } };
  const c = compiled(map);
  const R = { ...AS_NEEDED, locales: LOCALES };
  const ref = (section: string) => templateRef(c, "/[section]/[slug]", { section, slug: "x" });

  it('unprefixed (the default under as-needed): a first segment that is a locale code, any case, is ""', () => {
    expect(pageUrl(c, R, ref("de"), "en")).toBe("");
    expect(pageUrl(c, R, ref("DE"), "en")).toBe("");
    expect(pageUrl(c, R, ref("Fr"), "en")).toBe("");
    expect(pageUrl(c, R, ref("news"), "en")).toBe("/news/x");
    // prefixed: the prefix is read first, the code is the page's parameter
    expect(pageUrl(c, R, ref("de"), "de")).toBe("/de/de/x");
    // a named switch too: its prefix is dropped by the middleware, which then reads `de`
    // (review R2b S1)
    expect(pageUrl(c, R, ref("de"), "en", { op: 1 })).toBe("");
    // left out of alternates
    expect(alternatesOf(c, R, ref("de"), "de", true).languages).toEqual({
      de: "/de/de/x",
      fr: "/fr/de/x",
    });
  });

  it("under never every URL is unprefixed, a named switch too", () => {
    const never = { ...R, localePrefix: "never" as const };
    expect(pageUrl(c, never, ref("de"), "de")).toBe("");
    expect(pageUrl(c, never, ref("de"), "de", { op: 1 })).toBe("");
    expect(pageUrl(c, never, ref("x"), "de")).toBe("/x/x");
  });

  it("through translated values too", () => {
    expect(pageUrl(c, R, ref("news"), "en", { values: { en: { section: "de" } } })).toBe("");
    expect(formatUrl(c, R, "/news/x", "en", { values: { en: { section: "de" } } })).toBe("");
  });

  it("a page outside i18n whose URL starts with a locale code in another case", () => {
    const out = compiled({ "/Den/[x]": false });
    expect(pageUrl(out, R, { key: "/Den/[x]", captures: { x: "a" } }, "de")).toBe("/Den/a");
  });

  it("a concrete string href stays the named limit (B1r): written as it is", () => {
    expect(formatUrl(c, R, "/de/x", "en")).toBe("/de/x");
  });

  it("without `locales` in the routing the rule cannot apply (callers before this round)", () => {
    expect(pageUrl(c, AS_NEEDED, ref("de"), "en")).toBe("/de/x");
  });
});

const thrown = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return error as Error & { code?: string };
  }
  return undefined;
};

describe("S4, N5: what encodeCaptures cannot encode is a param error, never a TypeError or URIError", () => {
  const c = compiled({ "/docs/[...path]": {}, "/blog/[slug]": {} });

  it("a sparse list: the hole is an empty element (param_value), never /docs//a", () => {
    // eslint-disable-next-line no-sparse-arrays
    const error = thrown(() => encodeCaptures(c, "/docs/[...path]", { path: [, "a"] as string[] }));
    expect(error?.code).toBe("param_value");
  });

  it("a lone surrogate: param_value naming the key and the parameter", () => {
    const error = thrown(() => encodeCaptures(c, "/blog/[slug]", { slug: "a\uD800" }));
    expect(error?.code).toBe("param_value");
    expect(error?.message).toMatch(
      /^\[@comvi\/next\] `pathname` "\/blog\/\[slug\]" .*\("slug": "a\\ud800"\)\.$/,
    );
    expect(
      thrown(() => encodeCaptures(c, "/docs/[...path]", { path: ["a", "\uDC00"] }))?.code,
    ).toBe("param_value");
  });

  it("no params at all: param_missing for the first required parameter", () => {
    expect(thrown(() => encodeCaptures(c, "/blog/[slug]", undefined as never))?.code).toBe(
      "param_missing",
    );
    expect(thrown(() => templateRef(c, "/blog/[slug]", undefined as never))?.code).toBe(
      "param_missing",
    );
    expect(thrown(() => templateRef(c, "/blog/[slug]", null as never))?.code).toBe("param_missing");
  });
});

describe("N3, N4: translated values name only the page's parameters; undefined keeps the value", () => {
  const c = compiled({ "/blog/[slug]": { de: "/artikel/[slug]" }, "/about": {} });
  const post = templateRef(c, "/blog/[slug]", { slug: "hello" });

  it("a name the key does not have is param_unknown, naming the key and its parameters", () => {
    const error = thrown(() => localizedRef(c, post, { de: { slag: "hallo" } }, "de"));
    expect(error?.code).toBe("param_unknown");
    expect(error?.message).toBe(
      '[@comvi/next] `pathname` "/blog/[slug]" translates a parameter its key does not have ("slag"; its parameters: "slug").',
    );
    expect(
      thrown(() => localizedRef(c, { key: "/about", captures: {} }, { de: { x: "y" } }, "de"))
        ?.message,
    ).toMatch(/\("x"; its parameters: none\)\.$/);
    // only the locale asked for is read
    expect(localizedRef(c, post, { de: { slag: "hallo" } }, "en")).toEqual(post);
  });

  it("template params keep ignoring names the key does not have (useParams() carries locale)", () => {
    expect(templateRef(c, "/blog/[slug]", { slug: "x", locale: "de" }).captures).toEqual({
      slug: "x",
    });
  });

  it("undefined in a locale's record keeps the current value", () => {
    expect(localizedRef(c, post, { de: { slug: undefined } }, "de")).toEqual(post);
  });
});

describe("N9: no helper bypasses the identity rule", () => {
  const c = compiled({
    "/blog/[slug]": { de: "/artikel/[slug]" },
    "/blog/new": { de: "/artikel/neu" },
    "/about": { de: false },
  });

  it("toLocalized goes through pathIn: \"\" where the page's URL is another page's", () => {
    expect(toLocalized(c, "/blog/neu", "de")).toBe("");
    expect(toLocalized(c, "/blog/x/", "de")).toBe("/artikel/x/");
  });

  it("toCanonical of a page switched off in the locale is its canonical path (usePathname)", () => {
    expect(resolvePath(c, "/about", "de")?.t).toBe(1);
    expect(toCanonical(c, "/about", "de")).toBe("/about");
  });

  it("t 2 at another URL through the public-winner hop", () => {
    const hop = compiled({ "/c/b/b": false, "/b/c/[z]": { en: "/c/b/[z]" } });
    expect(resolvePath(hop, "/b/c/b", "en")).toEqual({ t: 2, key: "/c/b/b", captures: {} });
  });
});

describe("N8: a whole section outside i18n", () => {
  it('"/admin/[...path]": false — /admin/%ZZ and /Admin/x are unmapped (they go through i18n)', () => {
    const c = compiled({ "/admin/[...path]": false });
    expect(resolvePath(c, "/admin/users", "en")).toMatchObject({ t: 2 });
    expect(resolvePath(c, "/admin/%ZZ", "en")).toBeUndefined();
    expect(resolvePath(c, "/Admin/x", "en")).toBeUndefined();
  });

  it("Next: /admin itself is not covered by [...path] (one or more), [[...path]] covers it", () => {
    expect(resolvePath(compiled({ "/admin/[...path]": false }), "/admin", "en")).toBeUndefined();
    expect(resolvePath(compiled({ "/admin/[[...path]]": false }), "/admin", "en")).toMatchObject({
      t: 2,
    });
  });

  it("Nuxt: [...path] matches zero segments, so /admin is covered", () => {
    expect(
      resolvePath(compiled({ "/admin/[...path]": false }, true), "/admin", "en"),
    ).toMatchObject({ t: 2, key: "/admin/[...path]" });
  });
});
