import { promises as fs } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";
import { listSourceFiles } from "../../src/core/SourceFiles";
import { findUnusedKeys } from "../../src/core/UnusedKeys";
import { makeTempDir, removeTempDirs } from "../helpers";

/**
 * Ways a translator travels before it is called with a key only the run knows (`k`). Each case
 * names a key such a call may ask for: whether the way is followed or not, that key is never
 * unused.
 */

const PACKAGES = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const KEYS = { default: ["a.b", "a.c", "x"], shop: ["a.b", "a.c", "x"] };

const cases: [way: string, asked: string, files: Record<string, string>][] = [
  [
    "vue options methods",
    "x",
    {
      "A.vue": `<script>export default { data(){return {k:load()}}, methods:{ label(){ return this.$t(this.k) } } }</script><template>{{ label() }}</template>`,
    },
  ],
  [
    "vue setup() return",
    "x",
    {
      "A.vue": `<script>import {useI18n} from "@comvi/vue"; export default { setup(){ const { t } = useI18n(); return { t, k: load() } } }</script><template>{{ t(k) }}</template>`,
    },
  ],
  [
    "vue setup() return renamed",
    "shop:x",
    {
      "A.vue": `<script>import {useI18n} from "@comvi/vue"; export default { setup(){ const { t } = useI18n("shop"); return { tr: t } } }</script><template>{{ tr(k) }}</template>`,
    },
  ],
  [
    "vue setup spread result",
    "shop:x",
    {
      "A.vue": `<script>export default { setup(){ return { ...useI18n("shop") } } }</script><template>{{ t(k) }}</template>`,
    },
  ],
  [
    "vue v-bind obj on T",
    "shop:x",
    {
      "A.vue": `<script setup>const { T } = useI18n("shop")</script><template><T v-bind="props" /></template>`,
    },
  ],
  [
    "vue v-t via component is",
    "shop:x",
    {
      "A.vue": `<script setup>const { T } = useI18n("shop")</script><template><component :is="T" :i18n-key="k" /></template>`,
    },
  ],
  ["vue slot prop t", "x", { "A.vue": `<template><P v-slot="{ t }">{{ t(k) }}</P></template>` }],
  [
    "vue destruct slot",
    "x",
    {
      "A.vue": `<template><P v-slot="{ t: tr }">{{ tr(k) }}</P></template>`,
      "P.vue": `<script setup>const { t } = useI18n()</script><template><slot :t="t" /></template>`,
    },
  ],
  [
    "provide/inject",
    "shop:x",
    {
      "a.ts": `const { t } = useI18n("shop"); provide("tr", t);`,
      "b.ts": `const f = inject("tr"); f(k)`,
    },
  ],
  [
    "react context",
    "shop:x",
    {
      "a.tsx": `const { t } = useI18n("shop"); <Ctx.Provider value={t}/>`,
      "b.tsx": `const f = useContext(Ctx); f(k)`,
    },
  ],
  [
    "react ref",
    "shop:x",
    {
      "a.tsx": `const ref = useRef(); const { t } = useI18n("shop"); ref.current = t; ref.current(k)`,
    },
  ],
  [
    "useCallback",
    "shop:x",
    { "a.tsx": `const { t } = useI18n("shop"); const f = useCallback((k) => t(k), [t]);` },
  ],
  [
    "custom hook spread",
    "shop:x",
    {
      "h.ts": `export const useShop = () => ({ ...useI18n("shop"), y: 1 })`,
      "a.ts": `const { t } = useShop(); t(k)`,
    },
  ],
  [
    "rest of result",
    "shop:x",
    { "a.ts": `const { locale, ...rest } = useI18n("shop"); rest.t(k)` },
  ],
  [
    "rest given away",
    "shop:x",
    { "a.ts": `const { locale, ...rest } = useI18n("shop"); go(rest)` },
  ],
  ["class field", "x", { "a.ts": `class A { i18n = createI18n({}); go(k) { this.i18n.t(k) } }` }],
  [
    "class field other name",
    "shop:x",
    { "a.ts": `class A { tr = i18n.ns("shop"); go(k) { this.tr(k) } }` },
  ],
  [
    "ctor param prop",
    "x",
    {
      "a.ts": `class A { constructor(private translator: I18n) {} go(k) { this.translator.t(k) } }`,
      "b.ts": `new A(createI18n({}))`,
    },
  ],
  [
    "Object.assign",
    "shop:x",
    { "a.ts": `const o = {}; Object.assign(o, useI18n("shop")); o.t(k)` },
  ],
  ["array t", "shop:x", { "a.ts": `const fs = [useI18n("shop").t]; fs[0](k)` }],
  ["comma", "shop:x", { "a.ts": `(0, useI18n("shop").t)(k)` }],
  [
    "iife result",
    "shop:x",
    { "a.ts": `const t2 = (() => { const { t } = useI18n("shop"); return t })(); t2(k)` },
  ],
  [
    "async fn",
    "shop:x",
    {
      "a.ts": `async function g() { return getI18n({ ns: "shop" }) } const { t: q } = await g(); q(k)`,
    },
  ],
  [
    "promise all",
    "shop:x",
    { "a.ts": `const [{ t }, p] = await Promise.all([getI18n({ ns: "shop" }), params]); t(k)` },
  ],
  [
    "promise all renamed",
    "shop:x",
    { "a.ts": `const [i, p] = await Promise.all([getI18n({ ns: "shop" }), params]); i.t(k)` },
  ],
  [
    "generator",
    "shop:x",
    { "a.ts": `function* g() { yield useI18n("shop").t } for (const f of g()) f(k)` },
  ],
  ["tagged", "shop:x", { "a.ts": "const f = useI18n('shop').t; f`x`; g`${f}`" }],
  [
    "default param",
    "shop:x",
    { "a.ts": `const S = i18n.ns("shop"); function f(k, tr = S) { return tr(k) }` },
  ],
  [
    "default destr",
    "shop:x",
    { "a.ts": `const S = i18n.ns("shop"); const { tr = S } = opts; tr(k)` },
  ],
  ["reflect", "shop:x", { "a.ts": `const S = i18n.ns("shop"); Reflect.apply(S, null, [k])` }],
  ["computed member", "shop:x", { "a.ts": `const r = useI18n("shop"); r["t"](k)` }],
  ["computed dyn member", "shop:x", { "a.ts": `const r = useI18n("shop"); r[m](k)` }],
  [
    "ns import",
    "shop:x",
    { "a.ts": `import * as V from "@comvi/vue"; const { t } = V.useI18n("shop"); t(k)` },
  ],
  ["ns import away", "shop:x", { "a.ts": `import * as V from "@comvi/vue"; go(V)` }],
  [
    "renamed hook",
    "shop:x",
    { "a.ts": `import { useI18n as use } from "@comvi/vue"; const { t: q } = use("shop"); q(k)` },
  ],
  [
    "hook given away",
    "shop:x",
    {
      "a.ts": `import { useI18n } from "@comvi/vue"; const { t: q } = wrap(useI18n)("shop"); q(k)`,
    },
  ],
  [
    "hook with this ns param",
    "shop:x",
    { "a.ts": `const useNs = (ns) => useI18n(ns); const { t: q } = useNs("shop"); q(k)` },
  ],
  [
    "require",
    "shop:x",
    {
      "a.js": `const { useI18n } = require("@comvi/react"); const { t: q } = useI18n("shop"); q(k)`,
    },
  ],
  [
    "require renamed",
    "shop:x",
    { "a.js": `const { useI18n: u } = require("@comvi/react"); const { t: q } = u("shop"); q(k)` },
  ],
  [
    "dynamic import",
    "shop:x",
    { "a.js": `const { createI18n: c } = await import("@comvi/core"); c({}).ns("shop")(k)` },
  ],
  [
    "lib t local wrapper pkg",
    "x",
    { "a.js": `import { useI18n } from "@acme/i18n"; const { t: q } = useI18n(); q(k)` },
  ],
  [
    "alias dir hook",
    "shop:x",
    {
      "h.ts": `export function useTr() { return useI18n("shop") }`,
      "a.ts": `import { useTr } from "@/h"; const { t: q } = useTr(); q(k)`,
    },
  ],
  [
    "export as object",
    "shop:x",
    {
      "h.ts": `const { t: q } = useI18n("shop"); export default { q }`,
      "a.ts": `import o from "./h"; o.q(k)`,
    },
  ],
  [
    "module.exports",
    "shop:x",
    {
      "h.js": `const q = i18n.ns("shop"); module.exports = { q }`,
      "a.js": `const { q } = require("./h"); q(k)`,
    },
  ],
  [
    "module.exports direct",
    "shop:x",
    { "h.js": `module.exports = i18n.ns("shop")`, "a.js": `const q = require("./h"); q(k)` },
  ],
  [
    "module.exports.i18n renamed",
    "x",
    {
      "h.js": `exports.i18n = createI18n({})`,
      "a.js": `const { i18n: q } = require("./h"); q.t(k)`,
    },
  ],
  ["window.i18n", "x", { "h.js": `window.i18n = createI18n({})`, "a.js": `window.i18n.t(k)` }],
  ["window.tr", "x", { "h.js": `window.tr = createI18n({}).t`, "a.js": `window.tr(k)` }],
  [
    "export * as",
    "shop:x",
    {
      "h.ts": `export const q = i18n.ns("shop")`,
      "i.ts": `export * as tr from "./h"`,
      "a.ts": `import { tr } from "./i"; tr.q(k)`,
    },
  ],
  [
    "import * as local",
    "shop:x",
    { "h.ts": `export const q = i18n.ns("shop")`, "a.ts": `import * as tr from "./h"; tr.q(k)` },
  ],
  [
    "import * local computed",
    "shop:x",
    { "h.ts": `export const q = i18n.ns("shop")`, "a.ts": `import * as tr from "./h"; tr[m](k)` },
  ],
  [
    "import() local",
    "shop:x",
    {
      "h.ts": `export const q = i18n.ns("shop")`,
      "a.ts": `const { q: z } = await import("./h"); z(k)`,
    },
  ],
  [
    "import() local then",
    "shop:x",
    { "h.ts": `export const q = i18n.ns("shop")`, "a.ts": `import("./h").then((m) => m.q(k))` },
  ],
  [
    "svelte store/context",
    "shop:x",
    {
      "A.svelte": `<script>const i = useI18n("shop"); setContext("i", i)</script>`,
      "B.svelte": `<script>const j = getContext("i")</script>{j.t(k)}`,
    },
  ],
  [
    "svelte $derived",
    "shop:x",
    { "A.svelte": `<script>const i = useI18n("shop"); const f = $derived(i.t)</script>{f(k)}` },
  ],
  [
    "svelte @const",
    "shop:x",
    { "A.svelte": `<script>const i = useI18n("shop")</script>{#if x}{@const f = i.t}{f(k)}{/if}` },
  ],
  [
    "svelte spread comp",
    "shop:x",
    { "A.svelte": `<script>const i = useI18n("shop")</script><i.T {...p} />` },
  ],
  [
    "svelte component ref",
    "shop:x",
    { "A.svelte": `<script>const i = useI18n("shop"); const C = i.T</script><C i18nKey={k} />` },
  ],
  [
    "svelte:component",
    "shop:x",
    {
      "A.svelte": `<script>const i = useI18n("shop")</script><svelte:component this={i.T} {...p} />`,
    },
  ],
  [
    "svelte await",
    "shop:x",
    {
      "A.svelte": `<script>const i = getI18n({ns:"shop"})</script>{#await i then { t: q }}{q(k)}{/await}`,
    },
  ],
  [
    "svelte {@render}",
    "shop:x",
    {
      "A.svelte": `<script>const { t: q } = useI18n("shop")</script>{#snippet s(f)}{f(k)}{/snippet}{@render s(q)}`,
    },
  ],
  [
    "solid props",
    "shop:x",
    {
      "A.tsx": `const { t } = useI18n("shop"); <B tr={t} />`,
      "B.tsx": `export const B = (p) => p.tr(k)`,
    },
  ],
  [
    "jsx T as prop",
    "shop:x",
    { "A.tsx": `const { T } = useI18n("shop"); <B as={T} i18nKey={k} />` },
  ],
  [
    "T exported in map",
    "x",
    { "A.tsx": `import { T } from "@comvi/react"; const m = { T }; <m.T i18nKey={k} />` },
  ],
  [
    "T spread ns",
    "shop:x",
    { "A.tsx": `import { T } from "@comvi/react"; <T i18nKey={k} {...p} />` },
  ],
  ["T ns dyn", "shop:x", { "A.tsx": `import { T } from "@comvi/react"; <T i18nKey={k} ns={n} />` }],
  [
    "wrapper component",
    "shop:x",
    {
      "A.tsx": `import { T } from "@comvi/react"; export const S = (p) => <T ns="shop" {...p} />`,
      "B.tsx": `<S i18nKey={k} />`,
    },
  ],
  [
    "h with children ns",
    "shop:x",
    { "A.ts": `import { T } from "@comvi/vue"; h(T, { i18nKey: k, ns: "shop" })` },
  ],
  ["h dyn props", "shop:x", { "A.ts": `import { T } from "@comvi/vue"; h(T, p)` }],
  [
    "keys via record+concat no text",
    "a.b",
    { "A.ts": `const { t } = useI18n(); const p = ["a", s].join("."); t(p)` },
  ],
  [
    "key in nested object path",
    "a.b",
    {
      "A.ts": `const { t } = useI18n(); const flat = { a: { b: 1 } }; for (const k of walk(flat)) t(k)`,
    },
  ],
  [
    "t in try/switch",
    "shop:x",
    { "A.ts": `let f; switch (z) { case 1: f = useI18n("shop").t } f(k)` },
  ],
  [
    "let in closure",
    "shop:x",
    { "A.ts": `let f; init(() => { f = i18n.ns("shop") }); export const go = () => f(k)` },
  ],
  [
    "exported let",
    "shop:x",
    {
      "A.ts": `export let f; export const init = () => { f = i18n.ns("shop") }`,
      "B.ts": `import { f } from "./A"; f(k)`,
    },
  ],
  ["destruct assign", "shop:x", { "A.ts": `let f; ({ t: f } = useI18n("shop")); f(k)` }],
  ["array destruct assign", "shop:x", { "A.ts": `let f; [f] = [i18n.ns("shop")]; f(k)` }],
  ["for init", "shop:x", { "A.ts": `for (const f = i18n.ns("shop"); ;) f(k)` }],
  ["for of translators", "shop:x", { "A.ts": `for (const f of [i18n.ns("shop")]) f(k)` }],
  ["ns var changed", "shop:x", { "A.ts": `let n = "default"; n = "shop"; useI18n(n).t(k)` }],
  ["ns from param", "shop:x", { "A.ts": `const f = (n) => useI18n(n).t(k)` }],
  ["ns enum", "shop:x", { "A.ts": `enum N { S = "shop" } useI18n(N.S).t(k)` }],
  ["ns map", "shop:x", { "A.ts": `const N = { s: "shop" }; N.s; useI18n(N[z]).t(k)` }],
  ["ns template", "shop:x", { "A.ts": "useI18n(`sh${'op'}`).t(k)" }],
  ["ns concat", "shop:x", { "A.ts": "useI18n('sh' + z).t(k)" }],
  [
    "getI18n opts var",
    "shop:x",
    { "A.ts": `const o = { ns: "shop" }; const { t } = await getI18n(o); t(k)` },
  ],
  [
    "getI18n opts mutated",
    "shop:x",
    { "A.ts": `const o = { locale }; o.ns = "shop"; const { t } = await getI18n(o); t(k)` },
  ],
  ["t opts mutated", "shop:x", { "A.ts": `const o = {}; o.ns = "shop"; i18n.t(k, o)` }],
  ["t opts let", "shop:x", { "A.ts": `let o; if (z) o = { ns: "shop" }; i18n.t(k, o)` }],
  ["nullish ns", "shop:x", { "A.ts": `useI18n(z ?? "shop").t(k)` }],
  ["empty ns", "x", { "A.ts": `useI18n("").t(k)` }],
  [
    "a name two files export, by an alias",
    "x",
    {
      "1.ts": `export const q = i18n.ns("shop")`,
      "2.ts": `export { q } from "@acme/i18n"`,
      "a.ts": `import { q } from "@/q"; q(k)`,
    },
  ],
  [
    "items written in a loop",
    "x",
    {
      "a.ts": `const rows = [{ key: "a.b" }]; for (const row of rows) row.key = k; i18n.t(rows[0].key)`,
    },
  ],
  [
    "a barrel of the package",
    "shop:x",
    {
      "i18n.ts": `export * from "@comvi/react"`,
      "a.ts": `import { useI18n as use } from "./i18n"; const { t: q } = use("shop"); q(k)`,
    },
  ],
  [
    "an exported t in a file read as text",
    "shop:x",
    {
      "i18n.ts": `export const tr = i18n.ns("shop").bind(null); export const say = i18n.t`,
      "a.mdx": `import { say } from "./i18n"\n\n{say(k, { ns: "shop" })}`,
    },
  ],
  // --- Second review -------------------------------------------------------
  [
    "names given to each other in a ring",
    "shop:x",
    {
      "a.ts": `let a = i18n.ns("shop"), b = i18n.t, c = i18n.t; a("-");
               if (z) a = b; if (z) b = c; if (z) c = a; b(k)`,
    },
  ],
  ["bind with the key", "shop:x", { "a.ts": `const f = i18n.ns("shop").bind(null, k); f()` }],
  ["bind with a spread", "shop:x", { "a.ts": `const f = i18n.ns("shop").bind(...args); f()` }],
  ["an empty ns of a bound t", "shop:x", { "a.ts": `i18n.ns("shop")(k, { ns: "" })` }],
  ["an empty ns of has()", "shop:x", { "a.ts": `useI18n("shop").has(k, { ns: "" })` }],
  ["an empty ns of <T>", "x", { "a.tsx": `<T i18nKey={k} ns="" />` }],
  [
    "options used by two calls",
    "x",
    {
      "a.ts": `const tr = i18n.ns("shop"); const o = { ns: "default" } as const;
               const show = (f, p) => f(k, p); show(tr, o); tr("other", o);`,
    },
  ],
  [
    "a bound <T> or the exported one",
    "shop:x",
    {
      "a.tsx": `import { T } from "@comvi/react"; const { T: Shop } = useI18n("shop");
                const Label = flag ? Shop : T; <Label i18nKey={k} ns="default" />`,
    },
  ],
  [
    "a destructured i18n prop",
    "shop:x",
    {
      "a.tsx": `const i18n = createI18n({}); <App i18n={i18n} />;`,
      "b.tsx": `function App({ i18n: { ns } }) { return ns("shop")(k) }`,
    },
  ],
  [
    "a composable no file imports",
    "shop:x",
    {
      "composables/useShop.ts": `export const useShop = () => useI18n("shop").t`,
      "a.vue": `<script setup>const tr = useShop()</script><template>{{ tr(k) }}</template>`,
    },
  ],
  [
    "a composable from #imports",
    "shop:x",
    {
      "composables/useShop.ts": `import { useI18n } from "#imports"; export const useShop = () => useI18n("shop").t`,
      "a.vue": `<script setup>import { useShop } from "#imports"; const tr = useShop()</script><template>{{ tr(k) }}</template>`,
    },
  ],
  [
    "a default export no file imports",
    "shop:x",
    {
      "composables/use-shop.ts": `export default () => useI18n("shop").t`,
      "a.ts": `const tr = useShop(); tr(k)`,
    },
  ],
  [
    "a useI18n of the app from #imports",
    "shop:x",
    {
      "composables/i18n.ts": `export const useI18n = () => wrap(useNuxtApp())`,
      "a.ts": `import { useI18n } from "#imports"; const { t: q } = useI18n(); q(k)`,
    },
  ],
  [
    "a translator no file imports",
    "shop:x",
    {
      "utils/tr.ts": `export const shopText = useNuxtApp().$i18n.ns("shop")`,
      "a.vue": `<template>{{ shopText(k) }}</template>`,
    },
  ],
  [
    "a computed member of a barrel",
    "shop:x",
    {
      "lib.ts": `export const q = i18n.ns("shop")`,
      "index.ts": `export * from "./lib"`,
      "a.ts": `import * as api from "."; api[m](k)`,
      "z.ts": `import * as api from "./index"; api[m](k)`,
    },
  ],
  [
    "a computed member of a module behind an alias",
    "shop:x",
    {
      "src/lib.ts": `export const q = i18n.ns("shop")`,
      "a.ts": `import * as l from "@/lib"; l[m](k)`,
    },
  ],
  [
    "a computed member of a package of the workspace",
    "shop:x",
    {
      "packages/ui/src/index.ts": `export const q = i18n.ns("shop")`,
      "a.ts": `import * as l from "@acme/ui"; l[m](k)`,
    },
  ],
  [
    "a default export of the folder",
    "shop:x",
    {
      "shop/a.ts": `import tr from "."; tr(k)`,
      "shop/index.ts": `export default i18n.ns("shop")`,
    },
  ],
  [
    "a default export of the folder of an alias",
    "shop:x",
    { "a.ts": `import tr from "$lib"; tr(k)`, "lib/index.ts": `export default i18n.ns("shop")` },
  ],
  [
    "a computed member of an imported module, read before it",
    "shop:x",
    {
      "a.ts": `const l = await import("./lib"); l[m](k)`,
      "lib.ts": `export const q = i18n.ns("shop")`,
    },
  ],
  [
    "a function two files export, by an alias",
    "x",
    {
      "1.ts": `export const useQ = () => i18n.ns("shop")`,
      "2.ts": `export const useQ = 1`,
      "a.ts": `import { useQ } from "@/1"; useQ()(k)`,
    },
  ],
  [
    "a useI18n of the app from #imports, in one namespace",
    "x",
    {
      "composables/i18n.ts": `import { useI18n as use } from "@comvi/vue"; export const useI18n = () => use("shop")`,
      "a.ts": `import { useI18n } from "#imports"; const { t: q } = useI18n(); q(k)`,
    },
  ],
  ["a key in a written pattern", "x", { "a.ts": `let v; ({ [i18n.t("x")]: v } = o)` }],
  ["a Vue event by a key", "x", { "A.vue": `<template><b @[t('x')]="go" /></template>` }],
  [
    "a Vue slot by a key",
    "x",
    { "A.vue": `<template><A><template #[t('x')]>-</template></A></template>` },
  ],
  ["a Vue attribute by a key", "x", { "A.vue": `<template><b :[t('x')]="go" /></template>` }],
  [
    "a style in a text of a Svelte script",
    "x",
    {
      "A.svelte": `<script>const a = "<style>"; const l = t("x"); const b = "</style>"</script>{l}`,
    },
  ],
  [
    "the same, with styles Svelte does not read",
    "x",
    {
      "A.svelte": `<script>const a = "<style>"; const l = t("x"); const b = "</style>"</script>{l}<style lang="scss">$x: 1; // no
</style>`,
    },
  ],
  ["$t given to a component", "x", { "A.vue": `<template><Row :format="$t" /></template>` }],
  [
    "$t provided",
    "x",
    { "A.vue": `<script>export default { provide() { return { tr: this.$t } } }</script>` },
  ],
  ["the t of a package given away", "x", { "a.ts": `const { t } = useAcme(); start(t)` }],
  ["a constant start of a key", "a.b", { "a.ts": `const start = "a."; render(start + state)` }],
  [
    "a constant start in a template",
    "a.b",
    { "a.ts": 'const start = "a."; render(`${start}${s}`)' },
  ],
  [
    "a constant end added",
    "a.b",
    { "a.ts": `const end = ".b"; let s = load(); s += end; render(s)` },
  ],
  [
    "a catalog read whole",
    "shop:x",
    { "a.ts": `import shop from "./locales/shop.json"; Object.entries(shop).map(show)` },
  ],
  [
    "a catalog read whole, behind an alias",
    "shop:x",
    { "a.ts": `import shop from "@/../locales/shop.json"; for (const k in shop) show(shop, k)` },
  ],
  [
    "a catalog given to a component",
    "shop:x",
    { "a.tsx": `import shop from "@/locales/shop.json"; <Faq items={shop} />` },
  ],
  [
    "a catalog spread in a list",
    "shop:x",
    { "a.ts": `import * as shop from "./locales/shop.json"; go([...shop])` },
  ],
  ["text: a space before the call", "x", { "a.mdx": `# {t (k)}` }],
  ["text: an optional call", "x", { "a.astro": `<p>{t?.(k)}</p>` }],
  ["text: a comment before the call", "x", { "a.html": `<script>t /* c */ (k)</script>` }],
  ["text: a t in an attribute", "x", { "a.html": `<p x-text="t(k)"></p>` }],
  ["text: a t given away", "x", { "a.astro": `<Row label={t} />` }],
  ["text: a renamed t", "x", { "a.astro": `---\nconst { t: q } = useI18n()\n---\n{q(k)}` }],
  ["text: a member t", "x", { "a.astro": `---\nconst q = useI18n().t\n---\n{q(k)}` }],
  ["text: a computed t", "x", { "a.astro": `---\nconst q = useI18n()["t"]\n---\n{q(k)}` }],
  [
    "text: a t of a namespace",
    "shop:x",
    { "a.astro": `---\nconst q = i18n.ns("shop")\n---\n{q(k)}` },
  ],
  [
    "text: a destructured ns()",
    "shop:x",
    { "a.astro": `---\nconst { ns } = i18n\n---\n{ns("shop")(k)}` },
  ],
  ["text: has()", "x", { "a.astro": `{i18n.has(k) && "-"}` }],
  ["text: props spread on <T>", "x", { "a.astro": `<T class="a" {...props} />` }],
  [
    "text: a renamed <T>",
    "x",
    { "a.mdx": `import { T as Say } from "@comvi/react"\n\n<Say {...p} />` },
  ],
  ["text: a bound i18nKey", "x", { "a.html": `<my-t :i18n-key="k"></my-t>` }],
  ["text: an i18nKey in braces", "x", { "a.astro": `<Label i18nKey={k} />` }],
  [
    "text: the instance renamed",
    "x",
    { "a.astro": `---\nconst q = i18n;\n---\n{q.t(k)}<A b={q} />` },
  ],
  ["text: the instance given away", "x", { "a.astro": `<Row translator={i18n} />` }],
  ["text: a key with an escape", "a.b", { "a.mdx": String.raw`{t("a\u002eb")}` }],
  ["text: a key with an entity", "a.b", { "a.html": `<b data-key="a&#46;b"></b>` }],
  [
    "text: an exported translator renamed",
    "shop:x",
    {
      "i18n.ts": `export const tr = i18n.ns("shop")`,
      "a.mdx": `import { tr as q } from "./i18n"\n\n{q(k)}`,
    },
  ],
  [
    "text: an exported function that gives one",
    "shop:x",
    {
      "z.ts": `export const useShop = () => i18n.ns("shop")`,
      "a.astro": `---\nimport { useShop } from "./z"\nconst q = useShop()\n---\n{q(k)}`,
    },
  ],
  [
    "text: a default export",
    "shop:x",
    {
      "tr-shop.ts": `export default i18n.ns("shop")`,
      "a.mdx": `import q from "./tr-shop"\n\n{q(k)}`,
    },
  ],
];
afterEach(removeTempDirs);

it.each(cases)("%s → %j is not called unused", async (_, asked, files) => {
  const dir = await makeTempDir("comvi-unused-translators");
  await fs.mkdir(join(dir, "node_modules"));
  for (const name of ["vue", "svelte"]) {
    const { resolve: find } = createRequire(join(PACKAGES, name, "package.json"));
    const from = dirname(find(`${name}/package.json`));
    await fs.symlink(from, join(dir, "node_modules", name), "junction");
  }
  for (const [path, text] of Object.entries(files)) {
    await fs.mkdir(dirname(join(dir, path)), { recursive: true });
    await fs.writeFile(join(dir, path), text);
  }

  const report = await findUnusedKeys({
    keys: KEYS,
    files: await listSourceFiles({ src: ["."], exclude: [], base: dir, skip: [] }),
    base: dir,
    keep: [],
    catalogs: new Map([[join(dir, "locales/shop.json"), "shop"]]),
  });

  expect(report.unread).toEqual([]);
  expect(report.unused).not.toContain(asked);
});
