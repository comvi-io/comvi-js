import { describe, expect, it } from "vitest";
import { cleanPath, splitPathAndSuffix, trimHref } from "../src/url";

// The trailing run of control characters and spaces is found with a loop, not
// `/[\0-\x20]+$/` (quadratic on a long run followed by text). These are the
// regex results the loop must keep.
const refTrim = (s: string) => s.replace(/[\0-\x20]+$/, "");

const alphabet = [
  " ",
  "\t",
  "\n",
  "\0",
  "\x1f",
  "\x20",
  "\x21",
  "a",
  "/",
  "\\",
  ".",
  "?",
  "#",
  "%",
];

function* strings(): Generator<string> {
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31);
  for (let n = 0; n < 3000; n++) {
    let s = "";
    const len = next() % 12;
    for (let i = 0; i < len; i++) s += alphabet[next() % alphabet.length];
    yield s;
  }
}

describe("trailing run of control characters and spaces", () => {
  it("trimHref removes exactly what the regex removed", () => {
    for (const s of strings()) expect(trimHref(s)).toBe(refTrim(s));
  });

  it("splitPathAndSuffix percent-encodes the run before ? or #, as the regex did", () => {
    for (const s of strings()) {
      const p = refTrim(s);
      const m = p.match(/[?#]/);
      const expected =
        m?.index === undefined
          ? { pathname: p, suffix: "" }
          : {
              pathname: p
                .slice(0, m.index)
                .replace(/[\0-\x20]+$/, (run) => run.replace(/[^]/g, encodeURIComponent)),
              suffix: p.slice(m.index),
            };
      expect(splitPathAndSuffix(s)).toEqual(expected);
    }
  });

  it("cleanPath drops the run and keeps text before it", () => {
    expect(cleanPath("/about \t\0")).toBe("/about");
    expect(cleanPath("/a b ")).toBe("/a b");
    expect(cleanPath(" ".repeat(50_000) + "x")).toBe("/" + " ".repeat(50_000) + "x");
  });
});
