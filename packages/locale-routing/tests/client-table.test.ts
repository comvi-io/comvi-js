/**
 * `clientTable`: the map's compact client table, computed at build time by `withComvi()`. `o`
 * ranks each namespace's pattern pages as the engine's matcher does (`patternsOf`): `""` the
 * keys, a locale its records (the value, else the key; none where `false`), literals left out.
 */
import { describe, expect, it } from "vitest";
import { clientTable } from "../src";

describe("clientTable", () => {
  it("ranks the pattern records per namespace, literals and false records left out", () => {
    const m = {
      "/about": { de: "/ueber-uns" },
      "/[...rest]": {},
      "/blog/[slug]": { de: "/artikel/[slug]" },
      "/docs/[[...p]]": { de: false as const },
      "/admin": false as const,
    };

    const table = clientTable(m, ["en", "de"]);

    expect(table).toEqual({ m, o: { "": [2, 3, 1], en: [2, 3, 1], de: [2, 1] } });
  });

  it("an equal rank keeps key order", () => {
    const table = clientTable({ "/b/[x]": {}, "/a/[y]": {} }, ["en"]);

    expect(table.o).toEqual({ "": [0, 1], en: [0, 1] });
  });

  it("a locale value changes the record's rank: a literal value leaves the list", () => {
    const table = clientTable({ "/p/[x]": { de: "/fest" }, "/[x]/[y]": {} }, ["de"]);

    expect(table.o).toEqual({ "": [0, 1], de: [1] });
  });
});
