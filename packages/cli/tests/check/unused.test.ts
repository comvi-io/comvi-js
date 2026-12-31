import { promises as fs } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findUnusedKeys, type UnusedKeysReport } from "../../src/core/UnusedKeys";
import { listSourceFiles } from "../../src/core/SourceFiles";
import { makeTempDir, removeTempDirs } from "../helpers";

const PACKAGES = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

/** Links a framework this repository has installed into the app, as its own install would. */
async function install(dir: string, name: "vue" | "svelte"): Promise<void> {
  const require = createRequire(join(PACKAGES, name, "package.json"));
  await fs.mkdir(join(dir, "node_modules"), { recursive: true });
  await fs.symlink(
    dirname(require.resolve(`${name}/package.json`)),
    join(dir, "node_modules", name),
    "junction",
  );
}

let dir: string;

beforeEach(async () => {
  dir = await makeTempDir("comvi-unused");
});
afterEach(removeTempDirs);

async function find(
  keys: Record<string, string[]>,
  files: Record<string, string>,
  keep: string[] = [],
): Promise<UnusedKeysReport> {
  for (const [path, text] of Object.entries(files)) {
    await fs.mkdir(dirname(join(dir, path)), { recursive: true });
    await fs.writeFile(join(dir, path), text);
  }
  const found = await listSourceFiles({ src: ["."], exclude: [], base: dir, skip: [] });
  return findUnusedKeys({ keys, files: found, base: dir, keep });
}

/** `unused` and `possibly` of one app, for the tables. */
async function verdict(keys: Record<string, string[]>, files: Record<string, string>) {
  const { unused, possiblyUsed } = await find(keys, files);
  return { unused, possibly: possiblyUsed.map(({ key }) => key) };
}

describe("a key the code reads", () => {
  it.each([
    ["t()", `t("a.b");`],
    ["$t()", `this.$t("a.b");`],
    ["an optional call", `t?.("a.b");`],
    ["i18n.t()", `i18n.t("a.b", { n: 1 });`],
    ["i18n.has()", `if (i18n.has("a.b")) go();`],
    ["a template without parts", "t(`a.b`);"],
    ["a concatenation of texts", `t("a." + "b");`],
    ["both sides of a ternary", `t(open ? "a.b" : "a.b");`],
    ["a default", `t(x && "a.b");`],
    ["a const of the file", `const KEY = "a.b"; t(KEY);`],
    ["a map of keys", `const KEYS = { title: "a.b" } as const; t(KEYS.title);`],
    ["a list of keys", `for (const key of ["a.b"]) t(key);`],
    ["items of a list", `const TABS = [{ label: "a.b" }]; TABS.map((tab) => t(tab.label));`],
    ["a part from a list", "['b'].map((name) => t(`a.${name}`));"],
    [
      "a fixed list given to a function",
      "const all = ['b'] as const; log(all); all.map((s) => t(`a.${s}`));",
    ],
    [
      "a list that is only printed",
      "const all = ['b']; console.log(all); all.map((s) => t(`a.${s}`));",
    ],
    ["Object.entries", `for (const [, key] of Object.entries({ x: "a.b" })) t(key);`],
    ["Object.keys", `Object.keys({ b: 1 }).forEach((name) => t("a." + name));`],
    ["a helper", `const keyOf = (n) => (n ? "a.b" : "a.b"); t(keyOf(x));`],
    ["an enum", `enum Key { Title = "a.b" } t(Key.Title);`],
    ["a variable set later", `let key; if (x) key = "a.b"; t(key);`],
    ["a renamed t", `const { t: tr } = useI18n(); tr("a.b");`],
    ["an alias of t", `const tr = i18n.t; tr("a.b");`],
    ["a cast", `t("a.b" as Key);`],
    ["a list mapped by t", `const { t } = useI18n(); ["a.b"].map(t);`],
  ])("%s → used", async (_, code) => {
    expect(await verdict({ default: ["a.b", "a.c"] }, { "app.ts": code })).toEqual({
      unused: ["a.c"],
      possibly: [],
    });
  });

  it.each([
    ["<T i18nKey>", `import { T } from "@comvi/react"; <T i18nKey="a.b" />;`],
    ["<T i18nKey={…}>", `import { T } from "@comvi/react"; <T i18nKey={x ? "a.b" : "a.b"} />;`],
    ["a bound T", `const { T: Rich } = useI18n(); <Rich i18nKey="a.b" />;`],
    ["createElement(T)", `createElement(T, { i18nKey: "a.b" });`],
    ["Solid's <For>", `<For each={["a.b"]}>{(key) => t(key)}</For>;`],
    ["Solid's <Index>", `<Index each={["a.b"]}>{(key) => t(key())}</Index>;`],
    ["useMemo", `const key = useMemo(() => (x ? "a.b" : "a.b"), [x]); t(key);`],
  ])("%s → used", async (_, code) => {
    expect(await verdict({ default: ["a.b", "a.c"] }, { "app.tsx": code })).toEqual({
      unused: ["a.c"],
      possibly: [],
    });
  });

  it.each([
    ["./keys", "src/keys.ts"],
    ["./keys.js", "src/keys.ts"],
    ["./keys", "src/keys/index.ts"],
    ["@/keys", "src/keys.ts"],
  ])("a constant imported from %s (%s) → used", async (source, file) => {
    const files = {
      "src/app.ts": `import { KEYS } from "${source}"; t(KEYS.title);`,
      [file]: `export const KEYS = { title: "a.b" };`,
    };

    expect(await verdict({ default: ["a.b", "a.c"] }, files)).toEqual({
      unused: ["a.c"],
      possibly: [],
    });
  });

  it("a constant imported through a barrel → used", async () => {
    const files = {
      "app.ts": `import { TITLE } from "./all"; t(TITLE);`,
      "all.ts": `export * from "./keys";`,
      "keys.ts": `export const TITLE = "a.b";`,
    };

    expect(await verdict({ default: ["a.b", "a.c"] }, files)).toEqual({
      unused: ["a.c"],
      possibly: [],
    });
  });
});

