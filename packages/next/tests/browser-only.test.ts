// @vitest-environment node
/**
 * The root's server build (`react-server`) has `detect`, `persist` and `devtools` too: a Server
 * Component that calls one gets an error that says where they belong, not a call of
 * `undefined` (lot 0a). The default build's are core's own.
 */
import { describe, expect, it } from "vitest";
import * as server from "../src/index.server";
import * as client from "../src/index";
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
