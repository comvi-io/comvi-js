// @vitest-environment node
/**
 * Lot D2: every configuration the README shows in "Trailing slash", "Redirect status" and
 * "Redirects on the server" goes through the validator: `defineRouting({...})` through the
 * development check, `createMiddleware({...})` through the middleware's. The sections'
 * code blocks are walked, not a hand list.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defineRouting } from "../src/routing/defineRouting";
import { createMiddleware } from "../src/middleware/createMiddleware";

const readme = fs.readFileSync(path.resolve(__dirname, "../REFERENCE.md"), "utf8");
const SECTIONS = ["## Trailing slash", "## Redirect status", "## Redirects on the server"];
const section = (title: string) => {
  const at = readme.indexOf(title);
  return at < 0 ? "" : readme.slice(at, readme.indexOf("\n## ", at + 3));
};
const blocks = SECTIONS.flatMap((t) =>
  [...section(t).matchAll(/```tsx?[^\n]*\n([\s\S]*?)```/g)].map((m) => m[1]!),
);
/** The object literal a block passes to `call(`, spreads of `routing` dropped. */
const literals = (call: string) =>
  blocks
    .filter((b) => b.includes(call + "({"))
    .map((b) => b.slice(b.indexOf(call + "(") + call.length + 1, b.lastIndexOf(");")))
    .map((src) => src.replace(/\.\.\.routing,?/, ""));

describe("REFERENCE.md: lot D2 sections", () => {
  it("the sections exist and have configurations to walk", () => {
    for (const t of SECTIONS) expect(readme).toContain(t);
    expect(literals("defineRouting").length + literals("createMiddleware").length).toBeGreaterThan(
      0,
    );
  });

  it.each(literals("defineRouting"))("defineRouting accepts: %s", (source) => {
    const config = new Function(`return (${source});`)();
    expect(() => defineRouting(config)).not.toThrow();
  });

  it.each(literals("createMiddleware"))("createMiddleware accepts: %s", (source) => {
    const config = new Function(`return (${source});`)();
    expect(() =>
      createMiddleware({ locales: ["en", "de"], defaultLocale: "en", ...config }),
    ).not.toThrow();
  });
});
