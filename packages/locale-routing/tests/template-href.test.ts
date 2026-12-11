/**
 * A template href with params (routing contract 5.5, design note A.3 stages 1 and 3) and
 * translated parameter values (5.2): `{ pathname: "/blog/[slug]", params }` names a page by
 * its key; params are DECODED values, encoded once per segment; a locale's values override
 * the current ones by name. The URL goes through the same `pathIn` rule (may be `""`).
 */
import { describe, expect, it } from "vitest";
import {
  alternatesOf,
  compilePathnames,
  encodeCaptures,
  formatUrl,
  localizedRef,
  pageUrl,
  resolvePath,
  templateRef,
  validatePathnames,
  type PathnamesMap,
} from "../src/index";

const LOCALES = ["en", "de", "fr"];
const AS_NEEDED = { defaultLocale: "en", localePrefix: "as-needed" } as const;
const MAP = {
  "/blog/[slug]": { de: "/artikel/[slug]" },
  "/blog/new": { de: "/artikel/neu" },
  "/[section]/[slug]": {},
  "/docs/[...path]": { de: "/doku/[...path]" },
  "/files/[[...path]]": {},
  "/about": { fr: false },
} satisfies PathnamesMap;
validatePathnames(MAP, LOCALES, "@comvi/next", { emptyRest: false });
const c = compilePathnames(MAP, false)!;
const NUXT_MAP = { "/p/[id]/[[tab]]": {}, "/docs/[...path]": {} } satisfies PathnamesMap;
validatePathnames(NUXT_MAP, LOCALES, "@comvi/nuxt", { emptyRest: true });
const nuxt = compilePathnames(NUXT_MAP, true)!;

const thrown = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return error as Error & { code?: string };
  }
  return undefined;
};

