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
  const catalogs = new Map([[join(dir, "en.json"), "default"]]);
  return findUnusedKeys({ keys, files: found, base: dir, keep: [], catalogs });
}

async function verdict(keys: Keys, file: string, code: string) {
  const { unused, unnamed, possiblyUsed, unread } = await find(keys, { [file]: code });
  expect(unread).toEqual([]);
  return {
    unused,
    possibly: possiblyUsed.map(({ key }) => key),
    // Named only when there are some, so that a table that says nothing of them pins that.
    ...(unnamed.keys.length > 0 ? { unnamed: unnamed.keys } : {}),
  };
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

  it("by a sum in a file read as text → any other key is unnamed", async () => {
    expect(await verdict(keys, "page.mdx", `# {t("status." + state)}`)).toEqual({
      unused: [],
      unnamed: ["x"],
      possibly: ["status.new", "status.old"],
    });
  });

  it("by the end of a sum in a file read as text → the keys that end so", async () => {
    const code = `<b>{render(state + ".new")}</b> don't "t"`;

    expect(await verdict(keys, "page.astro", code)).toEqual({
      unused: ["status.old", "x"],
      possibly: ["status.new"],
    });
  });

  it("from a path of an imported catalog → the keys under it are possibly used", async () => {
    const code = `import en from "./en.json"; const title = en.nav[page];`;

    expect(await verdict({ default: ["nav.a", "nav.b.c", "x"] }, "app.ts", code)).toEqual({
      unused: ["x"],
      possibly: ["nav.a", "nav.b.c"],
    });
  });

  it("from a value that takes itself in → any key of the namespace may be read", async () => {
    const code = `let path = "title"; if (nested) path = path + "/child"; i18n.t(path);`;

    expect(await verdict(TWO, "app.ts", code)).toEqual({
      unused: ["shop:x"],
      unnamed: ["x"],
      possibly: ["shop:title", "title"],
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
      "a computed option",
      `const { t } = useI18n(); const field = "ns"; t("title", { [field]: "shop" });`,
      ["shop:x", "x"],
      [],
    ],
    [
      "a bound t",
      `const i18n = createI18n({}); const tr = i18n.t.bind(i18n); tr("title");`,
      ["shop:x", "x"],
      ["shop:title"],
    ],
    [
      "a bound <T> with an ns it ignores",
      `const { T } = useI18n("shop"); <T ns="other" i18nKey="title" />;`,
      ["shop:x", "x"],
      ["title"],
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

  it.each([
    [
      "options that may be undefined",
      `const { t } = useI18n(); t(key, inShop ? { ns: "shop" } : undefined);`,
      [],
      ["shop:title", "shop:x", "title", "x"],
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
      "destructured server hooks",
      `const getI18n = createGetI18n({}); const { bindServerHooks } = getI18n;
       const { t } = await bindServerHooks({ locale, ns: "shop" }); t(key);`,
      ["title", "x"],
      ["shop:title", "shop:x"],
    ],
    [
      "props spread after the key of a bound <T>",
      `const { T } = useI18n("shop"); <T i18nKey="title" {...props} />;`,
      ["x"],
      ["shop:x"],
      ["title"],
    ],
  ])("%s → unnamed", async (_, code, unused, unnamed, possibly: string[] = []) => {
    expect(await verdict(TWO, "app.tsx", code)).toEqual({ unused, unnamed, possibly });
  });

  it("a returned { t } → a parameter t elsewhere is no translator", async () => {
    const code = `
      function useUi() { const { t } = useI18n("shop"); return { t }; }
      const ease = (t: number) => Math.sin(t);`;

    expect(await verdict(TWO, "app.ts", code)).toEqual({
      unused: ["title", "x"],
      unnamed: ["shop:title", "shop:x"],
      possibly: [],
    });
  });
});

describe("a translator that keeps its namespace", () => {
  it.each([
    ["given back by untrack()", `const { t: q } = untrack(() => useI18n("shop")); q(k);`],
    ["given back by useMemo()", `const q = useMemo(() => i18n.ns("shop"), [i18n]); q(k);`],
    ["assigned in the callee", `let q; (q = i18n.ns("shop"))(k);`],
    ["assigned once", `let q; (q ??= i18n.ns("shop"))(k);`],
    ["assigned and given away", `let q; start((q = i18n.ns("shop")));`],
    ["declared by var in a block", `if (x) { var q = i18n.ns("shop"); } q(k);`],
    ["given away beside a list of numbers", `const px = [0]; px[2] = y; start(i18n.ns("shop"));`],
    ["given away beside a cleared list", `sizes[i] = 0; start(i18n.ns("shop"));`],
  ])("%s → the other namespace is still judged", async (_, code) => {
    expect(await verdict(TWO, "app.tsx", code)).toEqual({
      unused: ["title", "x"],
      unnamed: ["shop:title", "shop:x"],
      possibly: [],
    });
  });

  it.each([
    ["spread arguments", `const { t } = useI18n(...args); t(k);`],
    [
      "a hook of a file that is not read",
      `import { useI18n } from "./gone"; useI18n("shop").t(k);`,
    ],
    ["an instance under another name", `start({ translator: createI18n({}) });`],
    ["a <T> in a map", `import { T } from "@comvi/vue"; const tags = { T };`],
  ])("%s → it does not, and every key is unnamed", async (_, code) => {
    expect(await verdict(TWO, "app.tsx", code)).toEqual({
      unused: [],
      unnamed: ["shop:title", "shop:x", "title", "x"],
      possibly: [],
    });
  });

  it.each([
    ["an instance under its own name", `start({ i18n: createI18n({}) });`],
    ["<T> among Vue's components", `import { T } from "@comvi/vue"; go({ components: { T } });`],
    ["a data file", `import colors from "./colors.json"; go(colors, colors[theme]);`],
    [
      "a catalog of createI18n()",
      `import en from "./en.json"; createI18n({ translation: { en } });`,
    ],
    [
      "a spread catalog",
      `import en from "./en.json"; createI18n({ translation: { en: { ...en } } });`,
    ],
    ["an added catalog", `import en from "./en.json"; i18n.addTranslations(en);`],
    [
      "a catalog of the provider",
      `import en from "./en.json"; import { I18nProvider } from "@comvi/react"; <I18nProvider all={en} />;`,
    ],
    ["a catalog passed on", `import en from "./en.json"; export default en;`],
    [
      "a loader of catalogs",
      `const load = () => import("./en.json"); createI18n({ loader: load });`,
    ],
  ])("%s → no doubt", async (_, code) => {
    expect(await verdict(TWO, "app.tsx", code)).toEqual({
      unused: ["shop:title", "shop:x", "title", "x"],
      possibly: [],
    });
  });

  it("props spread before an explicit key and ns → they are read", async () => {
    const code = `import { T } from "@comvi/react"; <T {...props} i18nKey="title" ns="shop" />;`;

    expect(await verdict(TWO, "app.tsx", code)).toEqual({
      unused: ["shop:x", "x"],
      possibly: ["title"],
    });
  });

  it("props spread between them → the ns after it is known, the key is not", async () => {
    const code = `import { T } from "@comvi/react"; <T i18nKey="title" {...props} ns="shop" />;`;

    expect(await verdict(TWO, "app.tsx", code)).toEqual({
      unused: ["x"],
      unnamed: ["shop:x"],
      possibly: ["title"],
    });
  });

  it("a key named by more than one place → the place that writes most of it", async () => {
    const code = "go(`t${x}`); go(`ti${x}`); go(`tit${x}`);";

    const report = await find({ default: ["title"] }, { "app.ts": code });

    expect(report.possiblyUsed).toEqual([
      { key: "title", file: "app.ts", line: 1, pattern: "tit*" },
    ]);
  });

  it("a key written whole and in part → the place that writes it whole", async () => {
    const report = await find(
      { default: ["title"] },
      { "app.ts": 'go(`titl${x}`);\ngo("title");' },
    );

    expect(report.possiblyUsed).toEqual([
      { key: "title", file: "app.ts", line: 2, pattern: "title" },
    ]);
  });

  it("a namespace no call names, set on an object → a translator given away may read it", async () => {
    const given = `const { t } = useI18n(); start(t, params);`;

    for (const params of [`{ ns: "shop" }`, `{ ["ns"]: "shop" }`, `{ [field]: "shop" }`])
      expect(
        await verdict({ ...TWO, admin: ["title"] }, "app.ts", `const params = ${params}; ${given}`),
      ).toEqual({
        unused: ["admin:title"],
        unnamed: ["shop:title", "shop:x", "title", "x"],
        possibly: [],
      });
  });

  it("a key without a letter, written outside a call → possibly used", async () => {
    expect(await verdict({ default: ["!", "x"] }, "app.ts", `go("!");`)).toEqual({
      unused: ["x"],
      possibly: ["!"],
    });
  });

  it("a key made of run-time parts → only a key of that shape is unnamed", async () => {
    const code = "const { t } = useI18n(); t(`${group}.${name}`);";

    expect(await verdict({ default: ["a.b", "x"] }, "app.ts", code)).toEqual({
      unused: ["x"],
      unnamed: ["a.b"],
      possibly: [],
    });
  });

  it("places that read any key → each once, in the order of the files", async () => {
    const report = await find(TWO, {
      "a.ts": `const { t } = useI18n();\nt(k); t(k);\n\nt(k);`,
      "b.ts": `const { t } = useI18n("shop"); start(t);`,
      "c.ts": `const { t } = useI18n("empty"); t(k);`,
    });

    expect(report.unnamed).toEqual({
      keys: ["shop:title", "shop:x", "title", "x"],
      places: [
        { file: "a.ts", line: 2 },
        { file: "a.ts", line: 4 },
        { file: "b.ts", line: 1 },
      ],
    });
  });
});

describe("an import of another file of the app", () => {
  const shop = { "lib/shop.ts": `export const q = i18n.ns("shop"); export const size = 1;` };

  it.each([
    ["by its path", `import { q } from "./lib/shop"; q(k);`],
    ["by an alias", `import { q } from "@/lib/shop"; q(k);`],
    ["under another name", `import { q as say } from "./lib/shop"; say(k);`],
    ["as a member", `import * as shop from "./lib/shop"; shop.q(k); shop.size;`],
  ])("%s → its namespace", async (_, code) => {
    await fs.mkdir(join(dir, "lib"));

    const report = await find(TWO, { ...shop, "a.ts": code });

    expect(report.unused).toEqual(["title", "x"]);
    expect(report.unnamed.places).toEqual([{ file: "a.ts", line: 1 }]);
  });

  it.each([
    ["a name that is no translator", `import { size } from "@/lib/shop"; go(size);`],
    ["a module with no translator", `import * as other from "./other"; go(other);`],
    ["a module of the same name", `import * as other from "./other/shop"; go(other);`],
    ["the same by an alias", `import * as other from "@/other/shop"; go(other);`],
    ["a data file named like a catalog", `import en from "./other/en.json"; go(en);`],
  ])("%s → no doubt", async (_, code) => {
    await fs.mkdir(join(dir, "lib"));

    const report = await find(TWO, { ...shop, "a.ts": code });

    expect(report.unused).toEqual(["shop:title", "shop:x", "title", "x"]);
  });

  it("a name that is a translator in one of two files → the path tells them apart", async () => {
    await fs.mkdir(join(dir, "lib"));

    const report = await find(TWO, {
      ...shop,
      "other.ts": `export const q = 1;`,
      "a.ts": `import { q } from "./other"; q(k);`,
    });

    expect(report.unused).toEqual(["shop:title", "shop:x", "title", "x"]);
  });
});

describe("where a translator goes", () => {
  it.each([
    ["a function that gives it, given away", `start(() => i18n.ns("shop"));`],
    ["a function with a return, given away", `start(function () { return i18n.ns("shop"); });`],
    ["the second of two", `const q = other || i18n.ns("shop"); q(k);`],
    ["the first of two", `const q = i18n.ns("shop") || other; q(k);`],
    ["behind a condition", `const q = on && i18n.ns("shop"); q(k);`],
    ["a property i18n that is no instance", `start({ i18n: i18n.ns("shop") });`],
    ["a member i18n that is no instance", `app.i18n = i18n.ns("shop");`],
    ["a name no code declares", `q = i18n.ns("shop");`],
    ["a component T that is a function", `go({ components: { T: i18n.ns("shop") } });`],
    [
      "a prop of the provider",
      `import { I18nProvider } from "@comvi/react"; <I18nProvider label={i18n.ns("shop")} />;`,
    ],
    ["a list given away", `go(1, [i18n.ns("shop")]);`],
    ["a list as the first argument of a hook", `useList([i18n.ns("shop")]);`],
    ["h() of something else", `h(i18n.ns("shop"), { a: 1 });`],
    ["a pattern with a default", `const { t: q = other } = useI18n("shop"); q(k);`],
    ["a hook of a barrel", `import { useI18n as use } from "./all"; use("shop").t(k);`],
    ["a hook of require()", `const { useI18n: u } = require("@comvi/react"); u("shop").t(k);`],
    ["a <T> of a result", `const r = useI18n("shop"); <r.T i18nKey={k} />;`],
    ["a method of a class", `class A { label() { return i18n.ns("shop"); } }`],
    ["declared twice by var", `var q = other; var q = i18n.ns("shop"); q(k);`],
    ["a pattern it does not have", `const [q] = i18n.ns("shop"); q(k);`],
    ["a part of t", `const { t: { call } } = useI18n("shop"); call(null, k);`],
    ["exported by another name", `const q = i18n.ns("shop"); export { q as default }; go(q);`],
  ])("%s → its namespace is unnamed", async (_, code) => {
    await fs.writeFile(join(dir, "all.ts"), `export * from "@comvi/react";`);

    expect(await verdict(TWO, "app.tsx", code)).toEqual({
      unused: ["title", "x"],
      unnamed: ["shop:title", "shop:x"],
      possibly: [],
    });
  });

  it.each([
    ["a promise", `getI18n({ ns: "shop" }).then(({ t: q }) => q(k));`],
    ["the instance as another prop", `<App value={createI18n({})} />;`],
    ["the instance given to a function", `start(createI18n({}));`],
    [
      "the instance given to a function of the app",
      `import { run } from "./run"; run(createI18n({}));`,
    ],
    ["a spread after the key", `i18n.t("-", ...rest);`],
    ["the instance given to a method", `registry.add(createI18n({}));`],
    ["a name i18n of an unknown value", `const i18n = load(); go(i18n);`],
    ["a <T> in a list of another name", `import { T } from "@comvi/vue"; go({ widgets: { T } });`],
    [
      "a component under another name",
      `import { T } from "@comvi/vue"; go({ components: { Say: T } });`,
    ],
    ["h() with unknown props", `import { T } from "@comvi/vue"; h(T, props);`],
    ["h() with a spread", `import { T } from "@comvi/vue"; h(T, { ...props });`],
    ["h() with a computed prop", `import { T } from "@comvi/vue"; h(T, { [name]: k });`],
    ["h() with no props", `import { T } from "@comvi/vue"; h(T);`],
    ["a <T> given to another function", `import { T } from "@comvi/vue"; go(T, { a: 1 });`],
    ["i18n.ns() with a spread", `i18n.ns(...args)(k);`],
    ["a spread in place of the key", `i18n.t(...args);`],
    ["options after a spread", `const { t } = useTranslation(...args); t(k);`],
    ["a t of a file that is not read", `import { t } from "./gone"; t(k);`],
    ["a default t of such a file", `import t from "./gone"; t(k);`],
    ["a default i18n of such a file", `import i18n from "./gone"; i18n.t(k);`],
    ["a renamed i18n of such a file", `import { i18n as q } from "./gone"; q.t(k);`],
    ["a hook given away", `import { useI18n } from "@comvi/vue"; go(useI18n);`],
  ])("%s → every key is unnamed", async (_, code) => {
    expect(await verdict(TWO, "app.tsx", code)).toEqual({
      unused: [],
      unnamed: ["shop:title", "shop:x", "title", "x"],
      possibly: [],
    });
  });

  it.each([
    [
      "a function that gives it and is not called",
      `const give = () => i18n.ns("shop"); function take() { return i18n.ns("shop"); }`,
    ],
    [
      "an exported translator no file imports",
      `export const q = i18n.ns("shop"); export default q;`,
    ],
    ["the instance as a prop i18n", `<App i18n={createI18n({})} />;`],
    [
      "the instance as a prop of the provider",
      `import { I18nProvider } from "@comvi/react"; <I18nProvider value={createI18n({})} />;`,
    ],
    ["the instance under its Vue name", `start({ $i18n: createI18n({}) });`],
    ["the instance as a member i18n", `app.i18n = createI18n({});`],
    ["the instance given to use()", `app.use(createI18n({}));`],
    [
      "the dependency of an effect",
      `const { t } = useI18n(); useEffect(() => {}, [t]); React.useMemo(go, [t]);`,
    ],
    [
      "a check of a translator",
      `const { t } = useI18n(); if (t) go(); go(!t, t === other, t ? 1 : 2); t && go();`,
    ],
    [
      "a part that reads no key",
      `const { locale, setLocale: set } = useI18n(); go(locale, set, i18n.locale);`,
    ],
    ["a name i18n with a value of its own", `const i18n = { locales: [] }; go(i18n);`],
    [
      "the instance given to a function of Comvi",
      `import { provide } from "@comvi/vue"; provide(createI18n({}));`,
    ],
    ["a field of a class named i18n", `class A { i18n: string; t = 1; }`],
    ["a catalog in a constant", `import en from "./en.json"; const all = en;`],
    ["a catalog given back", `import en from "./en.json"; function load() { return en; }`],
    ["a catalog loaded early", `await import("./en.json");`],
    ["a type import", `import type { T as I18n } from "@comvi/vue"; let q: I18n;`],
    ["a component with its props", `import { T } from "@comvi/vue"; h(T, { class: "a" });`],
    [
      "a catalog under another name",
      `import en from "./en.json"; let all; all = en; const load = () => en;`,
    ],
  ])("%s → no doubt", async (_, code) => {
    expect(await verdict(TWO, "app.tsx", code)).toEqual({
      unused: ["shop:title", "shop:x", "title", "x"],
      possibly: [],
    });
  });
});

describe("the value of a key", () => {
  it.each([
    ["one of two", `t(is ? "title" : "x");`, []],
    ["one or none", `t(is ? "title" : null); t(is ? "title" : false);`, ["x"]],
    ["behind a condition", `t(is && "title");`, ["x"]],
    ["the first of two", `t("title" || "x");`, []],
    ["a constant", `const key = "title"; t(key);`, ["x"]],
    ["an option that is no namespace", `t("title", { ["label"]: "shop" });`, ["x"]],
  ])("%s → read", async (_, code, unused) => {
    const { unused: found, unnamed } = await verdict(
      { default: ["title", "x"] },
      "a.ts",
      `const { t } = useI18n(); ${code}`,
    );

    expect({ unused: found, unnamed }).toEqual({ unused, unnamed: undefined });
  });

  it.each([
    ["a product", `t(n * 2);`],
    ["a part of an object", `const { key } = { key: load() }; t(key);`],
    ["a changed name", `let key = load(); t(key);`],
    ["an unknown one of two", `t(key || "title");`],
  ])("%s → every other key is unnamed", async (_, code) => {
    const { unused, unnamed } = await find(
      { default: ["title", "x"] },
      { "a.ts": `const { t } = useI18n(); ${code}` },
    );

    expect(unused).toEqual([]);
    expect(unnamed.keys).toContain("x");
  });

  it("of more forms than are listed → its fixed start is what is known", async () => {
    const parts = '${is ? "a" : "b"}'.repeat(24);

    expect(await verdict({ default: ["key.x", "x"] }, "a.ts", `i18n.t(\`key.${parts}\`);`)).toEqual(
      { unused: ["x"], possibly: ["key.x"] },
    );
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
      unnamed: ["new"],
      possibly: ["old"],
    });
  });
});

describe("a template", () => {
  const S = `<script>const S = i18n.ns("shop");</script>`;

  it.each([
    ["the list of a loop", `{#each t("title") as c, i}{c}{i}{/each}`],
    ["the key of a loop", `{#each rows as row (t("title"))}{row}{/each}`],
    ["an empty loop", `{#each rows as row}{row}{:else}{t("title")}{/each}`],
    ["a key block", `{#key t("title")}<b />{/key}`],
    ["a promise", `{#await t("title") then x}{x}{/await}`],
    ["what waits for it", `{#await load()}{t("title")}{:then x}{x}{/await}`],
    ["its failure", `{#await load()}-{:catch e}{e}{t("title")}{/await}`],
    ["a branch", `{#if a}-{:else if t("title")}-{/if}`],
    ["HTML", `{@html t("title")}`],
    ["the name of an element", `<svelte:element this={t("title")} />`],
    ["a comment beside it", `<!-- t( --><b>{t("title")}</b>{@debug}`],
    ["a class", `<b class:on={t("title")} style:color={go()} use:tip={go()}>-</b>`],
    ["a style", `<b style:color={t("title")}>-</b>`],
    ["an event", `<b on:click={() => go(t("title"))} bind:this={el} />`],
    ["a slot", `<Row let:item let:n={{ m }}>{item(m)}{t("title")}</Row>`],
  ])("Svelte: %s → read", async (_, code) => {
    expect(await verdict({ default: ["title", "x"] }, "A.svelte", code)).toEqual({
      unused: ["x"],
      possibly: [],
    });
  });

  it.each([
    ["the list of a loop", `<b v-for="(c, i) in t('title')">{{ c }}{{ i }}</b>`],
    ["a text", `<b v-text="t('title')" />`],
    ["an event", `<b @click="go(t('title'))" @blur="go" />`],
    ["an event with statements", `<b @click="go(); go(t('title'))" />`],
    ["a slot", `<Row #item="{ a }">{{ a }}{{ t("title") }}</Row>`],
    ["a slot with no props", `<Row><template #item>{{ t("title") }}</template></Row>`],
    ["a model", `<Row v-model="value" :label="t('title')" />`],
    ["props spread", `<Row v-bind="{ label: t('title') }" v-on="handlers" />`],
    ["a branch", `<b v-if="a" /><b v-else-if="t('title')" /><b v-else />`],
    ["a comment beside it", `<!-- t( --><b v-once>{{ t("title") }}</b>`],
  ])("Vue: %s → read", async (_, code) => {
    for (const lang of ["", ` lang="html"`])
      expect(
        await verdict({ default: ["title", "x"] }, "A.vue", `<template${lang}>${code}</template>`),
      ).toEqual({ unused: ["x"], possibly: [] });
  });

  it.each([
    ["ts", `const key = "title" as const;`],
    ["tsx", `const key = "title" as const; const row = <b />;`],
    ["jsx", `const key = "title"; const row = <b />;`],
  ])("Vue: a script in %s → read with its template", async (lang, code) => {
    const text = `<script setup lang="${lang}">${code}</script><template>{{ t(key) }}</template>`;

    expect(await verdict({ default: ["title", "x"] }, "A.vue", text)).toEqual({
      unused: ["x"],
      possibly: [],
    });
  });

  it("Vue: a prop with no value → the constant of its name", async () => {
    const code = `<script setup>const i18nKey = "title";</script><template><T :i18n-key /></template>`;

    expect(await verdict({ default: ["title", "x"] }, "A.vue", code)).toEqual({
      unused: ["x"],
      possibly: [],
    });
  });

  it.each([
    ["Svelte: an item", "A.svelte", `${S}{#each all as S}{S(k)}{/each}`],
    ["Svelte: an index", "A.svelte", `${S}{#each all as row, S}{S(k)}{/each}`],
    ["Svelte: a promise", "A.svelte", `${S}{#await load() then S}{S(k)}{/await}`],
    ["Svelte: a failure", "A.svelte", `${S}{#await load() catch S}{S(k)}{/await}`],
    ["Svelte: a slot", "A.svelte", `${S}<Row let:S>{S(k)}</Row>`],
    ["Svelte: a renamed slot", "A.svelte", `${S}<Row let:a={S}>{S(k)}</Row>`],
    ["Svelte: a snippet", "A.svelte", `${S}{#snippet row(S)}{S(k)}{/snippet}`],
    [
      "Vue: an item",
      "A.vue",
      `<script setup>const S = i18n.ns("shop");</script><template><b v-for="S in all">{{ S(k) }}</b></template>`,
    ],
    [
      "Vue: a slot",
      "A.vue",
      `<script setup>const S = i18n.ns("shop");</script><template><Row v-slot="{ S }">{{ S(k) }}</Row></template>`,
    ],
  ])("%s named like a translator → is none", async (_, file, code) => {
    expect(await verdict(TWO, file, code)).toEqual({
      unused: ["shop:title", "shop:x", "title", "x"],
      possibly: [],
    });
  });
});

describe("a template in another file", () => {
  it("HTML → read with the script, and as text for what else may load it", async () => {
    await fs.writeFile(join(dir, "view.html"), `<p>{{ $t(KEY) }}</p>`);
    const code = `<script setup>const KEY = "title";</script><template src="./view.html" />`;

    expect(await verdict({ default: ["title", "x"] }, "A.vue", code)).toEqual({
      unused: [],
      unnamed: ["x"],
      possibly: [],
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

    const { unused, unnamed } = await find(TWO, files);

    expect(unused).toEqual([]);
    expect(unnamed.keys).toEqual(["shop:x", "x"]);
  });

  it("a sum of ten thousand parts → read", async () => {
    const code = `t("title"); const big = ${Array(10_000).fill(`"part"`).join(" + ")};`;

    expect(await verdict({ default: ["title", "x"] }, "a.js", code)).toEqual({
      unused: ["x"],
      possibly: [],
    });
  });

  it.each([
    ["the parser", `${"if (a) {} else ".repeat(20_000)}{}`],
    ["the scan", `a${".b".repeat(50_000)};`],
  ])("more nesting than the stack of %s holds → unread, and what to do", async (_, code) => {
    const report = await find({ default: ["title"] }, { "a.js": code, "b.js": "go();" });

    expect(report.files).toBe(2);
    expect(report.unused).toEqual([]);
    expect(report.unread).toEqual([
      { file: "a.js", message: "nested too deeply to read: leave it out with --exclude" },
    ]);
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
    [`t("title"); [list[i], list[j]] = [list[j], list[i]];`],
    [`label: for (;;) { break label; } import.meta.url; t?.("title");`],
  ])("%s → read", async (code) => {
    expect(await verdict({ default: ["title", "x"] }, "a.ts", code)).toEqual({
      unused: ["x"],
      possibly: [],
    });
  });

  it.each([
    ["a computed member", `labels[t("title")];`],
    ["a computed member that is written", `labels[t("title")] = 1;`],
    ["a computed name in a pattern", `const { [t("title")]: label } = labels;`],
    ["a default of a parameter", `function show(label = t("title")) {}`],
    ["a default in a parameter", `const show = ({ label = t("title") }) => label;`],
    ["a default in a written pattern", `let label; ({ label = t("title") } = row);`],
    ["a member in a written pattern", `({ a: labels[t("title")] = 1 } = row);`],
    ["a member in a written list", `[labels[t("title")]] = rows;`],
    ["the rest of a written list", `[...labels[t("title")]] = rows;`],
    ["a default in a list", `const [[label = t("title")]] = rows;`],
    ["a default of a constructor", `class A { constructor(private label = t("title")) {} }`],
    ["the end of a sum", `show("-" + n + t("title"));`],
    ["a part of a template", "show(`- ${t('title')}`);"],
    ["what is added", `label += t("title");`],
    ["the class it extends", `class A extends named(t("title")) {}`],
    ["a decorator of a class", `@named(t("title")) class A {}`],
    ["a decorator of a method", `class A { @named(t("title")) go() {} }`],
    ["a computed name of a method", `class A { [t("title")]() {} }`],
    ["a value of an enum", `enum A { One = t("title") as never }`],
    ["the head of a loop", `for (let i = t("title"); i; i = "") go();`],
    ["the list of a loop", `for (const c of t("title")) go(c);`],
    ["the body of a catch", `try { go(); } catch { show(t("title")); }`],
    ["a default in a catch", `try { go(); } catch ({ message = t("title") }) { go(message); }`],
    ["a labelled statement", `out: show(t("title"));`],
    ["an exported default", `export default t("title");`],
    ["a type assertion", `show(<string>t("title")!);`],
  ])("%s → read", async (_, code) => {
    expect(await verdict({ default: ["title", "x"] }, "a.ts", code)).toEqual({
      unused: ["x"],
      possibly: [],
    });
  });

  it.each([
    ["the parent of its props", `<Row label={t("title")} />;`],
    ["a fragment", `<><b>{t("title")}</b></>;`],
    ["a list of children", `<b>{...[t("title")]}</b>;`],
    ["spread props", `<b {...{ label: t("title") }} />;`],
    ["props of a member", `<ui.Row a:b={t("title")}>{/* - */} -</ui.Row>;`],
  ])("JSX: %s → read", async (_, code) => {
    expect(await verdict({ default: ["title", "x"] }, "a.tsx", code)).toEqual({
      unused: ["x"],
      possibly: [],
    });
  });

  it.each([
    ["a type", `type Key = "title";`],
    ["a type of a template", "type Key = `tit${string}`;"],
    ["a type of a parameter", `function show(key: "title") {}`],
    ["a type of a result", `declare function pick(): "title";`],
    ["a type of what is returned", `function pick(): "title" { return load(); }`],
    ["a type of a field", `class A { key: "title"; }`],
    ["a type of a variable", `let key: "title";`],
    ["a type argument", `const keys = new Set<"title">();`],
    ["a name of a property", `const labels = { "title": 1 };`],
    ["a name of a method", `class A { "title"() {} }`],
  ])("%s → possibly used", async (_, code) => {
    expect(await verdict({ default: ["title", "x"] }, "a.ts", code)).toEqual({
      unused: ["x"],
      possibly: ["title"],
    });
  });

  it.each([
    ["a parameter", `const S = i18n.ns("shop"); go(function (S) { S(k); });`],
    ["a caught error", `const S = i18n.ns("shop"); try { go(); } catch (S) { S(k); }`],
    ["a class", `const S = i18n.ns("shop"); { class S {} new S(k); }`],
    ["an enum", `const S = i18n.ns("shop"); { enum S { A } S[k]; }`],
    ["the name of a function in itself", `const S = i18n.ns("shop"); go(function S() { S(k); });`],
    ["a name in a loop", `const S = i18n.ns("shop"); for (const S of all) S(k);`],
    ["the rest of a list", `const S = i18n.ns("shop"); { const [, ...S] = all; S(k); }`],
  ])("%s named like a translator → is none", async (_, code) => {
    expect(await verdict(TWO, "a.ts", code)).toEqual({
      unused: ["shop:title", "shop:x", "title", "x"],
      possibly: [],
    });
  });

  it("a file that is gone → unread, and no key is called unused", async () => {
    await fs.writeFile(join(dir, "a.ts"), "go();");
    const files = [join(dir, "a.ts"), join(dir, "gone.ts")];

    const report = await findUnusedKeys({
      keys: { default: ["title"] },
      files,
      base: dir,
      keep: [],
      catalogs: new Map(),
    });

    expect(report.files).toBe(2);
    expect(report.unread.map(({ file }) => file)).toEqual(["gone.ts"]);
    expect(report.unnamed).toEqual({ keys: ["title"], places: [] });
  });

  it("a minified line of HTML → its dynamic calls are placed on their lines", async () => {
    const report = await find({ default: ["title"] }, { "a.html": "<p>\n\n<script>t(e)</script>" });

    expect(report.unnamed.places).toEqual([{ file: "a.html", line: 3 }]);
  });
});
