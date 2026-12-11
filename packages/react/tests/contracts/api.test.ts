/**
 * Public-surface contracts of @comvi/react (synthesis §4.4/§4.5), on the BUILT dist:
 * - each entry's runtime exports == the value exports its .d.ts promises, and package.json
 *   `exports` lists exactly the build entries (types, development, default);
 * - at most 60 runtime implementations across the core AND react entries: a re-export of
 *   core's own function from a react entry (so an app imports one package) is the same value,
 *   counted once; the (entry, export name) count is reported beside it (lot 0c: 65 pairs,
 *   47 implementations);
 * - `createI18n` and every other core function the root re-exports is core's own binding,
 *   not a copy (one CORE seam per app);
 * - every chunk starts with "use client"; the production build carries no diagnostics;
 * - every thrown message opens with [@comvi/react] (0.7 error-stems).
 * Ported by meaning from 0.7 root-entry.test.tsx and error-stems.test.ts.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { entries as reactEntries } from "../../vite.entries";
import { entries as coreEntries } from "../../../core/vite.entries";

const ROOT = path.resolve(__dirname, "../..");
const CORE = path.resolve(ROOT, "../core");
const require = createRequire(path.join(ROOT, "package.json"));
const ts = require("typescript") as typeof import("typescript");

const js = (pkg: "react" | "core", entry: string, dev = "") =>
  path.join(
    pkg === "react" ? ROOT : CORE,
    "dist",
    `comvi-${pkg}${entry === "index" ? "" : `-${entry}`}${dev}.js`,
  );
const dts = (pkg: "react" | "core", entry: string) =>
  path.join(pkg === "react" ? ROOT : CORE, "dist", `${entry}.d.ts`);

/** Value exports each entry's BUILT declaration file promises. */
const declared = (pkg: "react" | "core", names: string[]) => {
  for (const n of names)
    if (!fs.existsSync(dts(pkg, n)))
      throw new Error(`${dts(pkg, n)} is missing — run \`pnpm build\``);
  const program = ts.createProgram(
    names.map((n) => dts(pkg, n)),
    { strict: true, noEmit: true, skipLibCheck: true },
  );
  const checker = program.getTypeChecker();
  return Object.fromEntries(
    names.map((n) => {
      const sym = checker.getSymbolAtLocation(program.getSourceFile(dts(pkg, n))!)!;
      const values = checker
        .getExportsOfModule(sym)
        .filter((s) => {
          const t = s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s;
          return (t.flags & ts.SymbolFlags.Value) !== 0;
        })
        .map((s) => s.name)
        .sort();
      return [n, values];
    }),
  );
};

const REACT = Object.keys(reactEntries(ROOT));
const CORES = Object.keys(coreEntries(CORE));

/**
 * The runtime exports of every core and react entry, counted two ways: `raw`, each
 * (entry, export name) pair; `unique`, each implementation once (the exported values by
 * identity). Read in a plain Node process from the BUILT files, where a react entry's
 * `@comvi/core` is the same module as the core entry (the tests alias it to source), so a
 * re-export is the very same value: nothing depends on how the build writes its imports.
 */
const counts = ((): { raw: number; unique: number } => {
  const files = [...CORES.map((n) => js("core", n)), ...REACT.map((n) => js("react", n))];
  const script = [
    "const values = []; let raw = 0;",
    `for (const f of ${JSON.stringify(files.map((f) => pathToFileURL(f).href))}) {`,
    "  const m = await import(f);",
    "  for (const k of Object.keys(m)) { raw++; values.push(m[k]); }",
    "}",
    "console.log(JSON.stringify({ raw, unique: new Set(values).size }));",
  ].join("\n");
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (r.status !== 0) throw new Error(`counting the runtime exports failed:\n${r.stderr}`);
  return JSON.parse(r.stdout);
})();

describe("exports", () => {
  const react = declared("react", REACT);

  it.each(REACT)("%s: built runtime exports == built .d.ts value exports", async (n) => {
    const mod = await import(js("react", n));
    expect(react[n].length).toBeGreaterThan(0);
    expect(Object.keys(mod).sort()).toEqual(react[n]);
  });

  it("the root exports the binding and what an app needs of core; /format exports useFormat", () => {
    expect(react.index).toEqual(
      [
        "I18nHandover",
        "I18nProvider",
        "T",
        "useI18n",
        "useLocale",
        // core's, re-exported: an app imports one package
        "createI18n",
        "handover",
        "negotiate",
        "cdn",
        "api",
        "createCatalogStore",
        "detect",
        "persist",
        "devtools",
        "formatNumber",
        "formatCurrency",
        "formatDate",
        "formatDateRange",
        "formatRelativeTime",
        "formatList",
        "displayName",
      ].sort(),
    );
    expect(react.format).toEqual(["useFormat"]);
    expect(react.internal).toEqual(["useCommit", "useOuterI18n"]);
  });

  it("package.json `exports` lists exactly the build entries, each with types, development and default", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
    expect(Object.keys(pkg.exports).sort()).toEqual(
      REACT.map((n) => (n === "index" ? "." : `./${n}`)).sort(),
    );
    for (const [sub, target] of Object.entries(pkg.exports as Record<string, unknown>)) {
      const base = sub === "." ? "index" : sub.slice(2);
      const file = `./dist/comvi-react${base === "index" ? "" : `-${base}`}`;
      expect(target).toEqual({
        types: `./dist/${base}.d.ts`,
        development: `${file}.dev.js`,
        default: `${file}.js`,
      });
    }
  });

  it(`at most 60 runtime implementations across the core and react entries: ${counts.raw} (entry, name) exports, ${counts.unique} unique`, () => {
    // Reported, not capped: the (entry, name) count. Capped (the owner's figure): the
    // implementations, a re-export of core's function from a react entry counted once.
    console.info(
      `@comvi/core + @comvi/react: ${counts.raw} (entry, name) runtime exports, ${counts.unique} unique implementations`,
    );
    expect(counts.unique).toBeGreaterThan(40);
    expect(counts.unique).toBeLessThanOrEqual(60);
    expect(counts.raw).toBeGreaterThanOrEqual(counts.unique);
  });

  it("re-exports core's own functions (one instance seam), never a copy", () => {
    // Statically: the tests alias @comvi/core to its source, so identity is not observable here.
    const root = fs.readFileSync(js("react", "index"), "utf8");
    expect(root).toMatch(/import \{ createI18n, negotiate \} from "@comvi\/core";/);
    const core = new Set(
      [...root.matchAll(/import \{([^}]*)\} from "@comvi\/core[^"]*";/g)].flatMap((m) =>
        m[1].split(",").map((x) => x.trim()),
      ),
    );
    const own = new Set(["I18nHandover", "I18nProvider", "T", "useI18n", "useLocale"]);
    for (const name of react.index) if (!own.has(name)) expect(core).toContain(name);
    for (const f of fs.readdirSync(path.join(ROOT, "dist"), { recursive: true, encoding: "utf8" }))
      if (f.endsWith(".js"))
        for (const name of core)
          expect(fs.readFileSync(path.join(ROOT, "dist", f), "utf8")).not.toMatch(
            new RegExp(`\\b(?:const|let|var|function)\\s+${name}\\b`),
          );
  });
});