describe("namespaces", () => {
  const keys = { default: ["title", "x"], shop: ["title", "x"], admin: ["title", "x"] };
  const allBut = (...used: string[]) =>
    ["admin:title", "admin:x", "shop:title", "shop:x", "title", "x"].filter(
      (key) => !used.includes(key),
    );

  it.each([
    ["useI18n()", `const { t } = useI18n(); t("title");`, ["title"]],
    ["useI18n(ns)", `const { t } = useI18n("shop"); t("title");`, ["shop:title"]],
    ["useI18n(const)", `const NS = "shop"; const { t } = useI18n(NS); t("title");`, ["shop:title"]],
    ["a kept result", `const shop = useI18n("shop"); shop.t("title");`, ["shop:title"]],
    ["the ns param", `const { t } = useI18n(); t("title", { ns: "shop" });`, ["shop:title"]],
    ["the instance of a hook", `const { i18n } = useI18n("shop"); i18n.t("title");`, ["title"]],
    ["createI18n()", `const i18n = createI18n({}); i18n.t("title");`, ["title"]],
    ["has() of a hook", `const { has } = useI18n("shop"); has("title");`, ["shop:title"]],
    [
      "getI18n({ ns })",
      `const getI18n = createGetI18n({}); const { t } = await getI18n({ ns: ["shop", "admin"] }); t("title");`,
      ["shop:title"],
    ],
    [
      "bindServerHooks",
      `const getI18n = createGetI18n({}); const { t } = await getI18n.bindServerHooks({ locale, ns: "shop" }); t("title");`,
      ["shop:title"],
    ],
    [
      "useTranslation(event)",
      `const { t } = await useTranslation(event, { ns: "shop" }); t("title");`,
      ["shop:title"],
    ],
    ["<T>", `import { T } from "@comvi/react"; <T i18nKey="title" />;`, ["title"]],
    [
      "<T ns>",
      `import { T } from "@comvi/react"; <T i18nKey="title" ns="shop" />;`,
      ["shop:title"],
    ],
    ["a bound T", `const { T } = useI18n("shop"); <T i18nKey="title" />;`, ["shop:title"]],
    [
      "a t from a prop",
      `const Row = ({ t }) => t("title");`,
      ["admin:title", "shop:title", "title"],
    ],
    [
      "a hook of the app",
      `import { useI18n } from "./i18n"; const { t } = useI18n(); t("title");`,
      ["admin:title", "shop:title", "title"],
    ],
  ])("%s → read from its namespace", async (_, code, used) => {
    expect(await verdict(keys, { "app.tsx": code })).toEqual({
      unused: allBut(...used),
      possibly: [],
    });
  });

  it("getI18n imported from the module that creates it → its namespace", async () => {
    const files = {
      "a-page.ts": `import { getI18n } from "./server"; const { t } = await getI18n({ ns: "shop" }); t("title");`,
      "server.ts": `export const getI18n = createGetI18n({});`,
    };

    expect(await verdict(keys, files)).toEqual({ unused: allBut("shop:title"), possibly: [] });
  });

  it("params in a variable → its own namespace is used, the others are in doubt", async () => {
    const code = `const { t } = useI18n(); const show = (params) => t("title", params);`;

    expect(await verdict(keys, { "app.ts": code })).toEqual({
      unused: ["admin:x", "shop:x", "x"],
      possibly: ["admin:title", "shop:title"],
    });
  });
});

