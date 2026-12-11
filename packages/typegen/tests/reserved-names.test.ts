/**
 * COM-214: `t()` and `<T>` accept the same parameter names. Every name either of them keeps
 * for itself — an option of `t()`, a prop of `<T>` — is in the one list the generator
 * refuses (`RESERVED_PARAMS`), so a message that types for one never breaks the other.
 *
 * The names are READ from core's own types by the TypeScript checker (the options object of
 * `t()`, the props of a binding's `<T>` for a key with no params), not listed here: a new
 * option or prop that is not reserved fails this test.
 */
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { emitCatalogs, type EmitError, RESERVED_PARAMS } from "../src/index";

const CORE_TYPES = path.resolve(__dirname, "../../core/src/types.ts").replace(/\\/g, "/");
const PROBE = path.resolve(__dirname, "__reserved-probe.ts").replace(/\\/g, "/");

/** A program that types one key with no params, and the props/options names it reads. */
const PROBE_SOURCE = `
import type { Args, BoundTFor, TComponentFor } from ${JSON.stringify(CORE_TYPES.replace(/\.ts$/, ""))};
declare module ${JSON.stringify(CORE_TYPES.replace(/\.ts$/, ""))} {
  interface Catalogs { default: { title: never } }
}
declare const T0: TComponentFor<unknown, 0, unknown>;
declare const T1: TComponentFor<unknown, 1, unknown>;
declare const T2: TComponentFor<unknown, 2, unknown>;
declare const B2: BoundTFor<"default", unknown, 2, unknown>;
export type Options = NonNullable<Args<"default", never>[0]>;
export type Props0 = Parameters<typeof T0<"title">>[0];
export type Props1 = Parameters<typeof T1<"title">>[0];
export type Props2 = Parameters<typeof T2<"title">>[0];
export type Bound2 = Parameters<typeof B2<"title">>[0];
`;

function namesOf(): Record<string, string[]> {
  const host = ts.createCompilerHost({ strict: true, noEmit: true, skipLibCheck: true });
  const read = host.readFile.bind(host);
  host.readFile = (file) => (file.replace(/\\/g, "/") === PROBE ? PROBE_SOURCE : read(file));
  const exists = host.fileExists.bind(host);
  host.fileExists = (file) => file.replace(/\\/g, "/") === PROBE || exists(file);
  const program = ts.createProgram(
    [PROBE],
    { strict: true, noEmit: true, skipLibCheck: true, target: ts.ScriptTarget.ES2022 },
    host,
  );
  const diagnostics = ts
    .getPreEmitDiagnostics(program)
    .filter((d) => d.file?.fileName.replace(/\\/g, "/") === PROBE);
  expect(diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"))).toEqual([]);
  const checker = program.getTypeChecker();
  const file = program.getSourceFile(PROBE)!;
  const out: Record<string, string[]> = {};
  for (const symbol of checker.getExportsOfModule(checker.getSymbolAtLocation(file)!)) {
    const type = checker.getDeclaredTypeOfSymbol(symbol);
    // A union of props (S = 2: with `components` or without): every member's own names.
    const members = type.isUnion() ? type.types : [type];
    const names = new Set<string>();
    for (const member of members) {
      for (const p of checker.getPropertiesOfType(member)) names.add(p.getName());
    }
    out[symbol.getName()] = [...names].sort();
  }
  return out;
}

describe("reserved parameter names (COM-214)", () => {
  it("every option of t() and every own prop of <T> is reserved", () => {
    const names = namesOf();
    // The gate means something only if it saw the names: every type it reads has some.
    expect(Object.keys(names).sort()).toEqual(["Bound2", "Options", "Props0", "Props1", "Props2"]);
    for (const [type, list] of Object.entries(names)) expect(list, type).not.toEqual([]);
    expect(names.Options).toContain("ns");
    expect(names.Props2).toContain("i18nKey");
    for (const [type, list] of Object.entries(names))
      for (const name of list)
        expect(RESERVED_PARAMS, `${type} has ${name}`).toContain(name as never);
    // Seconds of pure CPU: beside the other packages' suites on a CI runner it has passed 5 s.
  }, 60_000);

  it("refuses each reserved name the same way, whether t() or <T> would pass it", () => {
    const problems = (params: string[], tags: string[]) => {
      try {
        emitCatalogs({
          v: 2,
          sourceLocale: "en",
          namespaces: {
            default: {
              k: {
                params: Object.fromEntries(params.map((n) => [n, { kind: "string" as const }])),
                tags,
              },
            },
          },
        });
        return [];
      } catch (e) {
        return (e as EmitError).problems;
      }
    };
    // As params and as tags, every name of the list is refused once, and nothing else is.
    expect(problems([...RESERVED_PARAMS, "name"], [])).toHaveLength(RESERVED_PARAMS.length);
    expect(problems([], [...RESERVED_PARAMS, "link"])).toHaveLength(RESERVED_PARAMS.length);
  });
});

describe("the core's own documentation names the same reserved list (release review R, 2.20)", () => {
  it("the JSDoc of I18n.t and of the params type name every reserved name the generator refuses", async () => {
    const fs = await import("node:fs");
    const read = (f: string) =>
      fs.readFileSync(path.resolve(__dirname, "../../core/src", f), "utf8");
    // The comment block right above `t:` in the I18n interface, and the one above `Args`.
    const docOf = (text: string, at: string) => {
      const end = text.indexOf(at);
      return text.slice(text.lastIndexOf("/**", end), end);
    };
    const docs = [
      docOf(read("instance.ts"), "  t: TFor<"),
      docOf(read("types.ts"), "export type Args<"),
    ];
    // Vue's `onVnode*` hooks are named once as a family.
    const names = [...new Set(RESERVED_PARAMS.map((n) => n.replace(/^onVnode.*/, "onVnode")))];
    for (const doc of docs) expect(names.filter((n) => !doc.includes(`\`${n}`))).toEqual([]);
  });
});

describe("names Object.prototype has are ordinary names (mutant t09)", () => {
  it.each(["constructor", "toString", "hasOwnProperty", "valueOf"])(
    "%s is not reserved",
    async (name) => {
      const { reservedReason } = await import("../src/index");
      expect(reservedReason(name)).toBeUndefined();
    },
  );
});
