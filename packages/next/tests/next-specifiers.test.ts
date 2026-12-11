// @vitest-environment node
/**
 * Lot D2 fix round B1/S1: how `@comvi/next` names Next's own modules, walked over the source
 * (no list of files):
 *
 * - no deep `next/dist/…` import anywhere: internal paths are not Next's API;
 * - a module a DEFAULT build (the root's, `/navigation`'s) reaches (a Client Component's graph, which plain Node loads:
 *   `check:node-entries`) names `next/navigation`, `next/link`, `next/headers` fully specified
 *   (`.js`): `next` has no `exports` map, so plain Node ESM resolves only those;
 * - a module ONLY a `react-server` build reaches (`createGetI18n`, `createRedirect`) names them
 *   bare: Next aliases the bare `next/navigation` to its server-layer module in Route Handlers
 *   and metadata routes; `next/navigation.js` bypasses the alias and pulls the client router's
 *   contexts, which fails `next build` there under Turbopack (Next 16.4.5; 15.5.29 --turbopack).
 * `next` and `next/server` (no file extension needed: the middleware build) are allowed as is.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "../src");
const SPEC = /(?:from|import)\s*\(?\s*["']([^"']+)["']/g;

/** The module specifiers of a file, comments (and the examples in them) left out. */
const specifiers = (file: string) =>
  [
    ...fs
      .readFileSync(file, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
      .matchAll(SPEC),
  ].map((m) => m[1]!);

const resolveLocal = (from: string, spec: string) => {
  const base = path.resolve(path.dirname(from), spec);
  for (const ext of ["", ".ts", ".tsx", "/index.ts"])
    if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) return base + ext;
  throw new Error(`unresolved ${spec} from ${from}`);
};

/** Every source module an entry reaches through relative imports. */
const reach = (entry: string) => {
  const seen = new Set<string>();
  const walk = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const s of specifiers(file)) if (s.startsWith(".")) walk(resolveLocal(file, s));
  };
  walk(path.join(SRC, entry));
  return seen;
};

const all = fs
  .readdirSync(SRC, { recursive: true })
  .map((f) => path.join(SRC, String(f)))
  .filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".d.ts"));
const plainNode = new Set([
  ...reach("index.ts"),
  ...reach("navigation.ts"),
  ...reach("middleware.ts"),
  ...reach("proxy.ts"),
]);
const serverOnly = [...reach("index.server.ts"), ...reach("navigation.server.ts")].filter(
  (f) => !plainNode.has(f),
);
const nextSpecs = (files: Iterable<string>) =>
  [...files].flatMap((f) =>
    specifiers(f)
      .filter((s) => s === "next" || s.startsWith("next/"))
      .map((s) => `${path.relative(SRC, f)}: ${s}`),
  );

describe("Next specifiers in @comvi/next's source", () => {
  it("the walk sees both kinds of module", () => {
    expect(serverOnly.map((f) => path.relative(SRC, f))).toContain("server/getI18n.ts");
    expect(serverOnly.map((f) => path.relative(SRC, f))).toContain("routing/redirect.ts");
    expect([...plainNode].map((f) => path.relative(SRC, f))).toContain("routing/hooks.ts");
  });

  it("no deep next/dist import anywhere", () => {
    expect(nextSpecs(all).filter((s) => s.includes(" next/dist/"))).toEqual([]);
  });

  it("server-only modules name next/navigation and next/headers bare", () => {
    expect(
      nextSpecs(serverOnly).filter((s) => /: next\/(navigation|headers|link)\.js$/.test(s)),
    ).toEqual([]);
  });

  it("plain-Node-loadable modules name them fully specified", () => {
    expect(
      nextSpecs(plainNode).filter((s) => /: next\/(navigation|headers|link)$/.test(s)),
    ).toEqual([]);
  });
});
