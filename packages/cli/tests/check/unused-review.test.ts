import { promises as fs } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findUnusedKeys, type UnusedKeysReport } from "../../src/core/UnusedKeys";
import { listSourceFiles } from "../../src/core/SourceFiles";
import { makeTempDir, removeTempDirs } from "../helpers";

/** Code whose keys a first version of the scanner called unused, or could not read at all. */

const PACKAGES = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
let dir: string;

beforeEach(async () => {
  dir = await makeTempDir("comvi-unused-review");
  await fs.mkdir(join(dir, "node_modules"));
  for (const name of ["vue", "svelte"]) {
    const { resolve: find } = createRequire(join(PACKAGES, name, "package.json"));
    const from = dirname(find(`${name}/package.json`));
    await fs.symlink(from, join(dir, "node_modules", name), "junction");
  }
});
afterEach(removeTempDirs);

type Keys = Record<string, string[]>;
/** `title` and `x` in two namespaces. */
const TWO: Keys = { default: ["title", "x"], shop: ["title", "x"] };

async function find(keys: Keys, files: Record<string, string>): Promise<UnusedKeysReport> {
  for (const [path, text] of Object.entries(files)) await fs.writeFile(join(dir, path), text);
  const found = await listSourceFiles({ src: ["."], exclude: [], base: dir, skip: [] });
  return findUnusedKeys({ keys, files: found, base: dir, keep: [] });
}

async function verdict(keys: Keys, file: string, code: string) {
  const { unused, possiblyUsed, unread } = await find(keys, { [file]: code });
  expect(unread).toEqual([]);
  return { unused, possibly: possiblyUsed.map(({ key }) => key) };
}

describe("a key put together", () => {
  const keys = { default: ["status.new", "status.old", "x"] };

  it.each([
    ["a sum of numbers", "app.ts", "rows.map((_, i) => t(`status.${i + 1}`));"],
    ["a boolean", "app.ts", "t(`status.${true}`);"],
    ["a slice", "app.ts", `const [s] = ["old", "new"].slice(1); render(\`status.\${s}\`);`],
    ["a filter", "app.ts", `const [s] = ["old", "new"].filter(ok); render(\`status.\${s}\`);`],
    ["a reverse", "app.ts", `const [s] = ["old", "new"].reverse(); render(\`status.\${s}\`);`],
    ["a slice of a text", "app.ts", 'render(`status.${"xnew".slice(1)}`);'],
    ["a shift", "app.ts", `const l = ["old", "new"]; l.shift(); render("status." + l[0]);`],
    [
      "an addition to a variable",
      "app.ts",
      `let key = base; key += ".new"; key += ".old"; f(key);`,
    ],
    ["a template in Astro", "page.astro", "<h1>{t(`status.${state}`)}</h1>"],
  ])("by %s → every key it may give is in doubt", async (_, file, code) => {
    expect(await verdict(keys, file, code)).toEqual({
      unused: ["x"],
      possibly: ["status.new", "status.old"],
    });
  });

  it("by a sum in a file read as text → any key is in doubt", async () => {
    expect(await verdict(keys, "page.mdx", `# {t("status." + state)}`)).toEqual({
      unused: [],
      possibly: ["status.new", "status.old", "x"],
    });
  });

  it("from a path of an imported catalog → the keys under it are in doubt", async () => {
    const code = `import en from "./en.json"; const title = en.nav[page];`;

    expect(await verdict({ default: ["nav.a", "nav.b.c", "x"] }, "app.ts", code)).toEqual({
      unused: ["x"],
      possibly: ["nav.a", "nav.b.c"],
    });
  });

  it("from a value that takes itself in → any key is in doubt", async () => {
    const code = `let path = "title"; if (nested) path = path + "/child"; i18n.t(path);`;

    expect(await verdict(TWO, "app.ts", code)).toEqual({
      unused: ["shop:x"],
      possibly: ["shop:title", "title", "x"],
    });
  });
});