describe("encodeCaptures: decoded values, encoded once per segment", () => {
  it("a slash, a percent sign and non-ASCII text, each one segment", () => {
    expect(encodeCaptures(c, "/blog/[slug]", { slug: "a/b" })).toEqual({ slug: "a%2Fb" });
    expect(encodeCaptures(c, "/blog/[slug]", { slug: "100%" })).toEqual({ slug: "100%25" });
    expect(encodeCaptures(c, "/blog/[slug]", { slug: "über" })).toEqual({ slug: "%C3%BCber" });
    // an already-encoded text is a value like any other: its `%` is encoded (never decoded)
    expect(encodeCaptures(c, "/blog/[slug]", { slug: "a%2Fb" })).toEqual({ slug: "a%252Fb" });
  });

  it("a catch-all is a list, each element encoded; an empty optional tail is absent", () => {
    expect(encodeCaptures(c, "/docs/[...path]", { path: ["a b", "c/d"] })).toEqual({
      path: ["a%20b", "c%2Fd"],
    });
    expect(encodeCaptures(c, "/files/[[...path]]", {})).toEqual({});
    expect(encodeCaptures(c, "/files/[[...path]]", { path: [] })).toEqual({});
    // Nuxt: `[...x]` matches zero segments, `[[x]]` is optional; vue-router gives "" and []
    expect(encodeCaptures(nuxt, "/docs/[...path]", { path: [] })).toEqual({});
    expect(encodeCaptures(nuxt, "/p/[id]/[[tab]]", { id: "7", tab: "" })).toEqual({ id: "7" });
    expect(encodeCaptures(nuxt, "/p/[id]/[[tab]]", { id: "7", tab: "x y" })).toEqual({
      id: "7",
      tab: "x%20y",
    });
  });

  it("a missing required parameter throws, naming it", () => {
    const error = thrown(() => encodeCaptures(c, "/[section]/[slug]", { section: "a" }));
    expect(error?.code).toBe("param_missing");
    expect(error?.message).toBe(
      '[@comvi/next] `pathname` "/[section]/[slug]" has no value for the required parameter "slug".',
    );
    expect(thrown(() => encodeCaptures(c, "/blog/[slug]", { slug: "" }))?.code).toBe(
      "param_missing",
    );
    expect(thrown(() => encodeCaptures(c, "/docs/[...path]", { path: [] }))?.code).toBe(
      "param_missing",
    );
    expect(thrown(() => encodeCaptures(nuxt, "/p/[id]/[[tab]]", { tab: "x" }))?.message).toMatch(
      /^\[@comvi\/nuxt\] `pathname` "\/p\/\[id\]\/\[\[tab\]\]" has no value for/,
    );
  });

  it(". and .. (as a value or an element) and an empty element throw", () => {
    for (const params of [{ slug: "." }, { slug: ".." }]) {
      const error = thrown(() => encodeCaptures(c, "/blog/[slug]", params));
      expect(error?.code).toBe("param_value");
      expect(error?.message).toBe(
        `[@comvi/next] \`pathname\` "/blog/[slug]" gives a parameter an empty, "." or ".." segment, which a URL drops or resolves away ("slug": ${JSON.stringify(params.slug)}).`,
      );
    }
    expect(thrown(() => encodeCaptures(c, "/docs/[...path]", { path: ["a", ".."] }))?.code).toBe(
      "param_value",
    );
    expect(thrown(() => encodeCaptures(c, "/docs/[...path]", { path: ["a", ""] }))?.code).toBe(
      "param_value",
    );
  });

  it("a list for a single parameter, a string for a catch-all, a non-string: throws", () => {
    const error = thrown(() => encodeCaptures(c, "/blog/[slug]", { slug: ["a"] }));
    expect(error?.code).toBe("param_kind");
    expect(error?.message).toBe(
      '[@comvi/next] `pathname` "/blog/[slug]" gives a list to a single parameter, a string to a catch-all, or a value that is not a string ("slug").',
    );
    expect(thrown(() => encodeCaptures(c, "/docs/[...path]", { path: "a/b" }))?.code).toBe(
      "param_kind",
    );
    expect(
      thrown(() => encodeCaptures(c, "/blog/[slug]", { slug: 7 as unknown as string }))?.code,
    ).toBe("param_kind");
  });

  it("__proto__-safe: own properties only, a null-prototype result", () => {
    const params = JSON.parse('{"__proto__": {"slug": "evil"}, "section": "a"}');
    expect(thrown(() => encodeCaptures(c, "/[section]/[slug]", params))?.code).toBe(
      "param_missing",
    );
    const inherited = Object.create({ slug: "evil" }) as Record<string, string>;
    expect(thrown(() => encodeCaptures(c, "/blog/[slug]", inherited))?.code).toBe("param_missing");
    expect(Object.getPrototypeOf(encodeCaptures(c, "/blog/[slug]", { slug: "x" }))).toBeNull();
    // names outside the template are ignored
    expect(encodeCaptures(c, "/blog/[slug]", { slug: "x", other: "y" })).toEqual({ slug: "x" });
  });
});

describe("templateRef and pageUrl: the template href", () => {
  it("a bracketed pathname must be a key", () => {
    expect(templateRef(c, "/blog/[slug]", { slug: "a/b" })).toEqual({
      key: "/blog/[slug]",
      captures: { slug: "a%2Fb" },
    });
    const error = thrown(() => templateRef(c, "/post/[slug]", { slug: "x" }));
    expect(error?.code).toBe("href_template");
    expect(error?.message).toBe(
      '[@comvi/next] `pathname` "/post/[slug]" is not a key of `pathnames`: a `pathname` with brackets names a page by its key.',
    );
  });

  it('the URL in each locale goes through pathIn: "" where it has none', () => {
    const ref = templateRef(c, "/blog/[slug]", { slug: "a/b" });
    expect(pageUrl(c, AS_NEEDED, ref, "de")).toBe("/de/artikel/a%2Fb");
    expect(pageUrl(c, AS_NEEDED, ref, "en")).toBe("/blog/a%2Fb");
    // the identity (blog, "new") does not exist: its canonical path is the "new" page's
    expect(pageUrl(c, AS_NEEDED, templateRef(c, "/blog/[slug]", { slug: "new" }), "de")).toBe("");
    // a disabled locale
    expect(pageUrl(c, AS_NEEDED, templateRef(c, "/about", {}), "fr")).toBe("");
    // the round trip: the URL reads back as the same identity
    expect(resolvePath(c, "/artikel/a%2Fb", "de")).toMatchObject({
      t: 0,
      key: "/blog/[slug]",
      captures: { slug: "a%2Fb" },
    });
  });
});

