import { describe, expect, it } from "vitest";
import {
  findUnknownRoutingOptionKeys,
  normalizeRoutingOptions,
  type RoutingOptions,
} from "../src/index";

const BASE: RoutingOptions = { locales: ["en", "de"], defaultLocale: "en" };

describe("normalizeRoutingOptions", () => {
  it("applies every default", () => {
    expect(normalizeRoutingOptions(BASE)).toEqual({
      locales: ["en", "de"],
      defaultLocale: "en",
      localePrefix: "as-needed",
      localeCookie: { name: "comvi_locale", maxAge: 31536000, secure: true, sameSite: "lax" },
      localeDetection: { order: ["query", "cookie", "accept-language"], redirectOn: "root" },
      pathnames: {},
    });
  });

  it("leaves no key set to undefined", () => {
    const normalized = normalizeRoutingOptions(BASE);
    const values = [
      ...Object.values(normalized),
      ...Object.values(normalized.localeCookie || {}),
      ...Object.values(normalized.localeDetection || {}),
    ];
    expect(values).not.toContain(undefined);
  });

  it("copies arrays rather than sharing them with the input", () => {
    const order: ["cookie"] = ["cookie"];
    const normalized = normalizeRoutingOptions({ ...BASE, localeDetection: { order } });
    expect(normalized.localeDetection && normalized.localeDetection.order).not.toBe(order);
  });
});

describe("findUnknownRoutingOptionKeys", () => {
  it("names the key that replaced an older spelling", () => {
    expect(
      findUnknownRoutingOptionKeys({
        localeDetection: { cookieName: "x", cookieSecure: false } as never,
      }),
    ).toEqual([
      { key: "localeDetection.cookieName", use: "localeCookie.name" },
      { key: "localeDetection.cookieSecure", use: "localeCookie.secure" },
    ]);
  });

  it("reports a key with no replacement, and an unknown order entry", () => {
    expect(
      findUnknownRoutingOptionKeys({
        localeCookie: { path: "/" } as never,
        localeDetection: { order: ["browser"] } as never,
      }),
    ).toEqual([{ key: "localeCookie.path" }, { key: 'localeDetection.order: "browser"' }]);
  });

  it("accepts every key of the schema", () => {
    expect(
      findUnknownRoutingOptionKeys({
        localeCookie: { name: "a", maxAge: 1, secure: true, sameSite: "lax", domain: "d" },
        localeDetection: {
          order: ["query", "cookie", "header", "accept-language"],
          queryParam: "q",
          headerName: "h",
          resolveAcceptLanguage: () => undefined,
        },
      }),
    ).toEqual([]);
  });
});

describe("normalizeRoutingOptions: repeated locales", () => {
  it("collapse to one, the first one winning (2.1)", () => {
    expect(normalizeRoutingOptions({ ...BASE, locales: ["en", "de", "en", "de"] }).locales).toEqual(
      ["en", "de"],
    );
  });
});

describe("the allowed-key lists", () => {
  it("createMiddleware and the Nuxt module each start from defineRouting's keys", async () => {
    const { DEFINE_ROUTING_KEYS, MIDDLEWARE_KEYS, NUXT_ROUTING_KEYS } =
      await import("../src/index");
    for (const key of DEFINE_ROUTING_KEYS) {
      expect(MIDDLEWARE_KEYS).toContain(key);
      // `use` takes imported functions, which do not serialize in nuxt.config (the named difference)
      if (key !== "use") expect(NUXT_ROUTING_KEYS).toContain(key);
    }
    expect(NUXT_ROUTING_KEYS).not.toContain("use");
  });
});
