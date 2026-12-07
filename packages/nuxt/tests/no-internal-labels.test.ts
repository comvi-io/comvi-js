/**
 * The module's sources and README speak in a public voice: no section number of an internal plan
 * ("(5.3)", "routing contract 5.10", "design note C.1", a bare "5.3 for a page" or ", 5.3)"), no
 * lot, review, critic, fix-round or owner label (the packed dist and README ship them). A walk of
 * every file, the vendored routing core included, not a list of names. A number such as `3.10` is
 * a section unless a product name or a version precedes it (`Nuxt 3.10`, `nuxi 3.37`, `3.x before
 * 3.16`, `4.0–4.5`). Nor is a reference to the design, the routing contract, the plan, a probe by
 * number, a review by its order, the orchestrator or an executor, a review or fix file, or a date.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const SRC = join(__dirname, "../src");
const files = [
  ...readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".ts"))
    .map((f) => join(SRC, f)),
  join(__dirname, "../README.md"),
  join(__dirname, "../REFERENCE.md"),
];
const LABEL =
  /routing contract [0-9]|design note|\b[Ll]ot [A-Z0-9]|[Ff]ix round|\b[Ff]ix [A-Z]-?[0-9]|\([0-9]\.[0-9]+[,);:]|(?:^|\/\/ |(?<!\b(?:Nuxt|nuxi|Nitro|Vue|vue-router|TypeScript|Node|Vite|Next))\s)[0-9]\.[0-9]+: |\breview [A-Z][0-9a-z]+\b|\b[Oo]wner(?: decision)?,? [0-9]{2}\.[0-9]{2}|\borchestrator\b|plan rev|\b(?:R[0-9][a-z]?|[SNXBCDK][0-9]+)(?:\/[SNXBCDK][0-9]+)?: |\bcritic\b|\bthe owner's\b|\brev(?:ision)? [0-9]+\b|[(,]\s*[SNMLRXHE][0-9]{1,2}[a-z]?\s*[):]|(?<![\w.])[A-E]\.[0-9](?![\w.])|\b(?:of )?the design\b|\brouting contract\b|\bthe plan says\b|\bprobe\s+[A-Z#0-9]|\bthe (?:first|second|third) review\b|\bexecutor\b|\bREV[0-9]|\bFIX-r[0-9]|\b[0-3][0-9]\.[01][0-9]\.[0-9]{4}\b/m;

/** A bare section number: `[2-9].N` with no product name or version in the 24 characters before it. */
const SECTION = /(?<![\w.^~=<>v@/–-])[2-9]\.[0-9]{1,2}(?![\w.%+×–-])/g;
const VERSIONED =
  /(?:Nuxt|nuxi|@nuxt\/\w+|Nitro|Rollup|vue-router|Vue|TypeScript|Node(?:\.js)?|unhead|h3|Vite|Next(?:\.js)?|\d\.x|before|from|and|to|\d\.\d+[–-]|\d\.\d+,)\s*\S*\s*$/;
export const hasSection = (line: string) =>
  [...line.matchAll(SECTION)].some(
    (m) => !VERSIONED.test(line.slice(Math.max(0, m.index - 24), m.index)),
  );

const hasLabel = (line: string) => LABEL.test(line) || hasSection(line);

it.each(files.map((f) => [f.replace(/^.*packages\/nuxt\//, ""), f]))(
  "%s has no internal label",
  (_n, file) => {
    const hits = readFileSync(file, "utf8")
      .split("\n")
      .map((line, i) => [i + 1, line] as const)
      .filter(([, line]) => hasLabel(line));
    expect(hits).toEqual([]);
  },
);

it("the label rule catches each form a review found, and leaves versions alone", () => {
  const planted = [
    "/** 5.3 for a page switched off or outside i18n (with a map only). */",
    " * there, or its URL there is another page's, 5.3); any other route",
    "     * 5.10); the module's build checks what the merged options must have.",
    " * Check `routing.domains` (5.4 with the critic's revision 10): each entry",
    " * is the owner's: these follow it).",
    "  // Each page's template in each locale (its record, B.1), and the text.",
    "  // A value outside the five is 307 (N1): production runs no check.",
    " * Stages 0–6 of the design on a prefix-less wire pathname",
    "/** One trailing slash is no other URL (the routing contract: never a redirect). */",
    "  // the plan says the cookie stays",
    "    // readable: probe #4 saw Nuxt 3.7.0 hand vue-router the DECODED path",
    " * deserialized again: probe F.1 #7).",
    " *   a plain `{x}` is always text (04.11.2026);",
    "  // the first review found it; the second review asked; the third review said so",
    "  // the second review asked for it",
    "  // the third review said so",
    "  // per the orchestrator",
    "  // the executor's report",
    "  // see REV3 S1",
    "  // FIX-r3 item 9",
  ];
  expect(planted.filter((l) => !hasLabel(l))).toEqual([]);
  const versions = [
    "  // the CLIs of Nuxt 3.7–4.6). Generated pages are `route/index.html`",
    "  // from 3.10 the key is dropped and the router option `routes`",
    "  // `nuxi generate` sets `_generate` (nuxi 3.37 and @nuxt/cli 4.1,",
    "  // not look (4.0–4.5, a second build) or give Nitro no reference (3.x before 3.16).",
    "  // scans page meta from 3.10 and has `pages:resolved` from 3.14.",
    "  // On Nuxt 3.10: the module reads page meta.",
    "  // Vue 3.5: `useId` is stable.",
    "  // Checked with (TypeScript 5.9, 6.0) in strict mode.",
    "  // It runs in the reactive owner's scope (Solid's `createRoot`).",
  ];
  expect(versions.filter((l) => hasLabel(l))).toEqual([]);
});
