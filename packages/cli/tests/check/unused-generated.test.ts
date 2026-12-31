import { promises as fs } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findUnusedKeys } from "../../src/core/UnusedKeys";
import { makeTempDir, removeTempDirs } from "../helpers";

/**
 * Random small programs of a few files, run with a `t()` that records what it is asked for, then
 * read by the scanner. No key a program asked for may be called unused, whatever way it was put
 * together and wherever its translator comes from.
 */

const PARTS = ["aa", "bb", "1", "2"];
const NAMESPACES = ["default", "shop"];
/** Every key of one, two and three parts, in both namespaces. */
const KEYS = PARTS.flatMap((a) => [
  a,
  ...PARTS.flatMap((b) => [`${a}.${b}`, ...PARTS.map((c) => `${a}.${b}.${c}`)]),
]);

/** Mulberry32: the same programs on every run. */
function randomOf(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Files by name: the last one is the program, the others are what it may import. */
type Program = [name: string, code: string][];

/** Writes one program. `coin()` and `count()` are what only the run knows. */
function programOf(random: () => number): Program {
  const lines: string[] = [];
  let names = 0;
  const texts: string[] = [];
  const translators: string[] = [];
  const pick = <V>(list: readonly V[]): V => list[Math.floor(random() * list.length)];
  const name = (kind: string) => `${kind}${names++}`;
  const part = () => JSON.stringify(pick(PARTS));

  /** An expression that is a text of one part or more. */
  const text = (depth: number): string => {
    const leaves = [
      part,
      () => JSON.stringify(`${pick(PARTS)}.${pick(PARTS)}`),
      () => (texts.length > 0 ? pick(texts) : part()),
    ];
    if (depth === 0) return pick(leaves)();
    const less = () => text(depth - 1);
    return pick([
      ...leaves,
      () => `(coin() ? ${less()} : ${less()})`,
      () => `(coin() && ${less()} || ${less()})`,
      () => `\`\${${less()}}.\${${less()}}\``,
      () => `\`${pick(PARTS)}.\${${less()}}\``,
      () => `\`${pick(PARTS)}.\${count() + 1}\``,
      () => `(${less()} + "." + ${less()})`,
      () => `(${less()} + "." + (count() + 1))`,
      () => `[${less()}, ${less()}].join(".")`,
      () => `[${less()}, ${less()}].slice(1)[0]`,
      () => `[${less()}, ${less()}][count()]`,
      () => `({ x: ${less()}, y: ${less()} })[coin() ? "x" : "y"]`,
      () => `({ x: ${less()}, ...{ x: ${less()} } }).x`,
      () => `(() => ${less()})()`,
      () => `((x, y = ${less()}) => y)(${less()})`,
      () => `${less()}.replace("aa", "bb")`,
      () => `String(${less()})`,
    ])();
  };

  const namespace = () =>
    pick([
      () => `"shop"`,
      () => `"default"`,
      () => `undefined`,
      () => `(coin() ? "shop" : undefined)`,
      () => `(coin() ? "shop" : "default")`,
      () => `["shop", "default"][count() % 2]`,
      () => `(coin() && "shop" || undefined)`,
      () => `""`,
      () => `(coin() ? "shop" : "")`,
    ])();

  const options = () =>
    pick([
      () => "",
      () => "",
      () => "",
      () => `, { ns: ${namespace()} }`,
      () => `, { ["n" + "s"]: ${namespace()} }`,
      () => `, coin() ? { ns: ${namespace()} } : undefined`,
      () => `, { n: 1, ...{ ns: ${namespace()} } }`,
      () => `, { ns: "shop", n: 1 }`,
    ])();

  const translator = () => (translators.length > 0 ? pick(translators) : "useI18n().t");
  const declare = (list: string[], made: string, value: string) => {
    lines.push(`const ${made} = ${value};`);
    list.push(made);
  };

  /** Another file: a translator, one under a second name, a function that gives one, a default. */
  const library = random() < 0.5 ? "a-shop" : "z-shop";
  const camelized = library.replace("-s", "S");
  const given = () =>
    pick([
      () => `i18n.ns(${namespace()})`,
      () => `useI18n(${namespace()}).t`,
      () => "i18n.t",
      () => "i18n.t.bind(i18n)",
    ])();
  const exported = [
    `export const one = ${given()};`,
    `const inner = ${given()}; export { inner as two };`,
    pick([
      () => `export const useThree = () => ${given()};`,
      () => `export function useThree() { return ${given()}; }`,
    ])(),
    `export default ${given()};`,
  ].join("\n");
  const statements: (() => void)[] = [
    () => {
      const [made, all] = [name("i"), name("all")];
      const from = pick([`./${library}`, "./many", `@/${library}`]);
      lines.push(
        pick([
          () => `import { one as ${made} } from "${from}";`,
          () => `import { two as ${made} } from "${from}";`,
          () => `import { one as ${made} } from "#imports";`,
          () => `import { useThree as ${made}u } from "${from}"; const ${made} = ${made}u();`,
          () => `import ${made} from "./${library}";`,
          () => `import * as ${all} from "${from}"; const ${made} = ${all}.two;`,
          () =>
            `import * as ${all} from "${from}"; const ${made} = ${all}[coin() ? "one" : "two"];`,
          // What a framework imports by itself.
          () => `const ${made} = one;`,
          () => `const ${made} = useThree();`,
          () => `const ${made} = ${camelized};`,
        ])(),
      );
      translators.push(made);
    },
    () => {
      const [a, b, c] = [name("g"), name("g"), name("g")];
      lines.push(
        `let ${a} = ${translator()}, ${b} = ${translator()}, ${c} = ${translator()};`,
        `${pick([a, b, c])}(${text(1)});`,
        `for (let n = count() * 3; n > 0; n--) { ${a} = ${b}; ${b} = ${c}; ${c} = ${a}; }`,
      );
      translators.push(a, b, c);
    },
    () => {
      const made = name("p");
      lines.push(
        `const ${made} = ${translator()}.bind(null, ${text(1)});`,
        pick([`${made}();`, `${made}({ ns: ${namespace()} });`]),
      );
    },
    () => {
      const [made, own] = [name("o"), translator()];
      lines.push(`const ${made} = { ns: ${namespace()} };`, `${own}(${text(1)}, ${made});`);
      if (random() < 0.5) lines.push(`((f, p) => f(${text(1)}, p))(${translator()}, ${made});`);
      if (random() < 0.3) lines.push(`${made}.ns = ${namespace()};`);
      lines.push(`${translator()}(${text(1)}, ${made});`);
    },
    () => declare(texts, name("s"), text(2)),
    () => {
      const made = name("l");
      lines.push(`let ${made} = ${text(1)};`, `if (coin()) ${made} = ${text(1)};`);
      if (random() < 0.5) lines.push(`${made} = ${made} + "." + ${text(0)};`);
      if (random() < 0.3) lines.push(`${made} += "." + ${text(0)};`);
      texts.push(made);
    },
    () => {
      const list = name("a");
      lines.push(`const ${list} = [${text(1)}, ${text(1)}];`);
      const change = pick([
        `${list}.push(${text(1)});`,
        `((x) => { x[0] = ${text(1)}; })(${list});`,
        `${list}[1] = ${text(1)};`,
        `const ${list}b = ${list}; ${list}b[0] = ${text(1)};`,
        "",
        "",
      ]);
      lines.push(change);
      lines.push(
        pick([
          () => `${list}.map((x) => ${translator()}(x${options()}));`,
          () => `${list}.map((x) => ${translator()}("aa." + x${options()}));`,
          () => `for (const x of ${list}) ${translator()}(x${options()});`,
          () => `for (const x of ${list}) ${translator()}(\`\${x}.\${count()}\`);`,
          () => `${list}.filter(coin).forEach((x) => ${translator()}(x));`,
        ])(),
      );
      texts.push(`${list}[0]`);
    },
    () => {
      const map = name("m");
      lines.push(`const ${map} = { x: ${text(1)}, y: { z: ${text(1)} } };`);
      const change = pick([
        `${map}.x = ${text(1)};`,
        `Object.assign(${map}, { x: ${text(1)} });`,
        `${map}.y.z = ${text(1)};`,
        `((m) => { m.z = ${text(1)}; })(${map}.y);`,
        "",
        "",
      ]);
      lines.push(change);
      texts.push(`${map}.x`, `${map}.y.z`, `${map}[coin() ? "x" : "x"]`);
    },
    () => {
      const row = name("r");
      lines.push(`const ${row} = [{ label: ${text(1)} }, { label: ${text(1)} }];`);
      if (random() < 0.4) lines.push(`${row}.forEach((x) => { x.label = ${text(1)}; });`);
      lines.push(
        pick([
          () => `${row}.map((x) => ${translator()}(x.label${options()}));`,
          () => `for (const { label = ${text(0)} } of ${row}) ${translator()}(label);`,
        ])(),
      );
    },
    () => {
      const made = name("t");
      const ns = random() < 0.4 ? "" : namespace();
      lines.push(
        pick([
          () => `const { t: ${made} } = useI18n(${ns});`,
          () => `const ${made} = useI18n(${ns}).t;`,
          () => `const { i18n: { t: ${made} } } = useI18n(${ns});`,
          () => `const ${made} = i18n.ns(${ns || `"shop"`});`,
          () => `const ${made} = i18n.t.bind(i18n);`,
          () => `const { t: ${made} } = i18n;`,
          () => `const ${made} = coin() ? useI18n(${ns}).t : useI18n().t;`,
          () => `let ${made} = i18n.t; if (coin()) ${made} = useI18n(${ns}).t;`,
          () => `const ${made}u = () => useI18n(${ns}); const { t: ${made} } = ${made}u();`,
          () => `const [${made}] = [useI18n(${ns}).t];`,
          () => `const { x: ${made} } = { x: useI18n(${ns}).t };`,
          () => `const ${made} = (k, p) => useI18n(${ns}).t(k, p);`,
          () => `var ${made} = i18n.t; if (coin()) { var ${made} = useI18n(${ns}).t; }`,
        ])(),
      );
      translators.push(made);
    },
    () => lines.push(`((f) => f(${text(1)}${options()}))(${translator()});`),
    () => lines.push(`[${text(1)}, ${text(1)}].forEach((x) => ${translator()}(x));`),
    () => lines.push(`${translator()}(...[${text(1)}, { ns: ${namespace()} }]);`),
    () => lines.push(`${translator()}.call(null, ${text(1)}${options()});`),
    () => lines.push(`{ const t = ${translator()}; t(${text(2)}${options()}); }`),
    () => lines.push(`i18n.has(${text(1)}${options()});`),
  ];
  const ask = () => lines.push(`${translator()}(${text(2)}${options()});`);

  const length = 3 + Math.floor(random() * 5);
  for (let i = 0; i < length; i++) (random() < 0.7 ? pick(statements) : ask)();
  ask();
  return [
    [`${library}.js`, exported],
    ["many.js", `export * from "./${library}";`],
    ["main.js", lines.filter(Boolean).join("\n")],
  ];
}

/** The files as one script: `library` holds what they export, and is what a bare name finds. */
function scriptOf(program: Program): string {
  const run = program.map(([name, code]) =>
    code
      .replace(/^export default (.*);$/m, (_, value) => {
        const own = name.replace(/-s(.*)\.js$/, "S$1");
        return `library.default = library.${own} = ${value};`;
      })
      .replace(/^export const (\w+) =/gm, "library.$1 =")
      .replace(/^export function (\w+)/gm, "library.$1 = function")
      .replace(/export \{ (\w+) as (\w+) \};/g, "library.$2 = $1;")
      .replace(/^export \* .*$/gm, "")
      .replace(/import \{ (\w+) as (\w+) \} from "[^"]*";/g, "const { $1: $2 } = library;")
      .replace(/import \* as (\w+) from "[^"]*";/g, "const $1 = library;")
      .replace(/import (\w+) from "[^"]*";/g, "const $1 = library.default;"),
  );
  return `const library = {}; with (library) { ${run.map((code) => `{ ${code} }`).join("\n")} }`;
}

/** Runs the program a few times. Returns every key it asked for, as the report names keys. */
function askedBy(program: Program, random: () => number): Set<string> {
  const asked = new Set<string>();
  const translatorOf = (own: string) => (key: unknown, params?: { ns?: string }) => {
    const namespace = params?.ns || own;
    asked.add(namespace === "default" ? String(key) : `${namespace}:${String(key)}`);
    return "";
  };
  const i18n = {
    t: translatorOf("default"),
    has: translatorOf("default"),
    ns: (name?: string) => translatorOf(name || "default"),
  };
  const useI18n = (name?: string) => ({ t: translatorOf(name || "default"), i18n });
  const run = new Function("useI18n", "i18n", "coin", "count", scriptOf(program));
  for (let i = 0; i < 12; i++)
    run(
      useI18n,
      i18n,
      () => random() < 0.5,
      () => Math.floor(random() * 2),
    );
  return asked;
}

describe("generated programs", () => {
  let dir: string;
  beforeAll(async () => {
    dir = await makeTempDir("comvi-unused-generated");
  });
  afterAll(removeTempDirs);

  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    "250 programs of seed %i → no key a program asked for is called unused",
    async (seed) => {
      const random = randomOf(seed);
      const wrong: { program: Program; keys: string[] }[] = [];
      let unusedInAll = 0;
      for (let i = 0; i < 250; i++) {
        const program = programOf(random);
        const asked = askedBy(program, random);
        const own = join(dir, `${seed}-${i}`);
        await fs.mkdir(own);
        for (const [name, code] of program) await fs.writeFile(join(own, name), code);

        const report = await findUnusedKeys({
          keys: Object.fromEntries(NAMESPACES.map((namespace) => [namespace, KEYS])),
          files: program.map(([name]) => join(own, name)).sort(),
          base: dir,
          keep: [],
          catalogs: new Map(),
        });

        expect(report.unread).toEqual([]);
        const keys = report.unused.filter((key) => asked.has(key));
        if (keys.length > 0) wrong.push({ program, keys });
        unusedInAll += report.unused.length;
      }

      expect(wrong).toEqual([]);
      // Not by calling nothing unused.
      expect(unusedInAll).toBeGreaterThan(1000);
    },
    60_000,
  );
});
