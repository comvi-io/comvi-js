// @vitest-environment node
/**
 * The root's server build (`react-server`) has `detect`, `persist` and `devtools` too: a Server
 * Component that calls one gets an error that says where they belong, not a call of
 * `undefined` (lot 0a). The default build's are core's own.
 */
import { describe, expect, it } from "vitest";
import * as server from "../src/index.server";
import * as client from "../src/index";
import * as navServer from "../src/navigation.server";
import { detect } from "@comvi/core/plugins";

// The call each message shows must compile as written.
describe.each([
  ["persist", "persist()"],
  ["devtools", "devtools()"],
] as const)("%s() in the server build", (name, call) => {
  it("throws a clear error naming where it belongs, with a call that compiles", () => {
    expect(() => (server[name] as () => unknown)()).toThrow(
      `[@comvi/next] ${name}() runs in the browser, not in a Server Component: pass it in <I18nClientOptions plugins={[${call}]}> from a "use client" module`,
    );
  });
});

it("detect() in the server build says Next.js detects the locale in middleware (lot 0d)", () => {
  expect(() => (server.detect as () => unknown)()).toThrow(
    '[@comvi/next] detect() is not supported in Next.js: the locale is the URL\'s, detected in middleware (`createMiddleware({ ...routing, localeDetection })`). persist() and devtools() go in <I18nClientOptions plugins> from a "use client" module',
  );
});

it("the calls the messages show type-check", () => {
  const locales = ["en"];
  expect([client.detect({ locales }), client.persist(), client.devtools()]).toHaveLength(3);
});

describe("the default build", () => {
  it("re-exports core's own plugins", () => {
    expect(client.detect).toBe(detect);
    expect(typeof client.persist().name).toBe("string");
  });
});

describe("the client-only names in the server build (release review R, B8)", () => {
  // A hook imported into a Server Component: Turbopack said "Did you mean to import
  // createI18n?", webpack "(0, d.useI18n) is not a function". The server build has every
  // client-only name as a stub that says what to do.
  // useI18n, useLocale and <T> work in a Server Component now (server-hooks.test.tsx).
  it("useFormat throws: a Client Component hook, with the fix", () => {
    expect(() => server.useFormat()).toThrow(
      '[@comvi/next] `useFormat` is a Client Component hook: add "use client" at the top of this file, or read with getI18n() in a Server Component',
    );
  });

  it.each(["useLocalizedRouter", "usePathname", "useSwitchLocalePath"] as const)(
    "@comvi/next/navigation's %s throws in the server build: a Client Component hook, with the fix",
    (name) => {
      expect(() => (navServer as unknown as Record<string, () => unknown>)[name]()).toThrow(
        `[@comvi/next] \`${name}\` is a Client Component hook: add "use client" at the top of this file, or read with getI18n() in a Server Component`,
      );
    },
  );

  it("the server build exports every name the default build does but createGetI18n's opposite", () => {
    const missing = Object.keys(client).filter((n) => !(n in server));
    expect(missing).toEqual([]);
  });
});
