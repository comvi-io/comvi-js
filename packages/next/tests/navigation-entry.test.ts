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
import { I18nProvider } from "../src/navigation";

const NAMES = [
  "Link",
  "LocaleParams",
  "usePathname",
  "useLocalizedRouter",
  "useSwitchLocalePath",
] as const;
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

describe("the routed <I18nProvider> in a Client Component (default condition)", () => {
  it("development: throws that it is a Server Component, rendered from a layout", () => {
    expect(() => I18nProvider()).toThrow(
      new Error(
        '[@comvi/next] The <I18nProvider> of @comvi/next/navigation is a Server Component: render it from a layout (a Server Component) with getI18n()\'s `i18n` and the `routing`, not from a "use client" module',
      ),
    );
  });
});