describe("the namespace of a call", () => {
  it.each([
    [
      "useI18n(flag ? ns : undefined)",
      `const { t } = useI18n(flag ? "shop" : undefined); t("title");`,
      ["shop:x", "x"],
      [],
    ],
    [
      "useI18n(flag && ns)",
      `const { t } = useI18n(flag && "shop"); t("title");`,
      ["shop:x", "x"],
      [],
    ],
    [
      "{ ns: undefined } of a bound t",
      `const { t } = useI18n("shop"); t("title", { ns: undefined });`,
      ["shop:x", "x"],
      ["title"],
    ],
    [
      "useTranslation(event, { ns: undefined })",
      `const { t } = await useTranslation(event, { ns: undefined }); t("title");`,
      ["shop:x", "x"],
      ["shop:title"],
    ],
    [
      "options that may be undefined",
      `const { t } = useI18n(); t(key, inShop ? { ns: "shop" } : undefined);`,
      [],
      ["shop:title", "shop:x", "title", "x"],
    ],
    [
      "a computed option",
      `const { t } = useI18n(); const field = "ns"; t("title", { [field]: "shop" });`,
      ["shop:x", "x"],
      [],
    ],
    [
      "an alias of i18n.ns()",
      `const { i18n } = useI18n(); const translate = i18n.ns("shop"); translate(item.key);`,
      ["title", "x"],
      ["shop:title", "shop:x"],
    ],
    [
      "one of two translators",
      `const { t } = useI18n(); const { t: shop } = useI18n("shop"); (is ? shop : t)(item.key);`,
      [],
      ["shop:title", "shop:x", "title", "x"],
    ],
    [
      "a bound t",
      `const i18n = createI18n({}); const tr = i18n.t.bind(i18n); tr("title");`,
      ["shop:x", "x"],
      ["shop:title"],
    ],
    [
      "destructured server hooks",
      `const getI18n = createGetI18n({}); const { bindServerHooks } = getI18n;
       const { t } = await bindServerHooks({ locale, ns: "shop" }); t(key);`,
      ["title", "x"],
      ["shop:title", "shop:x"],
    ],
    [
      "a bound <T> with an ns it ignores",
      `const { T } = useI18n("shop"); <T ns="other" i18nKey="title" />;`,
      ["shop:x", "x"],
      ["title"],
    ],
    [
      "props spread after the key of a bound <T>",
      `const { T } = useI18n("shop"); <T i18nKey="title" {...props} />;`,
      ["x"],
      ["shop:x", "title"],
    ],
    [
      "props spread before a property i18nKey",
      `const props = { ...options, i18nKey: "title" };`,
      ["shop:x", "x"],
      [],
    ],
  ])("%s", async (_, code, unused, possibly) => {
    expect(await verdict(TWO, "app.tsx", code)).toEqual({ unused, possibly });
  });

  it("a returned { t } → a parameter t elsewhere is no translator", async () => {
    const code = `
      function useUi() { const { t } = useI18n("shop"); return { t }; }
      const ease = (t: number) => Math.sin(t);`;

    expect(await verdict(TWO, "app.ts", code)).toEqual({
      unused: ["title", "x"],
      possibly: ["shop:title", "shop:x"],
    });
  });
});

describe("the scope of a name", () => {
  it.each([
    ["Vue", "A.vue", `<template><p v-for="{ a = t('title') } in rows">{{ a }}</p></template>`],
    ["Svelte", "A.svelte", `{#each rows as { a = t("title") }}{a}{/each}`],
    ["for of", "a.ts", `for (const { a = t("title") } of rows) show(a);`],
  ])("%s: a default inside a loop pattern → read", async (_, file, code) => {
    expect(await verdict({ default: ["title", "x"] }, file, code)).toEqual({
      unused: ["x"],
      possibly: [],
    });
  });

  it.each([
    [
      "Svelte",
      "A.svelte",
      `<script module>const KEY = "old"; export const label = (ui) => ui.t(KEY);</script>
       <script>const KEY = "new"; const shop = useI18n("shop");</script><p>{shop.t(KEY)}</p>`,
    ],
    [
      "Vue",
      "A.vue",
      `<script>const KEY = "old"; export const label = (ui) => ui.t(KEY);</script>
       <script setup>const KEY = "new"; const shop = useI18n("shop");</script>
       <template><p>{{ shop.t(KEY) }}</p></template>`,
    ],
  ])("%s: a name of both scripts → each keeps its own", async (_, file, code) => {
    const keys = { default: ["new", "old", "x"], shop: ["new", "old", "x"] };

    expect(await verdict(keys, file, code)).toEqual({
      unused: ["shop:x", "x"],
      possibly: ["new"],
    });
  });

  it("Vue without setup → the template does not see a constant of the script", async () => {
    const code = `
      <script>const key = "old"; export default { data: () => ({ key: load() }) };</script>
      <template><p>{{ $t(key) }}</p></template>`;

    expect(await verdict({ default: ["new", "old"] }, "A.vue", code)).toEqual({
      unused: [],
      possibly: ["new", "old"],
    });
  });
});