describe("the build", () => {
  const files = fs
    .readdirSync(path.join(ROOT, "dist"), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".js"))
    .map((f) => path.join(ROOT, "dist", f));

  it('starts every chunk with "use client"', () => {
    expect(files.length).toBeGreaterThanOrEqual(6);
    for (const f of files)
      expect(fs.readFileSync(f, "utf8").startsWith('"use client";\n')).toBe(true);
  });

  it("keeps diagnostics out of the production files and in the development ones", () => {
    const text = (dev: boolean) =>
      files
        .filter((f) => f.endsWith(".dev.js") === dev)
        .map((f) => fs.readFileSync(f, "utf8"))
        .join("");
    // one exception, the stable production error of a missing provider (two copies): a code,
    // no sentence (release review)
    // The package name is the reporter's (`[@comvi/react]`, or `[@comvi/next]` in a Next app).
    const prod = text(false);
    expect(prod).toContain("] two copies? (no_provider)");
    expect(prod).not.toContain("[@comvi/react]");
    expect(prod).not.toContain("no <I18nProvider> above");
    expect(prod).not.toContain("on the bound <T>");
    expect(text(true)).toContain("] no <I18nProvider> above this component");
    expect(text(true)).toContain("on the bound <T> of useI18n");
  });

  it("has no class and no #private in the binding (contract, as core)", () => {
    for (const f of files) expect(fs.readFileSync(f, "utf8")).not.toMatch(/\bclass\s|#\w+\s*[=(;]/);
  });
});

describe("error messages (0.7 error-stems)", () => {
  /**
   * The message of every `Error`, `TypeError`, `RangeError`… the source constructs, read from
   * the syntax tree (not by a pattern over literals, which a message not opening with `[` would
   * escape): each leaf of the first argument — both arms of a condition, the development arm
   * of `__DEV__ ? … : …` only — with `null` for a leaf that is no string literal.
   */
  const messages: { at: string; text: string | null }[] = [];
  // Every production source, in subdirectories too: a new folder is scanned the day it is added.
  const sources = (fs.readdirSync(path.join(ROOT, "src"), { recursive: true }) as string[])
    .filter((f) => /\.tsx?$/.test(f) && !/\.d\.ts$/.test(f))
    .sort();
  for (const f of sources) {
    const file = path.join(ROOT, "src", f);
    const sf = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest);
    const leaves = (e: import("typescript").Expression): (string | null)[] => {
      while (ts.isParenthesizedExpression(e)) e = e.expression;
      if (ts.isConditionalExpression(e))
        return e.condition.getText(sf) === "__DEV__"
          ? leaves(e.whenTrue)
          : [...leaves(e.whenTrue), ...leaves(e.whenFalse)];
      if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return [e.text];
      // `[${named(B)}] …`: this binding's name, or the adapter's built on it (@comvi/next).
      if (ts.isTemplateExpression(e))
        return [
          e.head.text === "[" &&
          /^named\((B|"@comvi\/react")\)$/.test(e.templateSpans[0]?.expression.getText(sf) ?? "")
            ? `[\${named}${e.templateSpans[0].literal.text}`
            : e.head.text,
        ];
      return [null];
    };
    const visit = (n: import("typescript").Node) => {
      if (
        (ts.isCallExpression(n) || ts.isNewExpression(n)) &&
        ts.isIdentifier(n.expression) &&
        /^[A-Z]\w*Error$|^Error$/.test(n.expression.text)
      ) {
        const at = `${f}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;
        const arg = n.arguments?.[0];
        for (const text of arg ? leaves(arg) : [null]) messages.push({ at, text });
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }

  it("finds the messages it checks", () => expect(messages.length).toBeGreaterThanOrEqual(3));

  it("opens every thrown message with [@comvi/react] (or the reporter's name), never the anonymous [i18n]", () => {
    const bad = messages.filter(
      (m) => !m.text?.startsWith("[@comvi/react] ") && !m.text?.startsWith("[${named}] "),
    );
    expect(bad).toEqual([]);
  });
});
