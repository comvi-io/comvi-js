// @vitest-environment node
/**
 * `@comvi/next/navigation` is where the routing-aware client APIs live; the root keeps none.
 * Development (this project, `__DEV__` true): the root's tombstones throw where to import from,
 * and the default-condition routed `<I18nProvider>` throws (it is a Server Component). The
 * production builds have no tombstone (tests/dist/root-exports.dist.test.ts) and the provider
 * throws its code (tests/prod/navigation-entry.test.ts).
 */
import { describe, expect, it } from "vitest";
import * as client from "../src/index";
import * as server from "../src/index.server";
import * as navigation from "../src/navigation";
import * as navigationServer from "../src/navigation.server";
import * as extras from "../src/navigationExtras";

const { I18nProvider } = navigation;

const NAMES = ["Link", "usePathname", "useLocalizedRouter", "useSwitchLocalePath"] as const;
const ROOTS = NAMES.flatMap(
  (name) =>
    [
      ["@comvi/next", name, client],
      ["@comvi/next (react-server)", name, server],
    ] as const,
);

describe("the root's development tombstones", () => {
  it.each(ROOTS)("%s %s throws: import it from @comvi/next/navigation", (_root, name, build) => {
    const tombstone = (build as unknown as Record<string, () => unknown>)[name]!;

    expect(() => tombstone()).toThrow(
      new Error(
        `[@comvi/next] \`${name}\` is exported by @comvi/next/navigation, not by @comvi/next: \`import { ${name} } from "@comvi/next/navigation"\` (the routed <I18nProvider> comes from there too)`,
      ),
    );
  });
});

describe("the root's development tombstones of the opt-ins", () => {
  it.each(
    (["LocaleParams", "MapCookieRule"] as const).flatMap(
      (name) =>
        [
          ["@comvi/next", name, client],
          ["@comvi/next (react-server)", name, server],
        ] as const,
    ),
  )("%s %s throws: import it from @comvi/next/navigation/extras", (_root, name, build) => {
    const tombstone = (build as unknown as Record<string, () => unknown>)[name]!;

    expect(tombstone).toBeTypeOf("function");
    expect(() => tombstone()).toThrow(
      new Error(
        `[@comvi/next] \`${name}\` is exported by @comvi/next/navigation/extras, not by @comvi/next: \`import { ${name} } from "@comvi/next/navigation/extras"\``,
      ),
    );
  });
});

/**
 * The opt-ins are `@comvi/next/navigation/extras`'s: `@comvi/next/navigation` re-exports none of
 * them (a webpack build follows every re-export of its server barrel), and in development each
 * name there throws where it lives.
 */
const OPT_INS = ["MapCookieRule", "LocaleParams"] as const;
const NAVIGATIONS = OPT_INS.flatMap(
  (name) =>
    [
      ["@comvi/next/navigation", name, navigation],
      ["@comvi/next/navigation (react-server)", name, navigationServer],
    ] as const,
);

describe("@comvi/next/navigation's development tombstones of the opt-ins", () => {
  it.each(NAVIGATIONS)(
    "%s %s throws: import it from @comvi/next/navigation/extras",
    (_entry, name, build) => {
      const tombstone = (build as unknown as Record<string, () => unknown>)[name]!;

      expect(() => tombstone()).toThrow(
        new Error(
          `[@comvi/next] \`${name}\` is exported by @comvi/next/navigation/extras, not by @comvi/next/navigation: \`import { ${name} } from "@comvi/next/navigation/extras"\``,
        ),
      );
    },
  );

  it.each(OPT_INS)("@comvi/next/navigation/extras exports the component %s", (name) => {
    const component = (extras as Record<string, unknown>)[name];

    expect(component).toBeTypeOf("function");
    expect(component).not.toBe((navigation as Record<string, unknown>)[name]);
  });
});

describe("`CanonicalPath` is gone (the routed provider replaces the URL itself)", () => {
  it.each([
    ["@comvi/next", client],
    ["@comvi/next (react-server)", server],
    ["@comvi/next/navigation", navigation],
    ["@comvi/next/navigation (react-server)", navigationServer],
    ["@comvi/next/navigation/extras", extras],
  ] as const)("%s has no such export, not even a tombstone", (_entry, build) => {
    expect(Object.keys(build)).not.toContain("CanonicalPath");
  });
});

describe("the routed <I18nProvider> in a Client Component (default condition)", () => {
  it("development: throws that it is a Server Component, rendered from a layout", () => {
    expect(() => I18nProvider()).toThrow(
      new Error(
        '[@comvi/next] The <I18nProvider> of @comvi/next/navigation is a Server Component: render it from a layout (a Server Component) with getI18n()\'s `i18n` and the `routing`, not from a "use client" module',
      ),
    );
  });
});
