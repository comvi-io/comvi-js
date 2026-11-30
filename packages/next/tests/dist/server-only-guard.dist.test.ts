import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * The server helper (`dist/server/getI18n.js`, reached only through the root's
 * server build, the `react-server` condition of `@comvi/next`) carries its own
 * `server-only` guard, so apps do not install the marker or import it themselves. The unit tests alias the marker
 * to its empty module (vitest is not a react-server graph), so the claim
 * "the guard ships" can only be checked on the BUILT entries: rolldown must
 * keep the bare import, external, in both artifact families.
 *
 * What the guard DOES is Next's business. A Client Component that imports
 * `@comvi/next` resolves the root's default build, which has no server helper
 * at all (the build fails on the missing export); the guard stays for a graph
 * that resolves `react-server` outside a Server Component. The guard is in the
 * helper's module, not in the root's barrel: a guard there needed the barrel in
 * `sideEffects`, and Turbopack then kept every module the barrel re-exports, so
 * the server helper and `next/headers` were in a Next 16 `proxy.ts` that imports
 * only `defineRouting`. The package is `sideEffects: false`: a bundler drops the
 * helper where `createGetI18n` is unused, and keeps its bare import where it is
 * used (seen in Next 15 webpack and Next 16 Turbopack builds, lot 0c).
 *
 * `middleware.js` deliberately has no guard: it runs in Next's middleware
 * layer, never in a client graph, and the marker would make the plain-node
 * unit tests apps write for their middleware throw.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(here, "../..");
const entries = ["server/getI18n.js", "server/getI18n.dev.js"].map((file) =>
  path.join(packageRoot, "dist", file),
);

beforeAll(() => {
  for (const file of entries) {
    if (!fs.existsSync(file)) {
      throw new Error(`dist is missing — build @comvi/next before this test (${file})`);
    }
  }
});

describe.each(entries)("%s", (entry) => {
  it("keeps `server-only` as a bare, external side-effect import", () => {
    expect(fs.readFileSync(entry, "utf8")).toMatch(/^import "server-only";$/m);
  });
});

describe("package.json", () => {
  it("is `sideEffects: false`: no barrel of it keeps a module it re-exports", () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(packageRoot, "package.json"), "utf8"));
    expect(manifest.sideEffects).toBe(false);
  });
});

describe("the other entries", () => {
  it.each([
    "index.js",
    "index.dev.js",
    "index.server.js",
    "index.server.dev.js",
    "middleware.js",
    "proxy.js",
  ])(
    "%s does not import the guard",
    (file) => {
      const code = fs.readFileSync(path.join(packageRoot, "dist", file), "utf8");
      expect(code).not.toMatch(/^import "server-only";$/m);
    },
  );
});
