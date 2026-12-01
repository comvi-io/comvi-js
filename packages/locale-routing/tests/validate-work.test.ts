/**
 * The validator's work, COUNTED (B1r3; routing contract §6: work, never time): it runs in
 * development on every start and hot reload and in every build, in both adapters, so it
 * must grow about linearly in pages × locales on a realistic map. The unit is one template
 * pair examined (`routingWork.pairs`, one `intersects` call).
 */
import { describe, expect, it } from "vitest";
import { routingWork, validatePathnames } from "../src/index";
import { validatePathnames as validateBefore } from "./reference/validate-before-r3";
import { realisticMap } from "./helpers/realistic-map";

const pairsOf = (run: () => void) => {
  const before = routingWork.pairs;
  run();
  return routingWork.pairs - before;
};
const opts = (locales: string[], never: boolean) => ({
  emptyRest: false,
  unprefixed: never ? locales : undefined,
});

describe("validatePathnames: pairs examined, counted", () => {
  for (const never of [false, true]) {
    const mode = never ? "never" : "always";
    it(`${mode}: about linear in pages × locales on a realistic map`, () => {
      const counts: Record<string, number> = {};
      for (const [pages, locales] of [
        [200, 20],
        [500, 20],
      ] as const) {
        const m = realisticMap(pages, locales);
        counts[`${pages}x${locales}`] = pairsOf(() =>
          validatePathnames(m.map, m.locales, "@comvi/test", opts(m.locales, never)),
        );
        // linear budget: at most two pair examinations per record
        expect(counts[`${pages}x${locales}`], JSON.stringify(counts)).toBeLessThanOrEqual(
          2 * pages * (locales + 1),
        );
      }
      expect(
        counts["500x20"]! / Math.max(counts["200x20"]!, 1),
        JSON.stringify(counts),
      ).toBeLessThan(3.5);
    });
  }

  it("the realistic maps are accepted (the work counted is the full scan)", () => {
    for (const never of [false, true]) {
      const m = realisticMap(200, 20);
      expect(() =>
        validateBefore(m.map, m.locales, "@comvi/test", opts(m.locales, never)),
      ).not.toThrow();
    }
  });
});
