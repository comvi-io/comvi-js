/**
 * The module's sources and README speak in a public voice: no section number of an internal plan
 * ("(5.3)", "routing contract 5.10", "design note C.1"), no lot, review, fix-round or owner label
 * (the packed dist and README ship them). A walk of every file, not a list of names.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const SRC = join(__dirname, "../src");
const files = [
  ...readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".ts") && !f.startsWith("runtime/_vendor"))
    .map((f) => join(SRC, f)),
  join(__dirname, "../README.md"),
];
const LABEL =
  /routing contract [0-9]|design note|\b[Ll]ot [A-Z0-9]|[Ff]ix round|\b[Ff]ix [A-Z]-?[0-9]|\([0-9]\.[0-9]+[,);:]|(?:^|\s|\/\/ )[0-9]\.[0-9]+: |\breview [A-Z][0-9a-z]+\b|\b[Oo]wner(?: decision)?,? [0-9]{2}\.[0-9]{2}|\borchestrator\b|plan rev|\b(?:R[0-9][a-z]?|[SNXBCDK][0-9]+)(?:\/[SNXBCDK][0-9]+)?: /m;

it.each(files.map((f) => [f.replace(/^.*packages\/nuxt\//, ""), f]))(
  "%s has no internal label",
  (_n, file) => {
    const hits = readFileSync(file, "utf8")
      .split("\n")
      .map((line, i) => [i + 1, line] as const)
      .filter(([, line]) => LABEL.test(line));
    expect(hits).toEqual([]);
  },
);