describe("a key that cannot be read", () => {
  it("built from a known start → only the matching keys are possibly used, with the place", async () => {
    const code = "const { t } = useI18n();\n\nt(`status.${code}`);\n";

    const report = await find({ default: ["status.new", "status.old", "x"] }, { "app.ts": code });

    expect(report.unused).toEqual(["x"]);
    expect(report.possiblyUsed).toEqual([
      { key: "status.new", reason: "dynamic", file: "app.ts", line: 3, pattern: "status.*" },
      { key: "status.old", reason: "dynamic", file: "app.ts", line: 3, pattern: "status.*" },
    ]);
    expect(report.dynamic).toEqual([
      { file: "app.ts", line: 3, pattern: "status.*", namespaces: ["default"] },
    ]);
  });

  it.each([
    ["a concatenation", `t("status." + code);`],
    ["a const template", "const key = `status.${code}`; t(key);"],
    ["a helper", "function keyOf(code) { return `status.${code}`; } t(keyOf(code));"],
    ["an imported part", 'import { code } from "lib"; t(`status.${code}`);'],
    ["a changed list", "const all = ['a']; all.push(x); all.map((s) => t(`status.${s}`));"],
    [
      "a list a function may fill",
      "const all = ['a']; fill(all); all.map((s) => t(`status.${s}`));",
    ],
    [
      "a list changed under another name",
      "const all = ['a']; const same = all; same.push(x); all.map((s) => t(`status.${s}`));",
    ],
    ["a var written again in a block", "var s = 'a'; if (x) { var s = y; } t(`status.${s}`);"],
    ["a template no call takes", "render(`status.${code}`);"],
    ["a concatenation no call takes", `const map = { key: "status." + code };`],
    ["a known end no call takes", "render(`${kind}.new`);"],
  ])("%s → possibly used", async (_, code) => {
    expect(await verdict({ default: ["status.new", "x"] }, { "app.ts": code })).toEqual({
      unused: ["x"],
      possibly: ["status.new"],
    });
  });

  it.each([
    ["a variable", `const { t } = useI18n(); t(item.labelKey);`],
    ["a parameter", `const { t } = useI18n(); const label = (key) => t(key);`],
    ["a changed map", `const { t } = useI18n(); const m = { a: "x" }; m.b = load(); t(m[k]);`],
    ["has()", `const { has } = useI18n(); has(key);`],
    ["spread arguments", `const { t } = useI18n(); (...args) => t(...args);`],
    ["props spread on <T>", `const { T } = useI18n(); <T {...props} />;`],
    ["t given to unknown code", `import { f } from "lib"; const { t } = useI18n(); f(t);`],
    ["t given to a rest parameter", `const { t } = useI18n(); const f = (...fns) => 1; f(t);`],
    [
      "t given to a package function the app has a namesake of",
      `import { f } from "lib"; const { t } = useI18n(); f(t); const o = { f(x) {} };`,
    ],
    ["t bound", `const { t } = useI18n(); const f = t.bind(null);`],
  ])("wholly, by %s → the whole namespace is in doubt", async (_, code) => {
    const report = await verdict({ default: ["a", "b"], shop: ["a"] }, { "app.tsx": code });

    // `useI18n()` reads `default`; spread arguments may name any namespace.
    expect(report.possibly).toEqual(expect.arrayContaining(["a", "b"]));
    expect(report.unused).not.toContain("a");
  });

  it("wholly, in a known namespace → the other namespaces are still judged", async () => {
    const code = `const { t } = useI18n("shop"); t(key);`;

    expect(await verdict({ default: ["a"], shop: ["a"] }, { "app.ts": code })).toEqual({
      unused: ["a"],
      possibly: ["shop:a"],
    });
  });

  it("a key written in the code outside a call → possibly used, with its line", async () => {
    const code = `\ndefinePageMeta({ title: "nav.home" });`;

    const report = await find({ default: ["nav.home", "nav.old"] }, { "page.ts": code });

    expect(report.unused).toEqual(["nav.old"]);
    expect(report.possiblyUsed).toEqual([
      { key: "nav.home", reason: "text", file: "page.ts", line: 2, pattern: "nav.home" },
    ]);
  });

  it("a member of an imported catalog → possibly used", async () => {
    const code = `import en from "./locales/en.json"; show(en.nav.home);`;

    expect(await verdict({ default: ["nav.home", "nav.old"] }, { "app.ts": code })).toEqual({
      unused: ["nav.old"],
      possibly: ["nav.home"],
    });
  });

  it.each([
    ["a comment", `// t("a")\n/* "a" */ go();`],
    ["a set that is no i18n instance", `const seen = new Set(); seen.has(id);`],
    ["a t that is a number", `const t = performance.now(); log(t);`],
    ["the dependencies of an effect", `const { t } = useI18n(); useEffect(() => {}, [t]);`],
    ["a pattern with no words", "log(`${a}: ${b}`);"],
  ])("%s → no use and no doubt", async (_, code) => {
    expect(await verdict({ default: ["a", "b"] }, { "app.ts": code })).toEqual({
      unused: ["a", "b"],
      possibly: [],
    });
  });
});