describe("translated parameter values (5.2)", () => {
  const VALUES = { de: { slug: "hallo" }, fr: { slug: "bonjour", section: "s" } };
  const ref = templateRef(c, "/[section]/[slug]", { section: "news", slug: "hello" });

  it("merged by name: a parameter the locale does not give keeps the current value", () => {
    expect(localizedRef(c, ref, VALUES, "de")).toEqual({
      key: "/[section]/[slug]",
      captures: { section: "news", slug: "hallo" },
    });
    expect(localizedRef(c, ref, VALUES, "fr").captures).toEqual({ section: "s", slug: "bonjour" });
    expect(localizedRef(c, ref, VALUES, "en")).toEqual(ref);
    expect(localizedRef(c, ref, undefined, "de")).toEqual(ref);
  });

  it("the override is a decoded value, encoded once; its errors are those of B", () => {
    expect(localizedRef(c, ref, { de: { slug: "a/ü" } }, "de").captures).toEqual({
      section: "news",
      slug: "a%2F%C3%BC",
    });
    expect(thrown(() => localizedRef(c, ref, { de: { slug: ".." } }, "de"))?.code).toBe(
      "param_value",
    );
    expect(thrown(() => localizedRef(c, ref, { de: { slug: "" } }, "de"))?.code).toBe(
      "param_missing",
    );
    expect(thrown(() => localizedRef(c, ref, { de: { slug: ["x"] } }, "de"))?.code).toBe(
      "param_kind",
    );
    // own properties only: a locale named like an Object member, an inherited record
    expect(localizedRef(c, ref, VALUES, "constructor")).toEqual(ref);
    expect(localizedRef(c, ref, Object.create({ de: { slug: "evil" } }), "de")).toEqual(ref);
    // an own `__proto__` from JSON is a name the key does not have: an error, never a pollution
    expect(
      thrown(() => localizedRef(c, ref, { de: JSON.parse('{"__proto__": {"x": 1}}') }, "de"))?.code,
    ).toBe("param_unknown");
  });

  it("pageUrl, formatUrl and alternatesOf take the same map", () => {
    const post = templateRef(c, "/blog/[slug]", { slug: "hello" });
    const values = { de: { slug: "hallo" } };
    expect(pageUrl(c, AS_NEEDED, post, "de", { values })).toBe("/de/artikel/hallo");
    expect(pageUrl(c, AS_NEEDED, post, "en", { values })).toBe("/blog/hello");
    expect(formatUrl(c, AS_NEEDED, "/blog/hello?x=1", "de", { values })).toBe(
      "/de/artikel/hallo?x=1",
    );
    expect(alternatesOf(c, { ...AS_NEEDED, locales: LOCALES }, post, "de", true, values)).toEqual({
      canonical: "/de/artikel/hallo",
      languages: {
        en: "/blog/hello",
        de: "/de/artikel/hallo",
        fr: "/fr/blog/hello",
        "x-default": "/blog/hello",
      },
    });
    // a translated value that names another page has no URL there: left out, never that page
    expect(pageUrl(c, AS_NEEDED, post, "de", { values: { de: { slug: "new" } } })).toBe("");
  });

  it("the middleware knows no values: an untranslated slug in German is the page, no redirect", () => {
    expect(resolvePath(c, "/artikel/hello", "de")).toMatchObject({
      t: 0,
      key: "/blog/[slug]",
      captures: { slug: "hello" },
      via: 1,
    });
  });
});
