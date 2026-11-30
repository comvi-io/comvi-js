// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * Where the routing configuration is checked (review items 9 and 13), on the BUILT files a
 * consumer resolves through the exports map, each in its own Node process:
 *
 * - the production middleware (`middleware.js`, the Edge bundle) checks nothing;
 * - the development middleware (`middleware.dev.js`) checks with full sentences;
 * - `defineRouting` on the server (`react-server`) checks in production with short codes,
 *   so a bad config fails `next build`; in development with full sentences;
 * - `defineRouting` in the client build checks in development only.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(here, "../..");

beforeAll(() => {
  for (const file of ["middleware.js", "middleware.dev.js", "index.server.js", "index.js"]) {
    if (!fs.existsSync(path.join(packageRoot, "dist", file))) {
      throw new Error(`dist is missing — build @comvi/next before this test (${file})`);
    }
  }
});

const BAD = { locales: ["en", "de"], defaultLocale: "en", pathname: {} };

/** The message `fn` of the built `file` throws for a config with an unknown key, or "no error". */
async function call(file: string, fn: string): Promise<string> {
  const mod = (await import(path.join(packageRoot, "dist", file))) as Record<
    string,
    (config: unknown) => unknown
  >;
  try {
    mod[fn]!(BAD);
    return "no error";
  } catch (error) {
    return (error as Error).message;
  }
}

describe("routing configuration checks in the built files", () => {
  it("the production middleware checks nothing (the Edge bundle carries no validator)", async () => {
    expect(await call("middleware.js", "createMiddleware")).toBe("no error");
  });

  it("the development middleware checks, with the full sentence", async () => {
    expect(await call("middleware.dev.js", "createMiddleware")).toBe(
      "[@comvi/next] `pathname` is not an option.",
    );
  });

  it("defineRouting on the server checks in production, with the code", async () => {
    expect(await call("index.server.js", "defineRouting")).toBe(
      "[@comvi/next] `pathname` (unknown_key).",
    );
  });

  it("defineRouting on the server in development: the full sentence", async () => {
    expect(await call("index.server.dev.js", "defineRouting")).toBe(
      "[@comvi/next] `pathname` is not an option.",
    );
  });

  it("defineRouting in the production client build checks nothing", async () => {
    expect(await call("index.js", "defineRouting")).toBe("no error");
  });
});
