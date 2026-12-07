// @vitest-environment node
/**
 * Lot C1-Next fix round item 3: the README's "Translated slugs" example, run. Its `slugs` map
 * and its routing (the `next-c1` group's `defineRouting` block) are read from the README, not
 * copied: on the German page, hreflang, x-default and the switch URLs name each locale's own
 * slug, the default locale's included.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defineRouting } from "../src/routing/defineRouting";
import { getAlternates } from "../src/routing/alternates";
import { switchLocalePath } from "./helpers/table";

const readme = fs.readFileSync(path.resolve(__dirname, "../REFERENCE.md"), "utf8");
const group = [...readme.matchAll(/```tsx?[^\n]*check=group=next-c1[^\n]*\n([\s\S]*?)```/g)].map(
  (m) => m[1]!,
);
const routingBlock = group.find((b) => b.includes("defineRouting({"))!;
const config = new Function(
  `return (${routingBlock.slice(routingBlock.indexOf("defineRouting(") + 14, routingBlock.lastIndexOf(");"))});`,
)();
const pageBlock = group.find((b) => b.includes("<LocaleParams value={slugs}"))!;
const slugs = new Function(`return ${/const slugs = (\{[^\n]*\});/.exec(pageBlock)![1]};`)();

describe("REFERENCE.md: Translated slugs", () => {
  const routing = defineRouting(config);

  it("on the German page: each locale's own slug in hreflang and x-default", () => {
    expect(
      getAlternates(routing, { locale: "de", href: "/blog/hallo", params: slugs }),
    ).toStrictEqual({
      canonical: "/de/artikel/hallo",
      languages: {
        en: "/blog/hello",
        de: "/de/artikel/hallo",
        fr: "/fr/blog/bonjour",
        "x-default": "/blog/hello",
      },
    });
  });

  it("the switch URLs from the German page", () => {
    const sw = (l: string) => switchLocalePath(routing, "/de/artikel/hallo", "de", l, slugs);
    expect([sw("en"), sw("de"), sw("fr")]).toStrictEqual([
      "/en/blog/hello",
      "/de/artikel/hallo",
      "/fr/blog/bonjour",
    ]);
  });
});
