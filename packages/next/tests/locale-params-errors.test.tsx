/**
 * Lot C1-Next fix round item 2: unusable translated values are reported WHERE THEY ARE GIVEN.
 * In development `<LocaleParams>` throws the core's error (and `getAlternates({ params })`
 * throws); in production nothing throws: a locale whose values are unusable has no URL
 * (`switchLocalePath` gives `""`, `getAlternates` leaves it out). A value for a page whose key
 * has no such parameter is `param_unknown`, whether the page is mapped or not. An empty string
 * is an error in development and no URL in production.
 */
import React from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { payloadFor } from "./helpers/payload";

import { RoutedProvider as I18nProvider } from "../src/routing/Boundary";
import { defineRouting, getAlternates } from "../src/index";
import { LocaleParams } from "../src/navigationExtras";
import { switchLocalePath } from "./helpers/table";
import type { RoutingConfig } from "../src/routing/types";

vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useRouter: () => ({}) }));
const nav = vi.hoisted(() => ({ pathname: "/blog/hello" }));

const MAP: RoutingConfig = {
  locales: ["en", "de", "fr"],
  defaultLocale: "en",
  pathnames: { "/blog/[slug]": { de: "/artikel/[slug]" }, "/about": { de: "/ueber-uns" } },
};
const routing = defineRouting(MAP);
const code = (f: () => unknown) => {
  try {
    f();
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return "no error";
};
const CASES = [
  ["/blog/hello", { de: { slug: "" } }, "param_missing"],
  ["/blog/hello", { de: { slug: ".." } }, "param_value"],
  ["/blog/hello", { de: { slug: ["a"] } }, "param_kind"],
  ["/blog/hello", { de: { slugg: "x" } }, "param_unknown"],
  ["/about", { de: { slug: "x" } }, "param_unknown"],
  ["/elsewhere", { de: { slug: "x" } }, "param_unknown"],
] as const;

describe("development: the error where the values are given", () => {
  it.each(CASES)("<LocaleParams> on %s with %j throws %s", (path, value, want) => {
    nav.pathname = path;
    expect(
      code(() =>
        renderToString(
          <I18nProvider payload={payloadFor("en")} routing={MAP}>
            <LocaleParams value={value as never} />
          </I18nProvider>,
        ),
      ),
    ).toBe(want);
  });

  it.each(CASES)("getAlternates on %s with %j throws %s", (path, value, want) => {
    expect(
      code(() => getAlternates(routing, { locale: "en", href: path, params: value as never })),
    ).toBe(want);
  });

  it("X3: a page must be listed; `{}` is enough (same URL in every locale, parameters known)", () => {
    const listed = { ...MAP, pathnames: { ...MAP.pathnames, "/post/[slug]": {} } };
    nav.pathname = "/post/hello";
    expect(
      code(() =>
        renderToString(
          <I18nProvider payload={payloadFor("en")} routing={listed}>
            <LocaleParams value={{ de: { slug: "hallo" } }} />
          </I18nProvider>,
        ),
      ),
    ).toBe("no error");
    expect(
      switchLocalePath(defineRouting(listed), "/post/hello", "en", "de", { de: { slug: "hallo" } }),
    ).toBe("/de/post/hallo");
    // the same page not listed: an error in development, not a silent no-op
    expect(
      code(() =>
        renderToString(
          <I18nProvider payload={payloadFor("en")} routing={MAP}>
            <LocaleParams value={{ de: { slug: "hallo" } }} />
          </I18nProvider>,
        ),
      ),
    ).toBe("param_unknown");
  });

  it("undefined keeps the current value; no error", () => {
    expect(
      getAlternates(routing, {
        locale: "en",
        href: "/blog/hello",
        params: { de: { slug: undefined } },
      }).languages?.de,
    ).toBe("/de/artikel/hello");
  });
});

describe("the switcher never throws: an unusable locale has no URL", () => {
  it.each(CASES)('switchLocalePath on %s with %j: de is "", fr keeps its URL', (path, value) => {
    expect(switchLocalePath(routing, path, "en", "de", value as never)).toBe("");
    expect(switchLocalePath(routing, path, "en", "fr", value as never)).not.toBe("");
  });
});
