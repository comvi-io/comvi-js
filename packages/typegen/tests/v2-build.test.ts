/** The source-locale rule (build.ts) — the platform's buildWireKeyV2, case by case. */
import { describe, expect, it } from "vitest";
import { buildWireKey, readMessage } from "../src/index";

const where = { namespace: "default", key: "k" };
const read = (messages: Record<string, string>) =>
  Object.fromEntries(Object.entries(messages).map(([l, m]) => [l, readMessage(m)]));

describe("buildWireKey", () => {
  it("follows the source, adds a param of another, reports every other difference", () => {
    const { entry, warnings } = buildWireKey(
      read({
        en: "{n, plural, other {#}} {g, select, a {} other {}} <b>x</b>",
        de: "{n, select, other {}} {g, select, a {} z {} other {}} {extra} <i/>",
        fr: "{g, select, a {} other {}}",
        pl: "{n, plural, other {#}} {g, select, a {} other {}} <b>{x</b>",
      }),
      "en",
      where,
    );
    expect(entry).toEqual({
      params: {
        n: { kind: "plural" },
        g: { kind: "select", options: ["a"], other: true },
        extra: { kind: "string" },
      },
      tags: ["b"],
    });
    expect(warnings.map((w) => `${w.locale} ${w.message}`)).toEqual([
      "de {n} is select here but plural in the source",
      "de {g} has options not in the source: z",
      "de tags not in the source: <i>",
      "fr {n} is missing here",
      expect.stringMatching(/^pl syntax error: /),
    ]);
  });

  describe("a param only a translation has", () => {
    const build = (messages: Record<string, string>) => {
      const { entry, warnings, fromTranslations } = buildWireKey(read(messages), "en", where);
      return {
        params: entry.params,
        warnings: warnings.map((w) => `${w.locale} ${w.message}`),
        added: fromTranslations.map((f) => `${f.param}: ${f.locales.join(" ")}`),
      };
    };

    it("is a param of the key, its options merged over the translations, with no warning", () => {
      expect(
        build({
          en: "Your files, {name}",
          de: "{formality, select, formal {Ihre} other {Deine}} Dateien, {name}",
          fr: "{formality, select, formal {Vos} informal {Tes} other {Vos}} fichiers, {name}",
          pl: "Pliki, {name}",
        }),
      ).toEqual({
        params: {
          name: { kind: "string" },
          formality: { kind: "select", options: ["formal", "informal"], other: true },
        },
        warnings: [],
        added: ["formality: de fr"],
      });
    });

    it("a plain {x} counts too, and takes the kind of a translation that chooses by it", () => {
      expect(build({ en: "Files", de: "Dateien von {owner}", fr: "{owner}" })).toEqual({
        params: { owner: { kind: "string" } },
        warnings: [],
        added: ["owner: de fr"],
      });
      const plural = "{n, plural, other {#}}";
      const typed = { params: { n: { kind: "plural" } }, warnings: [] };
      expect(build({ en: "Files", de: "{n}", fr: plural })).toEqual({
        ...typed,
        added: ["n: de fr"],
      });
      expect(build({ en: "Files", de: plural, fr: "{n}" })).toEqual({
        ...typed,
        added: ["n: de fr"],
      });
    });

    it.each(["plural", "selectordinal"])("%s counts as one too", (kind) => {
      expect(build({ en: "Files", de: `{n, ${kind}, other {#}}` })).toEqual({
        params: { n: { kind } },
        warnings: [],
        added: ["n: de"],
      });
    });

    it("replaces the source's plain {x}, also where another param is missing", () => {
      expect(build({ en: "{n} {x}", de: "{n, plural, other {#}}", fr: "{n} {x}" })).toEqual({
        params: { n: { kind: "plural" }, x: { kind: "string" } },
        warnings: ["de {x} is missing here"],
        added: ["n: de"],
      });
    });

    it("is a param also where the translation leaves out a param of the source", () => {
      expect(
        build({ en: "Files for {owner}", de: "{g, select, a {Ihre} other {Deine}} Dateien" }),
      ).toEqual({
        params: {
          owner: { kind: "string" },
          g: { kind: "select", options: ["a"], other: true },
        },
        warnings: ["de {owner} is missing here"],
        added: ["g: de"],
      });
    });

    it.each([
      ["{name}", "{nmae}", "name", "nmae"],
      ["{count}", "{cuont, plural, other {#}}", "count", "cuont"],
      ["{g, select, other {x}}", "{gendr, select, other {x}}", "g", "gendr"],
    ])("is one whatever the translation leaves out: %s, %s", (en, de, source, added) => {
      const built = build({ en, de });
      expect(Object.keys(built.params!)).toEqual([source, added]);
      expect(built.warnings).toEqual([`de {${source}} is missing here`]);
    });

    it("takes every choice of a translation, a nested one included", () => {
      expect(build({ en: "Files", de: "{n, plural, other {# {g, select, other {x}}}}" })).toEqual({
        params: { n: { kind: "plural" }, g: { kind: "select", options: [], other: true } },
        warnings: [],
        added: ["n: de", "g: de"],
      });
    });

    it("a plural and a selectordinal agree: both take a number", () => {
      expect(
        build({ fr: "{n, selectordinal, other {#}}", en: "Files", de: "{n, plural, other {#}}" }),
      ).toEqual({ params: { n: { kind: "plural" } }, warnings: [], added: ["n: de fr"] });
    });

    it("is not one when a translation uses the name as a tag", () => {
      const select = "{link, select, other {x}}";
      expect(build({ en: "Files", de: select, nl: "<link>x</link>" })).toEqual({
        params: undefined,
        warnings: [
          "de {link} is not in the source message and not typed from here: a message of the key uses the name as a tag",
          "nl tags not in the source: <link>",
        ],
        added: [],
      });
      expect(build({ en: "Files", de: `<link>${select}</link>` }).params).toBeUndefined();
    });

    it("takes no side when two translations differ: the types are the same in either order", () => {
      const plural = "{n, plural, other {#}}";
      const select = "{n, select, other {x}}";
      const params = { n: { kind: "string" } };
      expect(build({ en: "Files", de: plural, fr: select, pl: plural })).toEqual({
        params,
        warnings: ["fr {n} is select here but plural in de: no one value fits both"],
        added: [],
      });
      expect(build({ en: "Files", de: select, fr: plural }).params).toEqual(params);
      expect(build({ de: select, fr: plural }).params).toEqual(params);
    });

    it.each([
      ["a reserved plain name", "Hi", "{locale}"],
      ["a plain name of a source tag", "<link>x</link>", "{link}"],
      ["a reserved name", "Hi", "{locale, select, other {x}}"],
      ["the name of a source tag", "<link>x</link>", "{link, select, other {x}}"],
      ["a translation that does not compile", "Hi", "{g, select, other {x}} {"],
      ["a source that does not compile", "Hi {", "{g, select, other {x}}"],
    ])("stays a warning, untyped: %s", (_, en, de) => {
      const built = build({ en, de });
      expect(built.params).toEqual(build({ en }).params);
      expect(built.warnings.join("\n")).toMatch(
        /^de \{\w+\} is not in the source message and not typed from here: /m,
      );
      expect(built.added).toEqual([]);
    });
  });

  it("without a source message: the union of the others, choice kinds win, conflicts noted", () => {
    const { entry, warnings } = buildWireKey(
      read({
        de: "{x} {n, plural, other {}} {g, select, a {} other {}} <b/>",
        fr: "<i/> {x, select, q {} other {}} {n, select, other {}} {g, select, b {} c {}}",
      }),
      "en",
      where,
    );
    expect(entry).toEqual({
      params: {
        x: { kind: "select", options: ["q"], other: true },
        n: { kind: "string" },
        g: { kind: "select", options: ["a", "b", "c"], other: false },
      },
      tags: ["b", "i"],
    });
    expect(warnings.map((w) => `${w.locale ?? "-"} ${w.message}`)).toEqual([
      "- no en (source) message; types come from the other locales",
      "fr syntax error: `{g, select, …}` needs an `other` branch",
      'fr {g, select} has no "other" branch',
      "fr {n} is select here but plural in de: no one value fits both",
    ]);
  });

  it("a key with no message in any locale has an empty entry", () => {
    expect(buildWireKey({}, "en", where)).toEqual({
      entry: {},
      warnings: [],
      fromTranslations: [],
    });
  });
});
