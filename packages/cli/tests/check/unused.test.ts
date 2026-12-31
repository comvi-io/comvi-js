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
  const catalogs = new Map([[join(dir, "locales/en.json"), "default"]]);
  return findUnusedKeys({ keys, files: found, base: dir, keep, catalogs });
}

/** The three groups for one app every file of which was read, for the tables. */
async function verdict(keys: Record<string, string[]>, files: Record<string, string>) {
  const { unused, unnamed, possiblyUsed, unread } = await find(keys, files);
  expect(unread).toEqual([]);
  return {
    unused,
    possibly: possiblyUsed.map(({ key }) => key),
    // Named only when there are some, so that a table that says nothing of them pins that.
    ...(unnamed.keys.length > 0 ? { unnamed: unnamed.keys } : {}),
  };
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
    ["a renamed t", `const { t: tr } = useI18n(); tr("a.b");`],
    ["an alias of t", `const tr = i18n.t; tr("a.b");`],
    ["a cast", `t("a.b" as Key);`],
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
  ])("%s → used", async (_, code) => {
    expect(await verdict({ default: ["a.b", "a.c"] }, { "app.tsx": code })).toEqual({
      unused: ["a.c"],
      possibly: [],
    });
  });
});

describe("a value that is not followed", () => {
  it.each([
    ["a map of keys", `const KEYS = { title: "a.b" } as const; t(KEYS.title);`],
    ["a list of keys", `for (const key of ["a.b"]) t(key);`],
    ["items of a list", `const TABS = [{ label: "a.b" }]; TABS.map((tab) => t(tab.label));`],
    ["Solid's <For>", `<For each={["a.b"]}>{(key) => t(key)}</For>;`],
    ["Object.entries", `for (const [, key] of Object.entries({ x: "a.b" })) t(key);`],
    ["a helper", `const keyOf = (n) => (n ? "a.b" : "a.c"); t(keyOf(x));`],
    ["an enum", `enum Key { Title = "a.b" } t(Key.Title);`],
    ["a variable set later", `let key; if (x) key = "a.b"; t(key);`],
    ["a list mapped by t", `const { t } = useI18n(); ["a.b"].map(t);`],
    ["Solid's <Index>", `<Index each={["a.b"]}>{(key) => t(key())}</Index>;`],
    ["useMemo", `const key = useMemo(() => "a.b", []); t(key);`],
  ])("%s → its text is possibly used, any other key is unnamed", async (_, code) => {
    expect(await verdict({ default: ["a.b", "x"] }, { "app.tsx": code })).toEqual({
      unused: [],
      unnamed: ["x"],
      possibly: ["a.b"],
    });
  });

  it("an imported constant → every key is unnamed", async () => {
    const code = `import { KEYS } from "./keys"; t(KEYS.title);`;

    expect(await verdict({ default: ["a.b", "x"] }, { "app.ts": code })).toEqual({
      unused: [],
      unnamed: ["a.b", "x"],
      possibly: [],
    });
  });
});

describe("namespaces", () => {
  const keys = { default: ["title", "x"], shop: ["title", "x"], admin: ["title", "x"] };
  /** The text of a key puts it in doubt in the namespaces the call does not read. */
  const only = (...used: string[]) => ({
    unused: ["admin:x", "shop:x", "x"],
    possibly: ["admin:title", "shop:title", "title"].filter((key) => !used.includes(key)),
  });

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
    expect(await verdict(keys, { "app.tsx": code })).toEqual(only(...used));
  });

  it("getI18n imported from the module that creates it → its namespace", async () => {
    const files = {
      "a-page.ts": `import { getI18n } from "./server"; const { t } = await getI18n({ ns: "shop" }); t("title");`,
      "server.ts": `export const getI18n = createGetI18n({});`,
    };

    expect(await verdict(keys, files)).toEqual(only("shop:title"));
  });

  it("params in a variable → they may name any namespace", async () => {
    const code = `const { t } = useI18n(); const show = (params) => t("title", params);`;

    expect(await verdict(keys, { "app.ts": code })).toEqual(
      only("title", "shop:title", "admin:title"),
    );
  });
});

