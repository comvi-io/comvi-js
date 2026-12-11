/**
 * B1r3 equivalence: the bucketed validator against the one it replaced (kept in
 * `tests/reference/` as the reference only) on generated maps. Same verdict, same code, same
 * message: the first error reported does not change.
 */
import { describe, expect, it } from "vitest";
import { validatePathnames } from "../src/index";
import { validatePathnames as validateBefore } from "./reference/validate-before-r3";
import { realisticMap } from "./helpers/realistic-map";

const verdict = (run: () => void) => {
  try {
    run();
    return "accepted";
  } catch (error) {
    return `${(error as { code?: string }).code}: ${(error as Error).message}`;
  }
};

function rngOf(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Small maps over a tiny alphabet: most records meet, every rule fires somewhere. */
function smallMap(rng: () => number) {
  const pick = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)]!;
  const nuxt = rng() < 0.5;
  const locales = ["en", "de", "fr", "uk"].slice(0, 2 + Math.floor(rng() * 3));
  const tails = nuxt ? ["[...r]", "[[r]]"] : ["[...r]", "[[...r]]"];
  const segment = (literals: string[], last: boolean, used: Set<string>) => {
    const r = rng();
    if (r < 0.55) return pick(literals);
    if (last && r < 0.75) return pick(tails);
    const name = pick(["x", "y", "z"]);
    if (used.has(name)) return pick(literals);
    used.add(name);
    return `[${name}]`;
  };
  const template = (literals: string[]) => {
    const n = 1 + Math.floor(rng() * 3);
    const used = new Set<string>();
    return (
      "/" + Array.from({ length: n }, (_, i) => segment(literals, i === n - 1, used)).join("/")
    );
  };
  const map: Record<string, Record<string, string>> = {};
  const pages = 2 + Math.floor(rng() * 7);
  for (let i = 0; i < pages; i++) {
    const key = template(["a", "b", "c"]);
    const values: Record<string, string> = {};
    for (const l of locales)
      if (rng() < 0.4)
        values[l] =
          rng() < 0.8
            ? key
                .split("/")
                .map((s) => (s.startsWith("[") || rng() < 0.5 ? s : pick(["a", "d", "e"])))
                .join("/")
            : template(["a", "d", "e"]);
    map[key] = values;
  }
  return { map, locales, opts: { emptyRest: nuxt, unprefixed: rng() < 0.5 ? locales : undefined } };
}

describe("the bucketed validator gives the same verdicts as the one it replaced", () => {
  it(
    "5,000 small maps over a tiny alphabet, both grammars, with and without never",
    { timeout: 120_000 },
    () => {
      const rng = rngOf(0x5eed);
      const tally: Record<string, number> = {};
      for (let i = 0; i < 5000; i++) {
        const { map, locales, opts } = smallMap(rng);
        const before = verdict(() => validateBefore(map, locales, "@comvi/test", opts));
        const after = verdict(() => validatePathnames(map, locales, "@comvi/test", opts));
        expect(after, `case ${i} ${JSON.stringify({ map, locales, opts })}`).toBe(before);
        const code = before.split(":")[0]!;
        tally[code] = (tally[code] ?? 0) + 1;
      }
      // not vacuous: accepted maps and the pair rules both occur
      for (const code of [
        "accepted",
        "overlap",
        "optional_shadow",
        "unprefixed_overlap",
        "unprefixed_shadow",
        "duplicate",
      ])
        expect(tally[code] ?? 0, JSON.stringify(tally)).toBeGreaterThan(0);
    },
  );

  it("realistic maps, accepted and with one planted collision, both modes", () => {
    const rng = rngOf(7);
    for (let i = 0; i < 40; i++) {
      const { map, locales } = realisticMap(30 + (i % 5) * 10, 3 + (i % 4) * 2, i + 1);
      const keys = Object.keys(map);
      const m = JSON.parse(JSON.stringify(map)) as Record<string, Record<string, string>>;
      if (i % 2) {
        // plant: one page's value copied onto another page in another locale
        const a = keys[Math.floor(rng() * keys.length)]!;
        const b = keys[Math.floor(rng() * keys.length)]!;
        const l = locales[1 + Math.floor(rng() * (locales.length - 1))]!;
        if (!a.includes("[") && !b.includes("[")) m[b]![l] = m[a]![l] ?? a;
      }
      for (const never of [false, true]) {
        const opts = { emptyRest: false, unprefixed: never ? locales : undefined };
        expect(verdict(() => validatePathnames(m, locales, "@comvi/test", opts))).toBe(
          verdict(() => validateBefore(m, locales, "@comvi/test", opts)),
        );
      }
    }
  }, 120_000);
});
