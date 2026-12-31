import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Linter } from "eslint";
import tsParser from "@typescript-eslint/parser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tagNames } from "../src/rules/tag-names";
import { espree, inJsx, inSvelte, inVue, jsx, svelte, vue } from "./tester";

const from = path.resolve(import.meta.dirname, "fixtures/locales");
const catalogs = [{ from }];
const all = [{ from, requireAll: true }];

const unknown = (key: string, name: string, tags: string) => ({
  message: `The message "${key}" has no tag <${name}>, so this renders nothing. ${tags}`,
});
const TERMS = "Its tags: <em>, <link>, <b>.";
const missing = (key: string, name: string) => ({
  message: `The message "${key}" has a tag <${name}> that nothing here renders: its content shows as plain text.`,
});
const react = (body: string) => `import { T, useI18n } from "@comvi/react";\n${body}`;

jsx.run("tag-names in JSX", tagNames, {
  valid: [
    inJsx(
      "a const of itself",
      react(`const x = x; <T i18nKey="terms" components={{ link: x }} />`),
    ),

    inJsx(
      "a useI18n() in a variable written again",
      react(
        `let ui = useI18n("shop"); ui = useI18n(); <ui.T i18nKey="terms" components={{ link: "a" }} />`,
      ),
    ),
    inJsx(
      "an entry that is undefined in other words",
      react(`const off = undefined; <T i18nKey="terms" components={{ x: off, y: void 0 }} />`),
    ),
    inJsx(
      "an ns prop on the bound T, which stays in its namespace",
      `import { useI18n } from "@comvi/react"; const { T } = useI18n("shop"); <><T ns="default" i18nKey="terms" components={{ offer: "a" }} /><T ns={undefined} i18nKey="terms" components={{ offer: "a" }} /></>`,
    ),
    inJsx(
      "a bound T written again",
      react(
        `let { T: Rich } = useI18n("shop"); Rich = useI18n().T; <Rich i18nKey="terms" components={{ link: "a" }} />`,
      ),
    ),
    inJsx(
      "a T that is a parameter",
      react(`const Row = ({ T }) => <T i18nKey="terms" components={{ x: "a" }} />;`),
    ),
    inJsx(
      "a key named like an outer const",
      react(`const key = "terms"; keys.map((key) => <T i18nKey={key} components={{ x: "a" }} />)`),
    ),
    inJsx(
      "a sum of numbers in the key",
      react(`<T i18nKey={"k" + (1 + 2)} components={{ three: "b" }} />`),
    ),
    inJsx(
      "an entry that is undefined in the end",
      react(
        `<T i18nKey="terms" components={{ x: "a", ["y"]: undefined as undefined, x: undefined }} />`,
      ),
    ),
    inJsx(
      "an entry a later spread may replace",
      react(`<T i18nKey="terms" components={{ x: "a", ...map }} />`),
    ),
    inJsx(
      "TypeScript's import =",
      `import T = require("@acme/ui"); import U = N.T; <><T i18nKey="terms" components={{ x: "a" }} /><U i18nKey="terms" components={{ x: "a" }} /></>`,
    ),
    inJsx("each entry is a tag", react(`<T i18nKey="terms" components={{ link: "a", b: "b" }} />`)),
    inJsx("a tag of another language", react(`<T i18nKey="terms" components={{ em: "em" }} />`)),
    inJsx("a nested key", react(`<T i18nKey="legal.note" components={{ doc: "a" }} />`)),
    inJsx("a tag left open", react(`<T i18nKey="open" components={{ br: "br" }} />`)),
    inJsx(
      "a message that does not compile",
      react(`<T i18nKey="refused" components={{ x: "b" }} />`),
    ),
    inJsx("a key no catalog has", react(`<T i18nKey="nowhere" components={{ x: "b" }} />`)),
    inJsx(
      "a namespace no catalog has",
      react(`<T ns="admin" i18nKey="terms" components={{ x: "b" }} />`),
    ),
    inJsx(
      "the namespace's own tag",
      react(`<T ns="shop" i18nKey="terms" components={{ offer: "b" }} />`),
    ),
    inJsx(
      "a tag of either key",
      react(`<T i18nKey={a ? "terms" : "privacy"} components={{ link: "a", policy: "a" }} />`),
    ),
    inJsx(
      "an entry that is undefined",
      react(`<T i18nKey="terms" components={{ x: undefined }} />`),
    ),
    inJsx(
      "a wrapper generic over the key",
      react(`
      export function Rich<K extends "terms" | "privacy">(p: { k: K; map: Record<string, TagComponent> }) {
        return <><T i18nKey={p.k} components={p.map} /><T i18nKey={p.k} components={{ x: "a" }} /></>;
      }`),
    ),
    inJsx(
      "a map shared by several messages",
      react(`
      const map = { link: "a", policy: "a", x: "i" };
      <><T i18nKey="terms" components={map} /><T i18nKey="privacy" components={map} /></>`),
    ),
    inJsx("props passed on", react(`(p) => <T i18nKey="terms" components={{ x: "a" }} {...p} />`)),
    inJsx(
      "a namespace the code does not say",
      react(
        `(ns) => { const { T } = useI18n(ns); return <T i18nKey="terms" components={{ x: "a" }} />; }`,
      ),
    ),
    inJsx(
      "a component named T of the app's own",
      `import { T } from "./T"; <T i18nKey="terms" components={{ x: "a" }} />`,
    ),
    inJsx(
      "a component named T of another package",
      `import { T } from "@acme/ui"; <T i18nKey="terms" components={{ x: "a" }} />`,
    ),
  ].map((c) => ({ ...c, options: catalogs })),
  invalid: [
    {
      ...inJsx(
        "a sum in the key",
        react(`<T i18nKey={"k" + (1 + 2)} components={{ twelve: "b" }} />`),
      ),
      errors: [unknown("k3", "twelve", "Its tags: <three>.")],
    },
    {
      ...inJsx(
        "T beside a type parameter of its name",
        react(`function Row<T>(p: T) { return <T i18nKey="terms" components={{ x: "a" }} />; }`),
      ),
      errors: [unknown("terms", "x", TERMS)],
    },
    {
      ...inJsx(
        "T taken off useI18n() in a const",
        react(
          `const Shop = useI18n("shop").T; <Shop i18nKey="terms" components={{ link: "a" }} />`,
        ),
      ),
      errors: [unknown("terms", "link", "Its tags: <offer>.")],
    },
    {
      ...inJsx("a misspelt name", react(`<T i18nKey="terms" components={{ lnk: "a" }} />`)),
      errors: [{ ...unknown("terms", "lnk", TERMS), line: 2, column: 34, endColumn: 37 }],
    },
    {
      ...inJsx("a message without tags", react(`<T i18nKey="title" components={{ b: "b" }} />`)),
      errors: [unknown("title", "b", "It has no tags.")],
    },
    {
      ...inJsx(
        "a spread beside the name",
        react(`<T i18nKey="terms" components={{ ...map, lnk: "a" }} />`),
      ),
      errors: [unknown("terms", "lnk", TERMS)],
    },
    {
      ...inJsx(
        "the bound T of a namespace",
        react(
          `const { T: Shop } = useI18n("shop"); <Shop i18nKey="terms" components={{ link: "a" }} />`,
        ),
      ),
      errors: [unknown("terms", "link", "Its tags: <offer>.")],
    },
    {
      ...inJsx(
        "T as a member of useI18n()",
        react(`const ui = useI18n("shop"); <ui.T i18nKey="terms" components={{ link: "a" }} />`),
      ),
      errors: [unknown("terms", "link", "Its tags: <offer>.")],
    },
    {
      ...inJsx(
        "a key in a const, a renamed import, Next",
        `import { T as Text } from "@comvi/next"; const KEY = "privacy"; <Text i18nKey={KEY} components={{ x: "a" }} />`,
      ),
      errors: [unknown("privacy", "x", "Its tags: <policy>.")],
    },
    {
      ...inJsx(
        "a tag of neither key",
        react(`<T i18nKey={a ? "terms" : "privacy"} components={{ x: "a" }} />`),
      ),
      errors: [unknown('terms" or "privacy', "x", "Its tags: <em>, <link>, <b>, <policy>.")],
    },
  ].map((c) => ({ ...c, options: catalogs })),
});