describe("a key that cannot be read", () => {
  it("built from a known start → only the matching keys are possibly used, with the place", async () => {
    const code = "const { t } = useI18n();\n\nt(`status.${code}`);\n";

    const report = await find({ default: ["status.new", "status.old", "x"] }, { "app.ts": code });

    expect(report.unused).toEqual(["x"]);
    expect(report.possiblyUsed).toEqual([
      { key: "status.new", file: "app.ts", line: 3, pattern: "status.*" },
      { key: "status.old", file: "app.ts", line: 3, pattern: "status.*" },
    ]);
  });

  it.each([
    ["a concatenation", `t("status." + code);`],
    ["a const template", "const key = `status.${code}`; t(key);"],
    ["an imported part", 'import { code } from "lib"; t(`status.${code}`);'],
    ["a changed list", "const all = ['a']; all.push(x); all.map((s) => t(`status.${s}`));"],
    ["a var written again in a block", "var s = 'a'; if (x) { var s = y; } t(`status.${s}`);"],
    ["a template type", "type Key = `status.${Code}`;"],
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
    ["a changed map", `const { t } = useI18n(); const m = { a: "y" }; m.b = load(); t(m[k]);`],
    ["has()", `const { has } = useI18n(); has(key);`],
    ["props spread on <T>", `const { T } = useI18n(); <T {...props} />;`],
    ["t given to unknown code", `import { f } from "lib"; const { t } = useI18n(); f(t);`],
    ["t given to a rest parameter", `const { t } = useI18n(); const f = (...fns) => 1; f(t);`],
    [
      "t given to a package function the app has a namesake of",
      `import { f } from "lib"; const { t } = useI18n(); f(t); const o = { f(x) {} };`,
    ],
    ["t given to a component", `const { t } = useI18n(); <Row translate={t} />;`],
    ["t in an object", `const { t } = useI18n(); start({ translate: t });`],
    ["a returned t", `const ui = () => { const { t } = useI18n(); return { t }; };`],
    ["a result given away", `const ui = useI18n(); start(ui);`],
    ["a promise of a result", `getI18n().then(({ t }) => t("a"));`],
  ])("wholly, by %s → the whole namespace is unnamed", async (_, code) => {
    expect(await verdict({ default: ["b", "c"], shop: ["b"] }, { "app.tsx": code })).toEqual({
      unused: ["shop:b"],
      unnamed: ["b", "c"],
      possibly: [],
    });
  });

  it.each([
    ["spread arguments", `const { t } = useI18n(); (...args) => t(...args);`],
    ["an instance given away", `const { i18n } = useI18n(); start(i18n);`],
    ["t with options in a variable", `const { t } = useI18n(); (key, params) => t(key, params);`],
    ["a lost t and an unread ns", `const { t } = useI18n(); f(t); f({ ns: "shop" });`],
    ["a lost t and a computed ns", `const { t } = useI18n(); f(t); f({ ["n" + "s"]: "shop" });`],
    ["a lost t and an assigned ns", `const { t } = useI18n(); f(t); params.ns = "shop";`],
  ])("wholly, by %s → every namespace is unnamed", async (_, code) => {
    expect(await verdict({ default: ["b", "c"], shop: ["b"] }, { "app.tsx": code })).toEqual({
      unused: [],
      unnamed: ["b", "c", "shop:b"],
      possibly: [],
    });
  });

  it("wholly, in a known namespace → the other namespaces are still judged", async () => {
    const code = `const { t } = useI18n("shop"); t(key);`;

    expect(await verdict({ default: ["a"], shop: ["a"] }, { "app.ts": code })).toEqual({
      unused: ["a"],
      unnamed: ["shop:a"],
      possibly: [],
    });
  });

  it("a key written in the code outside a call → possibly used, with its line", async () => {
    const code = `\ndefinePageMeta({ title: "nav.home" });`;

    const report = await find({ default: ["nav.home", "nav.old"] }, { "page.ts": code });

    expect(report.unused).toEqual(["nav.old"]);
    expect(report.possiblyUsed).toEqual([
      { key: "nav.home", file: "page.ts", line: 2, pattern: "nav.home" },
    ]);
  });

  it("a member of an imported catalog → used", async () => {
    const code = `import en from "./locales/en.json"; show(en.nav.home);`;

    expect(await verdict({ default: ["nav.home", "nav.old"] }, { "app.ts": code })).toEqual({
      unused: ["nav.old"],
      possibly: [],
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
      "an export",
      `export const translate = useI18n("shop").t;`,
      "import { translate } from './1'; translate(x);",
    ],
    [
      "an export of a barrel",
      `export { translate } from "./3";`,
      "import { translate } from './1'; translate(x);",
      `export const translate = useI18n("shop").t;`,
    ],
    [
      "a function that returns it",
      `export const useShop = () => useI18n("shop").t;`,
      "import { useShop } from './1'; const tr = useShop(); tr(x);",
    ],
    [
      "a default export",
      `export default createI18n({}).ns("shop");`,
      "import tr from './1'; tr(x);",
    ],
  ])(
    "%s → its calls are read, in whichever order the files come",
    async (_, giver, taker, deep?: string) => {
      const keys = { default: ["c"], shop: ["a.b", "c"] };
      const more: Record<string, string> = deep ? { "3.tsx": deep } : {};

      const forth = await verdict(keys, { ...more, "1.tsx": giver, "2.tsx": taker });
      await fs.rm(join(dir, "2.tsx"));
      const back = await verdict(keys, { ...more, "1.tsx": giver, "0.tsx": taker });

      const expected = { unused: ["c"], unnamed: ["shop:a.b", "shop:c"], possibly: [] };
      expect([forth, back]).toEqual([expected, expected]);
    },
  );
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
      unused: ["old", "shop:old"],
      // Texts of a call of the other namespace, and what `tab.*` may give.
      possibly: ["a", "tab.one", "tab.two"],
    });
  });

  it.each([
    ["a ref", `const tab = ref("one");`, `<Tabs :tab="tab" />`],
    ["a v-model", `let tab = "one";`, `<Tabs v-model="tab" />`],
  ])("%s may change → its first value is not the only one", async (_, script, markup) => {
    const code = `<script setup>${script}</script><template>${markup}{{ $t(tab) }}</template>`;

    expect(await verdict({ default: ["one", "two"] }, { "App.vue": code })).toEqual({
      unused: [],
      unnamed: ["two"],
      possibly: ["one"],
    });
  });

  it("names the line of a dynamic key of a template", async () => {
    const code = "<template>\n  <p>\n    {{ $t(item.key) }}\n  </p>\n</template>";

    const report = await find({ default: ["a"] }, { "App.vue": code });

    expect(report.unnamed).toEqual({ keys: ["a"], places: [{ file: "App.vue", line: 3 }] });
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
      unused: ["old", "shop:old"],
      possibly: ["a", "tab.one"],
    });
  });

  it.each([
    ["$state", `let tab = $state("one");`, ``],
    ["bind:", `let tab = "one";`, `<Tabs bind:tab />`],
    ["a prop", `export let tab = "one";`, ``],
  ])("%s may change → its first value is not the only one", async (_, script, markup) => {
    const code = `<script>${script}</script>${markup}{i18n.t(tab)}`;

    expect(await verdict({ default: ["one", "two"] }, { "App.svelte": code })).toEqual({
      unused: [],
      unnamed: ["two"],
      possibly: ["one"],
    });
  });

  it("a mixed attribute → the keys that match it are in doubt, with its line", async () => {
    const code = `<p></p>\n<T i18nKey="status.{code}" />`;

    const report = await find({ default: ["status.new", "x"] }, { "App.svelte": code });

    expect(report.unused).toEqual(["x"]);
    expect(report.possiblyUsed).toEqual([
      { key: "status.new", file: "App.svelte", line: 2, pattern: "status.*" },
    ]);
  });
});

