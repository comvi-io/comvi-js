/**
 * Review R4 F2/F3, R5 F-NUXT-2/3, R-security: `useLocaleHead()` takes its origin from `origin`
 * (the name `alternateLinks` uses), else from `comvi.alternateLinks.origin`, never from the
 * request's host; `baseUrl` is rejected naming `origin`. The configured locales for a switcher
 * come from `useLocales()`; `useRouteConfig` is no auto-import.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  mockRuntimeConfig,
  resetMocks,
  setMockRequestHeaders,
  setMockRoute,
} from "./mocks/nuxt-app";
import { useLocaleHead } from "../src/runtime/composables/useLocaleHead";
import { useLocales } from "../src/runtime/composables/useLocales";
import { useState } from "#app";

beforeEach(() => {
  resetMocks();
  setMockRoute({ path: "/de/about", fullPath: "/de/about" });
  useState<string>("i18n-locale", () => "de");
  mockRuntimeConfig.public.comvi.locales = ["en", "de"];
});

const links = (head: unknown) =>
  ((head as { link?: Record<string, string>[] }).link ?? []).map((l) => l.href);

describe("useLocaleHead's origin", () => {
  it("{ origin } gives canonical and hreflang", () => {
    expect(links(useLocaleHead({ origin: "https://example.com" }).value)).toContain(
      "https://example.com/de/about",
    );
  });

  it("without an origin it reads comvi.alternateLinks.origin, never the request's host", () => {
    setMockRequestHeaders({ host: "evil.test" });
    (mockRuntimeConfig.public.comvi as { origin?: string }).origin = "https://example.com";
    const hrefs = links(useLocaleHead().value);
    expect(hrefs).toContain("https://example.com/de/about");
    expect(hrefs.join()).not.toContain("evil.test");
  });

  it("no origin at all: no canonical, no hreflang, and a development warning saying how", () => {
    vi.stubGlobal("__COMVI_TEST_DEV__", true);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(links(useLocaleHead().value)).toEqual([]);
    expect(String(warn.mock.calls[0]?.[0])).toContain("useLocaleHead({ origin })");
    vi.unstubAllGlobals();
    warn.mockRestore();
  });

  it("baseUrl is not an option: an error that names origin", () => {
    expect(() => useLocaleHead({ baseUrl: "https://example.com" } as never)).toThrow(
      "[@comvi/nuxt] useLocaleHead({ baseUrl }) is not an option: use `origin`.",
    );
  });
});

describe("the configured locales for a switcher", () => {
  it("useLocales() lists each locale object in the configured order", () => {
    mockRuntimeConfig.public.comvi.localeObjects = {
      en: { code: "en", name: "English" },
      de: { code: "de", name: "Deutsch", language: "de-DE" },
    };
    expect(useLocales()).toEqual([
      { code: "en", name: "English" },
      { code: "de", name: "Deutsch", language: "de-DE" },
    ]);
  });

  it("useLocales() hands out frozen copies: no request can change another's locale objects", () => {
    mockRuntimeConfig.public.comvi.localeObjects = { en: { code: "en", name: "English" } };
    const list = useLocales();
    // the configured locales and the entry mutated below, before any freeze check
    expect(list.map((l) => l.code)).toEqual(["en", "de"]);
    expect(list[0]).toEqual({ code: "en", name: "English" });
    expect(Object.isFrozen(list)).toBe(true);
    expect(list.every((l) => Object.isFrozen(l))).toBe(true);
    expect(() => {
      (list[0] as { name?: string }).name = "Changed";
    }).toThrow(TypeError);
    expect(mockRuntimeConfig.public.comvi.localeObjects.en.name).toBe("English");
  });

  it("the module auto-imports useLocales, and no useRouteConfig", () => {
    const source = readFileSync(join(__dirname, "../src/module.ts"), "utf8");
    expect(source).toMatch(/name: "useLocales"/);
    expect(source).not.toMatch(/useRouteConfig/);
  });
});

describe("useLocaleHead's origin: the build check's rule, the value never printed", () => {
  it.each([
    "https://site.test:abc",
    "https://site.test:443",
    "https://user:sample-password@site.test",
    "https://site.test/shop",
  ])("%s is refused without echoing it", (origin) => {
    let message = "";
    try {
      useLocaleHead({ origin });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("useLocaleHead({ origin }) must be an http(s) origin");
    expect(message).not.toContain("site.test");
    expect(message).not.toContain("sample-password");
  });
});

describe("useLocales() shares no mutable state between requests", () => {
  it("only the documented fields (code, name, language, dir), so nothing nested is shared", () => {
    mockRuntimeConfig.public.comvi.localeObjects = {
      en: { code: "en", name: "English", meta: { label: "English" } } as never,
      de: { code: "de", name: "Deutsch", language: "de-DE", dir: "ltr" },
    };
    const list = useLocales();
    expect(list.map((l) => l.code)).toEqual(["en", "de"]);
    expect(list[0]).toEqual({ code: "en", name: "English" });
    expect(list[1]).toEqual({ code: "de", name: "Deutsch", language: "de-DE", dir: "ltr" });
    expect(useLocales()[0]).not.toHaveProperty("meta");
  });
});