jsx.run("tag-names with requireAll in JSX", tagNames, {
  valid: [
    inJsx(
      "a name with dashes in Vue's JSX",
      `import { T } from "@comvi/vue"; <T i18nKey="nested-name" my-tag={(c) => c} />`,
    ),
    inJsx(
      "children for a tag named children",
      react(`<T i18nKey="slots" default={(c) => c}>{(c) => <b>{c}</b>}</T>`),
    ),
    inJsx(
      "handlers and components",
      react(`<T i18nKey="terms" link={(c) => <a>{c}</a>} components={{ b: "b", em: "em" }} />`),
    ),
    inJsx("a map from elsewhere", react(`<T i18nKey="terms" components={map} />`)),
    inJsx("a map with a spread", react(`<T i18nKey="terms" components={{ ...map }} />`)),
    inJsx("a message without tags", react(`<T i18nKey="title" />`)),
  ].map((c) => ({ ...c, options: all })),
  invalid: [
    ...['"a"', "{null}", "{false}"].map((value) => ({
      ...inJsx(`the attribute policy=${value}`, react(`<T i18nKey="privacy" policy=${value} />`)),
      errors: [missing("privacy", "policy")],
    })),
    {
      ...inJsx(
        "a comment for content",
        react(`<T i18nKey="slots" default={(c) => c}>{/* b */}</T>`),
      ),
      errors: [missing("slots", "children")],
    },

    {
      ...inJsx("a renderer that is undefined", react(`<T i18nKey="privacy" policy={undefined} />`)),
      errors: [missing("privacy", "policy")],
    },
    {
      ...inJsx(
        "a tag nothing renders",
        react(`<T i18nKey="terms" components={{ link: "a", em: "em" }} />`),
      ),
      errors: [missing("terms", "b")],
    },
    {
      ...inJsx("no renderer at all", react(`<T i18nKey="privacy" />`)),
      errors: [missing("privacy", "policy")],
    },
  ].map((c) => ({ ...c, options: all })),
});

