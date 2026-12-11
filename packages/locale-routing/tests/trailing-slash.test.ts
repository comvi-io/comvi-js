/**
 * Routing contract 5.7, `trailingSlash` (lot D2): stage 5 of design note A.3, in the ONE
 * place every URL is finished (`finishUrl`), so links, redirects, canonical and hreflang
 * agree. Unset is "as written" (lot B/C, byte for byte; the other tables pin it); the
 * matcher stays transparent to one trailing slash.
 */
import { describe, expect, it } from "vitest";
import {
  alternatesOf,
  checkFrameworkSlash,
  checkRoutingOptions,
  compilePathnames,
  DEFINE_ROUTING_KEYS,
  finishUrl,
  formatUrl,
  MIDDLEWARE_KEYS,
  NUXT_ROUTING_KEYS,
  pageUrl,
  resolvePath,
  templateRef,
} from "../src/index";

const AS_NEEDED = {
  defaultLocale: "en",
  localePrefix: "as-needed",
  locales: ["en", "de"],
} as const;
const ON = { ...AS_NEEDED, trailingSlash: true } as const;
const OFF = { ...AS_NEEDED, trailingSlash: false } as const;

describe("the option", () => {
  it("is accepted by defineRouting and createMiddleware as a boolean", () => {
    for (const keys of [DEFINE_ROUTING_KEYS, MIDDLEWARE_KEYS])
      for (const value of [true, false, undefined])
        expect(() =>
          checkRoutingOptions({ trailingSlash: value }, keys, "@comvi/next"),
        ).not.toThrow();
  });

  it("another value is a configuration error with a code", () => {
    let error: (Error & { code?: string }) | undefined;
    try {
      checkRoutingOptions({ trailingSlash: "always" }, MIDDLEWARE_KEYS, "@comvi/next");
    } catch (e) {
      error = e as Error & { code?: string };
    }
    expect(error?.code).toBe("invalid_value");
    expect(error?.message).toBe("[@comvi/next] `trailingSlash` must be one of true, false.");
  });

  it("the Nuxt module has it too, with the same check under its prefix", () => {
    for (const value of [true, false, undefined])
      expect(() =>
        checkRoutingOptions({ trailingSlash: value }, NUXT_ROUTING_KEYS, "@comvi/nuxt", "comvi."),
      ).not.toThrow();
    expect(() =>
      checkRoutingOptions({ trailingSlash: "always" }, NUXT_ROUTING_KEYS, "@comvi/nuxt", "comvi."),
    ).toThrow(
      expect.objectContaining({
        code: "invalid_value",
        message: "[@comvi/nuxt] `comvi.trailingSlash` must be one of true, false.",
      }),
    );
  });
});

describe("finishUrl, stage 5", () => {
  it("true: one slash after the last segment, before the query and the hash", () => {
    expect(finishUrl(ON, "/about", "de")).toBe("/de/about/");
    expect(finishUrl(ON, "/about", "en")).toBe("/about/");
    expect(finishUrl(ON, "/about/", "de")).toBe("/de/about/");
    expect(formatUrl(undefined, ON, "/about?x=1#h", "de")).toBe("/de/about/?x=1#h");
    expect(formatUrl(undefined, ON, "/about/#h", "en")).toBe("/about/#h");
  });

  it("true: the root is /de/ under a prefix and / without one; the root rule is first", () => {
    expect(finishUrl(ON, "/", "de")).toBe("/de/");
    expect(finishUrl(ON, "/", "en")).toBe("/");
    expect(formatUrl(undefined, ON, "/", "de")).toBe("/de/");
    expect(formatUrl(undefined, ON, "", "de")).toBe("/de/");
    expect(formatUrl(undefined, ON, "/?q=1", "de")).toBe("/de/?q=1");
  });

  it("true: no slash after a last segment with a literal dot; %2E is not a dot; the prefix does not count", () => {
    expect(finishUrl(ON, "/v1.2", "de")).toBe("/de/v1.2");
    expect(finishUrl(ON, "/file.txt/", "de")).toBe("/de/file.txt");
    expect(finishUrl(ON, "/v1.2/guide", "de")).toBe("/de/v1.2/guide/");
    expect(finishUrl(ON, "/a%2Eb", "de")).toBe("/de/a%2Eb/");
    expect(finishUrl(ON, "/a%2eb", "en")).toBe("/a%2eb/");
  });

  it("false: no trailing slash, the root included", () => {
    expect(finishUrl(OFF, "/about/", "de")).toBe("/de/about");
    expect(finishUrl(OFF, "/about", "en")).toBe("/about");
    expect(finishUrl(OFF, "/", "de")).toBe("/de");
    expect(finishUrl(OFF, "/", "en")).toBe("/");
    expect(formatUrl(undefined, OFF, "/about/?x=1", "de")).toBe("/de/about?x=1");
  });

  it("unset: as written", () => {
    expect(finishUrl(AS_NEEDED, "/about/", "de")).toBe("/de/about/");
    expect(finishUrl(AS_NEEDED, "/about", "de")).toBe("/de/about");
    expect(finishUrl(AS_NEEDED, "/", "de")).toBe("/de");
  });

  it("applies after the prefix decision of every operation and before the origin", () => {
    expect(finishUrl(ON, "/about", "en", { op: 1 })).toBe("/en/about/");
    expect(finishUrl(ON, "/", "en", { op: 1 })).toBe("/en/");
    expect(finishUrl(ON, "/about", "de", { op: 2, dest: { d: "de", o: "https://b.test" } })).toBe(
      "https://b.test/about/",
    );
    expect(finishUrl({ ...ON, localePrefix: "never" }, "/", "de")).toBe("/");
  });
});