describe("a template in another file", () => {
  it("HTML → read with the script, and as text for what else may load it", async () => {
    await fs.writeFile(join(dir, "view.html"), `<p>{{ $t(KEY) }}</p>`);
    const code = `<script setup>const KEY = "title";</script><template src="./view.html" />`;

    expect(await verdict({ default: ["title", "x"] }, "A.vue", code)).toEqual({
      unused: [],
      possibly: ["x"],
    });
  });

  it.each([
    [`<template src="./view.pug" lang="pug"></template>`, "the template ./view.pug is not HTML"],
    [`<template src="./gone.html"></template>`, "the template ./gone.html cannot be read"],
  ])("%s → unread", async (code, message) => {
    const report = await find({ default: ["title"] }, { "A.vue": code });

    expect(report.unused).toEqual([]);
    expect(report.unread).toEqual([{ file: "A.vue", line: 1, message }]);
  });
});

describe("code no one writes by hand", () => {
  it("functions of two files that return each other → the scan ends", async () => {
    const files = {
      "a.ts": `import { b } from "./b"; export const a = () => (x ? b : useI18n("shop"));`,
      "b.ts": `import { a } from "./a"; export const b = () => a;`,
      "c.ts": `import { a } from "./a"; a()()().t("title");`,
    };

    const { unused, possiblyUsed } = await find(TWO, files);

    expect(unused).toEqual([]);
    expect(possiblyUsed.map(({ key }) => key)).toEqual(["shop:x", "x"]);
  });

  it("a sum of ten thousand parts → read", async () => {
    const code = `t("title"); const big = ${Array(10_000).fill(`"part"`).join(" + ")};`;

    expect(await verdict({ default: ["title", "x"] }, "a.js", code)).toEqual({
      unused: ["x"],
      possibly: [],
    });
  });

  it.each([
    ["the parser", `${"if (a) {} else ".repeat(20_000)}{}`, /^Maximum call stack/],
    ["the scan", `a${".b".repeat(50_000)};`, /^cannot be analysed: Maximum call stack/],
  ])("more nesting than the stack of %s holds → unread, not a crash", async (_, code, message) => {
    const report = await find({ default: ["title"] }, { "a.js": code, "b.js": "go();" });

    expect(report.files).toBe(2);
    expect(report.unused).toEqual([]);
    expect(report.unread).toEqual([{ file: "a.js", message: expect.stringMatching(message) }]);
  });

  it.each([
    [`const n = 1; const n = 2; t("title");`],
    [`let row; for (row of rows) t("title"); for (const i in rows) go(i);`],
    [`const { [name]: own, ...rest } = load({ label: t("title") }); rest.list.includes(own);`],
    [`class A { label: string; #own = t("title"); static { go(); } }`],
    [`class A { @tracked accessor title = t("title"); }`],
    [`abstract class A { abstract go(): void; label(): string; label() { return t("title"); } }`],
    [`declare function f(x: string): void; namespace N { export const a = t("title"); }`],
    [`let title = t("title"); ({ title, ...rest } = load()); [title = "y"] = rows;`],
    [`label: for (;;) { break label; } import.meta.url; t?.("title");`],
  ])("%s → read", async (code) => {
    expect(await verdict({ default: ["title", "x"] }, "a.ts", code)).toEqual({
      unused: ["x"],
      possibly: [],
    });
  });

  it("a minified line of HTML → its dynamic calls are placed on their lines", async () => {
    const report = await find({ default: ["title"] }, { "a.html": "<p>\n\n<script>t(e)</script>" });

    expect(report.possiblyUsed).toEqual([
      { key: "title", reason: "dynamic", file: "a.html", line: 3, pattern: "*" },
    ]);
  });
});