espree.run("tag-names without TypeScript", tagNames, {
  valid: [
    {
      ...inJsx("a tag", react(`<T i18nKey="terms" components={{ link: "a" }} />`)),
      options: catalogs,
    },
  ],
  invalid: [
    {
      ...inJsx("no tag", react(`<T i18nKey="terms" components={{ x: "a" }} />`)),
      errors: [unknown("terms", "x", TERMS)],
      options: catalogs,
    },
  ],
});

/** A file of the fixture that has a `nuxt.config.ts`. */
const inNuxt = (name: string, code: string) => ({
  name,
  code,
  filename: path.resolve(import.meta.dirname, "fixtures/nuxt/app/pages/index.vue"),
});

const page = (template: string, script = `import { T } from "@comvi/vue";`) =>
  `<script setup lang="ts">\n${script}\n</script>\n<template>\n${template}\n</template>`;

vue.run("tag-names in Vue", tagNames, {
  valid: [
    inNuxt(
      "a T of defineOptions",
      `<script setup>defineOptions({ components: { T: Table } })</script><template><T i18n-key="terms"><template #body>x</template></T></template>`,
    ),
    inVue(
      "a global T outside Nuxt",
      `<template><T i18n-key="terms"><template #body>x</template></T></template>`,
    ),
    inNuxt(
      "a T of the file's own components",
      `<script>import Table from "./Table.vue"; export default defineComponent({ components: { T: Table } });</script><template><T i18n-key="terms"><template #body>x</template></T></template>`,
    ),
    inVue(
      "an attribute named at run time",
      page(`<T i18n-key="terms" :[field]="'shop'"><template #offer>x</template></T>`),
    ),
    inVue(
      "the ns attribute",
      page(`<T ns="shop" i18n-key="terms"><template #offer>x</template></T>`),
    ),
    inVue(
      "a T of v-slot",
      page(`<Provider v-slot="{ T }"><T i18n-key="terms"><template #x>x</template></T></Provider>`),
    ),
    inVue(
      "slots and components",
      page(
        `<T i18n-key="terms" :components="{ b: 'b' }"><template #link="{ children }">{{ children }}</template></T>`,
      ),
    ),
    inVue(
      "a slot on the component",
      page(`<T i18n-key="terms" v-slot:link="{ children }">{{ children }}</T>`),
    ),
    inVue(
      "a slot named at run time",
      page(`<T i18n-key="terms"><template #[name]>x</template></T>`),
    ),
    inVue(
      "slots passed on",
      page(
        `<T i18n-key="terms"><template v-for="(_, name) in $slots" #[name]="p"><slot :name="name" v-bind="p" /></template></T>`,
      ),
    ),
    inVue(
      "props passed on",
      page(`<T v-bind="$attrs" i18n-key="terms"><template #x>x</template></T>`),
    ),
    inVue(
      "a key of a wrapper's prop",
      page(
        `<T :i18n-key="k"><template #x>x</template></T>`,
        `import { T } from "@comvi/vue"; defineProps<{ k: "terms" }>();`,
      ),
    ),
    inVue(
      "a key of v-for named like a const",
      page(
        `<T v-for="key in keys" :i18n-key="key"><template #x>x</template></T>`,
        `import { T } from "@comvi/vue"; const key = "terms";`,
      ),
    ),
  ].map((c) => ({ ...c, options: catalogs })),
  invalid: [
    {
      ...inNuxt(
        "the auto-imported T beside an object that has a T",
        `<script setup>const registry = { T: Widget };</script><template><T i18n-key="terms"><template #body>x</template></T></template>`,
      ),
      errors: [unknown("terms", "body", TERMS)],
      options: catalogs,
    },
    {
      ...inVue("a misspelt slot", page(`<T i18n-key="terms"><template #lnk>x</template></T>`)),
      errors: [{ ...unknown("terms", "lnk", TERMS), line: 5 }],
    },
    {
      ...inVue("a misspelt entry", page(`<T :i18n-key="'terms'" :components="{ lnk: 'a' }" />`)),
      errors: [unknown("terms", "lnk", TERMS)],
    },
    {
      ...inNuxt(
        "Nuxt's auto-imports",
        page(
          `<T i18n-key="terms"><template #lnk>x</template></T><Shop i18n-key="terms"><template #link>x</template></Shop>`,
          `const { T: Shop } = useI18n("shop");`,
        ),
      ),
      errors: [unknown("terms", "lnk", TERMS), unknown("terms", "link", "Its tags: <offer>.")],
    },
  ].map((c) => ({ ...c, options: catalogs })),
});

