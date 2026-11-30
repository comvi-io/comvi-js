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

describe.each(["detect", "persist", "devtools"] as const)("%s() in the server build", (name) => {
  it("throws a clear error naming where it belongs", () => {
    expect(() => (server[name] as () => unknown)()).toThrow(
      `[@comvi/next] ${name}() runs in the browser, not in a Server Component: pass it in <I18nClientOptions plugins={[${name}()]}> from a "use client" module`,
    );
  });
});

describe("the default build", () => {
  it("re-exports core's own plugins", () => {
    expect(client.detect).toBe(detect);
    expect(typeof client.persist().name).toBe("string");
  });
});