describe("t under another name", () => {
  it.each([
    [
      "a function parameter",
      `const { t } = useI18n(); columns(t);`,
      "export const columns = (translate) => translate(`a.${x}`);",
    ],
    [
      "a component prop",
      `const { t } = useI18n(); <Row translate={t} />;`,
      "export const Row = ({ translate }) => translate(`a.${x}`);",
    ],
    [
      "a property",
      `const { t } = useI18n(); start({ translate: t });`,
      "export const start = (options) => options.translate(`a.${x}`);",
    ],
    [
      "an export",
      `export const translate = createI18n({}).t;`,
      "import { translate } from './1'; translate(`a.${x}`);",
    ],
    [
      "a function that returns it",
      `export const useTranslate = () => useI18n().t;`,
      "import { useTranslate } from './1'; const tr = useTranslate(); tr(`a.${x}`);",
    ],
  ])("%s → its calls are read, in whichever order the files come", async (_, giver, taker) => {
    const keys = { default: ["a.b", "c"] };

    const forth = await verdict(keys, { "1.tsx": giver, "2.tsx": taker });
    await fs.rm(join(dir, "2.tsx"));
    const back = await verdict(keys, { "1.tsx": giver, "0.tsx": taker });

    expect([forth, back]).toEqual([
      { unused: ["c"], possibly: ["a.b"] },
      { unused: ["c"], possibly: ["a.b"] },
    ]);
  });

  it("a parameter called with an unknown key → everything is in doubt at that call", async () => {
    const files = {
      "app.ts": `const { t } = useI18n(); describeAll(t);`,
      "lib.ts": `export function describeAll(tr) {\n  return tr(load());\n}`,
    };

    const report = await find({ default: ["a"] }, files);

    expect(report.unused).toEqual([]);
    expect(report.possiblyUsed).toEqual([
      { key: "a", reason: "dynamic", file: "lib.ts", line: 2, pattern: "*" },
    ]);
  });
});