vue.run("tag-names with requireAll in Vue", tagNames, {
  valid: [
    inVue(
      "the shorthand of a handler with the attribute's name",
      page(`<T i18n-key="privacy" :policy />`),
    ),

    inVue(
      "a slot by name",
      page(`<T i18n-key="privacy"><template #policy="{ children }">{{ children }}</template></T>`),
    ),
    inVue(
      "the default slot for a tag named default",
      page(
        `<T i18n-key="slots" :children="(c) => c"><template #default="{ children }">{{ children }}</template></T>`,
      ),
    ),
    inVue("an attribute with dashes", page(`<T i18n-key="nested-name" :my-tag="(c) => c" />`)),
    inVue(
      "a slot named at run time",
      page(`<T i18n-key="terms"><template #[name]>x</template></T>`),
    ),
  ].map((c) => ({ ...c, options: all })),
  invalid: [
    {
      ...inVue(
        "a tag nothing renders",
        page(`<T i18n-key="terms" :components="{ b: 'b', em: 'em' }" />`),
      ),
      errors: [missing("terms", "link")],
      options: all,
    },
  ],
});

const markup = (body: string) =>
  `<script lang="ts">\n  import { T, useI18n } from "@comvi/svelte";\n  let { k, map, link } = $props();\n  const ui = useI18n("shop");\n</script>\n${body}`;

svelte.run("tag-names in Svelte", tagNames, {
  valid: [
    inSvelte(
      "snippets and components",
      markup(
        `<T i18nKey="terms" components={{ b: "b" }}>{#snippet link(children: string)}{children}{/snippet}</T>`,
      ),
    ),
    inSvelte("a wrapper", markup(`<T i18nKey={k} components={map}>{#snippet x()}x{/snippet}</T>`)),
    inSvelte("a key put together", markup(`<T i18nKey="te{k}">{#snippet x()}x{/snippet}</T>`)),
    inSvelte(
      "props passed on",
      markup(`<T i18nKey="terms" {...map}>{#snippet x()}x{/snippet}</T>`),
    ),
  ].map((c) => ({ ...c, options: catalogs })),
  invalid: [
    {
      ...inSvelte(
        "a misspelt snippet",
        markup(`<T i18nKey="terms">{#snippet lnk()}x{/snippet}</T>`),
      ),
      errors: [unknown("terms", "lnk", TERMS)],
    },
    {
      ...inSvelte("a misspelt entry", markup(`<T i18nKey="terms" components={{ lnk: "a" }} />`)),
      errors: [unknown("terms", "lnk", TERMS)],
    },
    {
      ...inSvelte(
        "the bound T",
        markup(`<ui.T i18nKey="terms">{#snippet link()}x{/snippet}</ui.T>`),
      ),
      errors: [unknown("terms", "link", "Its tags: <offer>.")],
    },
  ].map((c) => ({ ...c, options: catalogs })),
});

