// @vitest-environment node
/**
 * Lot D1: every configuration the README shows in its D1 sections goes through the validator,
 * walked from the code blocks (not a hand list): each `defineRouting({...})` through the
 * development check, then each `createMiddleware({...})` of the same section with that routing
 * in scope (`...routing`, `routing.use`), `domains` and `alternateLinks` the package's own.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defineRouting } from "../src/routing/defineRouting";
import { createMiddleware, alternateLinks } from "../src/middleware";
import { domains } from "../src/routing/domains";

const readme = fs.readFileSync(path.resolve(__dirname, "../REFERENCE.md"), "utf8");
const SECTIONS = [
  "## Both URLs for the default locale",
  "## Custom prefixes",
  "## Domains",
  "## The `Link` header",
];
const section = (title: string) => {
  const at = readme.indexOf(title);
  return at < 0 ? "" : readme.slice(at, readme.indexOf("\n## ", at + 3));
};
/** The code blocks of a section, with their snippet group (`check=group=…`). */
const blocks = (title: string) =>
  [...section(title).matchAll(/```tsx?([^\n]*)\n([\s\S]*?)```/g)].map((m) => ({
    group: /check=group=(\S+)/.exec(m[1]!)?.[1],
    code: m[2]!,
  }));
const literal = (block: string, call: string) =>
  block.slice(block.indexOf(call + "(") + call.length + 1, block.lastIndexOf(");"));
const evaluate = (source: string, routing?: unknown) =>
  new Function("routing", "domains", "alternateLinks", `return (${source});`)(
    routing,
    domains,
    alternateLinks,
  );

/** One case per configuration: the section, the call and its source. */
const cases = SECTIONS.flatMap((title) =>
  blocks(title).flatMap(({ group, code }) =>
    ["defineRouting", "createMiddleware"]
      .filter((call) => code.includes(call + "({"))
      .map((call) => ({ title, group, call, source: literal(code, call) })),
  ),
);
/** The routing a middleware spreads: the `defineRouting` of its snippet group. */
function routingFor(group: string | undefined) {
  const own = cases.find((c) => c.group === group && c.call === "defineRouting");
  expect(own, `a defineRouting in group ${group}`).toBeDefined();
  return defineRouting(evaluate(own!.source));
}

describe("REFERENCE.md: lot D1 sections", () => {
  it("the sections exist and have configurations to walk", () => {
    for (const t of SECTIONS) expect(readme).toContain(t);
    expect(cases.filter((c) => c.call === "defineRouting").length).toBeGreaterThanOrEqual(3);
    expect(cases.filter((c) => c.call === "createMiddleware").length).toBeGreaterThanOrEqual(2);
  });

  it.each(cases)("$call accepts the configuration in $title", ({ group, call, source }) => {
    if (call === "defineRouting") expect(() => defineRouting(evaluate(source))).not.toThrow();
    else expect(() => createMiddleware(evaluate(source, routingFor(group)))).not.toThrow();
  });
});