describe(".vue files", () => {
  beforeEach(() => install(dir, "vue"));

  it("reads the script and the template in one scope", async () => {
    const code = [
      `<script setup lang="ts">`,
      `const { t } = useI18n();`,
      `const { t: tShop, T: Rich } = useI18n("shop");`,
      `const TABS = ["one"] as const;`,
      `</script>`,
      `<template>`,
      `  <h1 :title="t('attr')" @click="n = 1; t('event')">{{ t("text") }}</h1>`,
      `  <p v-if="$t('if')">{{ tShop("text") }}</p>`,
      `  <li v-for="tab in TABS" :key="tab">{{ t(\`tab.\${tab}\`) }}</li>`,
      `  <T i18n-key="rich"><template #link="{ children }">{{ children }}</template></T>`,
      `  <Rich :i18n-key="big ? 'a' : 'b'" />`,
      `</template>`,
    ].join("\n");
    const keys = {
      default: ["attr", "event", "text", "if", "tab.one", "tab.two", "rich", "a", "old"],
      shop: ["text", "a", "b", "old"],
    };

    expect(await verdict(keys, { "App.vue": code })).toEqual({
      unused: ["a", "old", "shop:old", "tab.two"],
      possibly: [],
    });
  });

  it.each([
    ["a ref", `const tab = ref("one");`, `<Tabs :tab="tab" />`],
    ["a v-model", `let tab = "one";`, `<Tabs v-model="tab" />`],
  ])("%s may change → its first value is not the only one", async (_, script, markup) => {
    const code = `<script setup>${script}</script><template>${markup}{{ $t("tab." + tab) }}</template>`;

    expect(await verdict({ default: ["tab.one", "tab.two"] }, { "App.vue": code })).toEqual({
      unused: [],
      possibly: expect.arrayContaining(["tab.two"]),
    });
  });

  it("names the line of a dynamic key of a template", async () => {
    const code = "<template>\n  <p>\n    {{ $t(item.key) }}\n  </p>\n</template>";

    const report = await find({ default: ["a"] }, { "App.vue": code });

    expect(report.dynamic).toEqual([
      { file: "App.vue", line: 3, pattern: "*", namespaces: ["default"] },
    ]);
  });

  it.each([
    ["a pug template", `<template lang="pug">\np {{ t("a") }}\n</template>`, 1],
    ["an open tag", `<template>\n  <p>{{ t("a") }}\n</template>`, 2],
    ["a broken expression", `<template>\n  <p>{{ t("a" }}</p>\n</template>`, 2],
  ])("%s → unread, and no key is called unused", async (_, code, line) => {
    const report = await find({ default: ["a"] }, { "App.vue": code });

    expect(report.unused).toEqual([]);
    expect(report.unread).toEqual([expect.objectContaining({ file: "App.vue", line })]);
  });
});