svelte.run("tag-names with requireAll in Svelte", tagNames, {
  valid: [
    {
      ...inSvelte(
        "a snippet by name",
        markup(`<T i18nKey="privacy">{#snippet policy()}x{/snippet}</T>`),
      ),
      options: all,
    },
  ],
  invalid: [
    {
      ...inSvelte(
        "a comment for content",
        `<script>import { T } from "@comvi/svelte";</script><T i18nKey="slots" default={(c) => c}><!-- b --></T>`,
      ),
      options: all,
      errors: [missing("slots", "children")],
    },

    {
      ...inSvelte("a tag nothing renders", markup(`<T i18nKey="privacy" />`)),
      errors: [missing("privacy", "policy")],
      options: all,
    },
  ],
});

describe("tag-names and the catalogs on disk", () => {
  let dir: string;
  const lint = (options: object) =>
    new Linter({ cwd: dir })
      .verify(
        react(
          `<><T i18nKey="a" components={{ x: "b" }} /><T i18nKey="a" components={{ y: "b" }} /></>`,
        ),
        [
          {
            files: ["**/*.tsx"],
            languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
            plugins: { "@comvi": { rules: { "tag-names": tagNames } } },
            rules: { "@comvi/tag-names": ["error", options] },
          },
        ] as Linter.Config[],
        "Page.tsx",
      )
      .map((m) => m.message);

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "comvi-eslint-"));
    fs.mkdirSync(path.join(dir, "locales"));
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    fs.rmSync(dir, { recursive: true });
  });

  it("a catalog edited between two runs → the second run reads the edit", () => {
    const file = path.join(dir, "locales/en.json");
    fs.writeFileSync(file, `{"a":"<x>1</x>"}`);
    const before = lint({ from: "locales" });
    fs.writeFileSync(file, `{"a":"<y>1</y> and more"}`);
    vi.advanceTimersByTime(1000);

    const after = lint({ from: "locales" });

    expect(before).toEqual([unknown("a", "y", "Its tags: <x>.").message]);
    expect(after).toEqual([unknown("a", "x", "Its tags: <y>.").message]);
  });

  it("a catalog that is no JSON → one report that names the file, and none on the names", () => {
    fs.writeFileSync(path.join(dir, "locales/en.json"), `{"a":`);

    const messages = lint({ from: "locales" });

    expect(messages).toEqual([
      expect.stringMatching(
        /^\[@comvi\/eslint-plugin\] tag-names cannot read the catalogs: .*en\.json: invalid JSON/,
      ),
    ]);
  });

  it("a folder that is not there → one report", () => {
    const messages = lint({ from: "nowhere" });

    expect(messages).toEqual([expect.stringContaining("cannot read the catalogs: ENOENT")]);
  });

  it("a layout of the app's own → read by fileTemplate", () => {
    fs.writeFileSync(path.join(dir, "locales/en.default.json"), `{"a":"<x>1</x>"}`);

    const messages = lint({ from: "locales", fileTemplate: "{languageTag}.{namespace}.json" });

    expect(messages).toEqual([unknown("a", "y", "Its tags: <x>.").message]);
  });

  it("a catalog saved half-way after a good reading → the good reading still counts", () => {
    const file = path.join(dir, "locales/en.json");
    fs.writeFileSync(file, `{"a":"<x>1</x>"}`);
    lint({ from: "locales" });
    fs.writeFileSync(file, `{"a":"<x>1</`);
    vi.advanceTimersByTime(1000);

    const messages = lint({ from: "locales" });

    expect(messages).toEqual([unknown("a", "y", "Its tags: <x>.").message]);
  });

  it("many files linted, no catalog changed → each catalog is read once", () => {
    fs.writeFileSync(path.join(dir, "locales/en.json"), `{"a":"<x>1</x>"}`);
    const reads = vi.spyOn(fs, "readFileSync");

    for (let i = 0; i < 5; i++) {
      lint({ from: "locales" });
      vi.advanceTimersByTime(1000);
    }
    const files = reads.mock.calls.map(([file]) => path.basename(String(file)));
    reads.mockRestore();

    expect(files.filter((file) => file === "en.json")).toHaveLength(1);
  });

  it("a file in place of a folder → one report that says so", () => {
    fs.writeFileSync(path.join(dir, "schema.json"), "{}");

    const messages = lint({ from: "schema.json" });

    expect(messages).toEqual([expect.stringContaining("schema.json is not a folder of catalogs")]);
  });
});