describe("pages of the map: links, canonical and hreflang agree; the matcher is transparent", () => {
  const c = compilePathnames(
    { "/about": { de: "/ueber-uns" }, "/files/[name]": {}, "/admin": false },
    false,
  )!;

  it("pageUrl and formatUrl", () => {
    const about = resolvePath(c, "/about", "en")!;
    expect(pageUrl(c, ON, about, "de")).toBe("/de/ueber-uns/");
    expect(pageUrl(c, OFF, about, "de", { slash: true })).toBe("/de/ueber-uns");
    expect(formatUrl(c, ON, "/about", "de")).toBe("/de/ueber-uns/");
    expect(formatUrl(c, ON, "/admin", "de")).toBe("/admin/");
    // a parameter value with a dot is the last segment: no slash
    expect(pageUrl(c, ON, templateRef(c, "/files/[name]", { name: "a.pdf" }), "de")).toBe(
      "/de/files/a.pdf",
    );
    expect(pageUrl(c, ON, templateRef(c, "/files/[name]", { name: "a" }), "de")).toBe(
      "/de/files/a/",
    );
  });

  it("alternates", () => {
    const about = resolvePath(c, "/about", "en")!;
    expect(alternatesOf(c, ON, about, "de", true)).toEqual({
      canonical: "/de/ueber-uns/",
      languages: { en: "/about/", de: "/de/ueber-uns/", "x-default": "/about/" },
    });
  });

  it("the matcher reads a URL with one trailing slash as the same page", () => {
    expect(resolvePath(c, "/ueber-uns/", "de")).toMatchObject({ t: 0, key: "/about" });
  });
});

describe("checkFrameworkSlash: the framework's own redirect must agree", () => {
  it("nothing to check where ours is unset or the framework's is unknown or equal", () => {
    for (const [ours, framework] of [
      [undefined, false],
      [true, undefined],
      [true, true],
      [false, false],
    ] as const)
      expect(() => checkFrameworkSlash("@comvi/next", ours, framework, "x")).not.toThrow();
  });

  it("N3: the framework's true with ours unset is slash_mismatch, naming what to set", () => {
    expect(() =>
      checkFrameworkSlash("@comvi/next", undefined, true, "next.config `trailingSlash`"),
    ).toThrow(
      "[@comvi/next] `trailingSlash` (unset) differs from the framework's own trailing-slash setting, which redirects every URL that disagrees (next.config `trailingSlash`: true; set `trailingSlash: true` in the routing): set both to the same value.",
    );
  });

  it("a difference either way is slash_mismatch", () => {
    for (const [ours, framework] of [
      [true, false],
      [false, true],
    ] as const)
      expect(() => checkFrameworkSlash("@comvi/next", ours, framework, "x")).toThrow(
        expect.objectContaining({ code: "slash_mismatch" }),
      );
  });
});

describe("N1: a trailingSlash that is not a boolean is unset in production (as written)", () => {
  it.each(["true", 1, null, "yes"])("%j", (value) => {
    const r = { ...AS_NEEDED, trailingSlash: value as never };
    expect(finishUrl(r, "/about", "de")).toBe("/de/about");
    expect(finishUrl(r, "/about/", "de")).toBe("/de/about/");
    expect(finishUrl(r, "/", "de")).toBe("/de");
  });
});