describe(".svelte files", () => {
  beforeEach(() => install(dir, "svelte"));

  it("reads the script and the markup in one scope", async () => {
    const code = [
      `<script lang="ts">`,
      `  const i = useI18n();`,
      `  const shop = useI18n("shop");`,
      `  const tabs = [{ name: "one" }] as const;`,
      `</script>`,
      `<h1 title={i.t("attr")} onclick={() => i.t("event")}>{i.t("text")}</h1>`,
      `{#if i.t("if")}{shop.t("text")}{:else}{i.t("else")}{/if}`,
      `{#each tabs as { name }}{@const key = \`tab.\${name}\`}{i.t(key)}{/each}`,
      `<T i18nKey="rich">{#snippet link(children)}{i.t("snippet")}{/snippet}</T>`,
      `<shop.T i18nKey="a" />`,
      `<style lang="scss">$x: 1; // not CSS`,
      `</style>`,
    ].join("\n");
    const keys = {
      default: ["attr", "event", "text", "if", "else", "tab.one", "rich", "snippet", "a", "old"],
      shop: ["text", "a", "old"],
    };

    expect(await verdict(keys, { "App.svelte": code })).toEqual({
      unused: ["a", "old", "shop:old"],
      possibly: [],
    });
  });

  it.each([
    ["$state", `let tab = $state("one");`, ``],
    ["bind:", `let tab = "one";`, `<Tabs bind:tab />`],
    ["a prop", `export let tab = "one";`, ``],
  ])("%s may change → its first value is not the only one", async (_, script, markup) => {
    const code = `<script>${script}</script>${markup}{i18n.t("tab." + tab)}`;

    expect(await verdict({ default: ["tab.one", "tab.two"] }, { "App.svelte": code })).toEqual({
      unused: [],
      possibly: expect.arrayContaining(["tab.two"]),
    });
  });

  it("a mixed attribute → the keys that match it are in doubt, with its line", async () => {
    const code = `<p></p>\n<T i18nKey="status.{code}" />`;

    const report = await find({ default: ["status.new", "x"] }, { "App.svelte": code });

    expect(report.unused).toEqual(["x"]);
    expect(report.dynamic).toEqual([
      { file: "App.svelte", line: 2, pattern: "status.*", namespaces: ["default"] },
    ]);
  });
});

describe("files read as text", () => {
  it.each([
    ["page.astro", `<h1>{t("a")}</h1>\n<p>It's {t('b')}</p>`, ["c"], ["a", "b"]],
    ["page.html", `<p data-i18n="a">c</p>`, ["b", "c"], ["a"]],
    ["page.mdx", "{t(`a${x}`)}", ["b", "c"], ["a"]],
    ["page.astro", `<T i18nKey={key} />`, [], ["a", "b", "c"]],
  ])("%s: %s", async (file, code, unused, possibly) => {
    expect(await verdict({ default: ["a", "b", "c"] }, { [file]: code })).toEqual({
      unused,
      possibly,
    });
  });
});

describe("a file that cannot be read", () => {
  it("a syntax error → the file is named and no key is called unused", async () => {
    const files = { "app.ts": `t("a");`, "broken.ts": `const x = 1;\nt("b" "c");` };

    const report = await find({ default: ["a", "b"] }, files);

    expect(report.unused).toEqual([]);
    expect(report.possiblyUsed).toEqual([
      { key: "b", reason: "unread", file: "broken.ts", line: 2 },
    ]);
    expect(report.unread).toEqual([
      { file: "broken.ts", line: 2, message: expect.stringContaining("Unexpected token") },
    ]);
  });

  it("a .vue file in an app without vue → says what is missing", async () => {
    const report = await find({ default: ["a"] }, { "App.vue": `<template></template>` });

    expect(report.unused).toEqual([]);
    expect(report.unread).toEqual([
      {
        file: "App.vue",
        message: "vue/compiler-sfc is not installed here: it is needed to read a .vue file",
      },
    ]);
  });

  it.each([
    ["app.js", `// @flow\ntype A = {| x: number |}; const f = (x: A) => <p>{t("a")}</p>;`],
    ["app.ts", `@Injectable() class A { constructor(@Inject(X) private x: X) { t("a"); } }`],
    ["app.js", `with (x) { t("a"); }`],
    ["app.mts", `const x = <Y>z; export default t("a") satisfies string;`],
  ])("%s in a rarer syntax → read: %s", async (file, code) => {
    expect(await verdict({ default: ["a", "b"] }, { [file]: code })).toEqual({
      unused: ["b"],
      possibly: [],
    });
  });
});

describe("keep", () => {
  it("counts the keys it matches as used and names a pattern that matches none", async () => {
    const keys = { default: ["errors.a", "errors.b.c", "x"], shop: ["errors.a", "y"] };

    const report = await find(keys, { "app.ts": "" }, ["errors.*", "shop:y", "gone.*"]);

    expect(report.unused).toEqual(["shop:errors.a", "x"]);
    expect(report.unmatchedKeep).toEqual(["gone.*"]);
  });
});