describe("files read as text", () => {
  it.each([
    ["a plain import", "page.mdx", `import { t } from "./i18n"\n\n# {t("a")}`],
    ["a plain destructuring", "page.astro", `---\nconst { t, locale } = useI18n()\n---\n{t("a")}`],
    ["a t that is declared", "page.astro", `---\nconst t = translatorOf(Astro)\n---\n{t("a")}`],
    ["a word that ends in t", "page.mdx", `I don’t (really) say "a" and can't (now) either`],
    ["a call in the prose", "page.mdx", 'Call `t()` or t() for "a"'],
    ["a set", "page.astro", `{seen.has(id) && t("a")}`],
    ["a literal of i18nKey", "page.html", `<my-t i18n-key="a"></my-t>`],
    ["a literal of has()", "page.astro", `{i18n.has("a") && "-"}`],
    ["the instance under its own name", "page.astro", `<A i18n={i18n} b={i18n.t("a")} />`],
  ])("%s → no other key is in doubt", async (_, file, code) => {
    expect(await verdict({ default: ["a", "b"] }, { [file]: code })).toEqual({
      unused: ["b"],
      possibly: ["a"],
    });
  });

  it("a key only the run knows → every key is unnamed, with the first place", async () => {
    const report = await find(
      { default: ["a", "b"], shop: ["a"] },
      { "page.astro": "---\n---\n<T i18nKey={key} />\n{t(`${x}`)}" },
    );

    expect(report.unused).toEqual([]);
    expect(report.unnamed).toEqual({
      keys: ["a", "b", "shop:a"],
      places: [{ file: "page.astro", line: 3 }],
    });
  });

  it.each([
    ["page.astro", `<h1>{t("a")}</h1>\n<p>It's {t('b')}</p>`, ["c"], ["a", "b"]],
    ["page.html", `<p data-i18n="a">c</p>`, ["b", "c"], ["a"]],
    ["page.mdx", "{t(`a${x}`)}", ["b", "c"], ["a"]],
    ["page.mdx", "{t(`a${f({ x: 1 })}`)}", ["b", "c"], ["a"]],
    ["page.astro", `{label(x + "b")}`, ["a", "c"], ["b"]],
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
    expect(report.unnamed).toEqual({ keys: ["b"], places: [] });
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
