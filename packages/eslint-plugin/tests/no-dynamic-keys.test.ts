import { noDynamicKeys } from "../src/rules/no-dynamic-keys";
import { inJsx, inSvelte, inVue, jsx, svelte, vue } from "./tester";

const errors = [{ messageId: "dynamic" }];

jsx.run("no-dynamic-keys in scripts and JSX", noDynamicKeys, {
  valid: [
    inJsx(
      "a sum that mixes a BigInt with a number in some branches",
      'import { t } from "@comvi/react"; t("item." + ((flag ? 1n : 1) + (flag ? 2n : 2)));',
    ),

    inJsx("a sum of constants", "t('k' + (1 + 2))"),
    inJsx(
      "another package's t from an array or import =",
      "import { useTranslation } from 'react-i18next'; const [t] = useTranslation(); t(`a.${b}`); import i18next = require('i18next'); i18next.t(`a.${b}`)",
    ),
    inJsx(
      "t of another package's object",
      "import * as other from 'other-lib'; import { useTranslation } from 'react-i18next'; other.t(`a.${b}`); const { t } = useTranslation(); t(`a.${b}`); const i = useTranslation(); i.t(`a.${b}`)",
    ),
    inJsx("TypeScript's import =", "import t = require('other'); t('a'); import f = N.f; f()"),
    inJsx("a template that is the key alone", "t(`${key}`)"),
    inJsx("a literal", `t("status.open")`),
    inJsx("a choice of literals", `t(open ? "status.open" : "status.closed")`),
    inJsx("a key from a map", `t(LABELS[status])`),
    inJsx("a key in a variable", `(key: Key) => t(key)`),
    inJsx("a template of literals", "const a = 'x'; t(`status.${a}`); t('status.' + 'open')"),
    inJsx("a param put together", "t('greeting', { name: `${first} ${last}` })"),
    inJsx("another package's t", "import { t } from 'other-lib'; t(`a.${b}`)"),
    inJsx("a function that is not t", "translate(`a.${b}`); map.has(`a.${b}`)"),
    inJsx("a T that is not Comvi's", "import { T } from './T'; <T i18nKey={`a.${b}`} />"),
  ],
  invalid: [
    {
      ...inJsx(
        "t of a namespace import's useI18n()",
        'import * as comvi from "@comvi/react"; const { t: tr } = comvi.useI18n(); tr(`a.${b}`)',
      ),
      errors,
    },

    {
      ...inJsx(
        "t and has in a const",
        "import { useI18n } from '@comvi/vue'; const tr = useI18n().t; tr(`a.${b}`); const exists = useI18n('shop').has; exists(`a.${b}`)",
      ),
      errors: [...errors, ...errors],
    },
    {
      ...inJsx("a template", "t(`status.${code}`)"),
      errors: [{ messageId: "dynamic", line: 1, column: 3 }],
    },
    { ...inJsx("a sum", `t("status." + code)`), errors },
    { ...inJsx("a join", `t(["status", code].join("."))`), errors },
    { ...inJsx("a concat", `t("status.".concat(code))`), errors },
    { ...inJsx("a cast", "t(`status.${code}` as Key)"), errors },
    { ...inJsx("one branch", "t(open ? 'a' : `status.${code}`)"), errors },
    { ...inJsx("a default", "t(key ?? `status.${code}`)"), errors },
    { ...inJsx("a const", "const key = `status.${code}`; t(key)"), errors },
    {
      ...inJsx("a method", "i18n.t(`status.${code}`); this.$t(`status.${code}`)"),
      errors: [...errors, ...errors],
    },
    { ...inJsx("the app's own module", "import { t } from '@/i18n'; t(`status.${code}`)"), errors },
    {
      ...inJsx(
        "t under another name",
        "import { useI18n } from '@comvi/react'; const { t: tr } = useI18n(); tr(`a.${b}`)",
      ),
      errors,
    },
    {
      ...inJsx(
        "has",
        "import { useI18n } from '@comvi/solid'; const ui = useI18n(); ui.has(`a.${b}`); const { has } = ui; has('a.' + b)",
      ),
      errors: [...errors, ...errors],
    },
    { ...inJsx("<T>", "import { T } from '@comvi/react'; <T i18nKey={`a.${b}`} />"), errors },
  ],
});

vue.run("no-dynamic-keys in Vue", noDynamicKeys, {
  valid: [
    inVue(
      "a catch parameter named like a const of the script",
      '<script setup>const key = `a.${b}`;</script><template><p @click="() => { try { go() } catch (key) { t(key) } }" /></template>',
    ),

    inVue(
      "a callback's own const named like the script's",
      "<script setup>const key = `a.${b}`</script><template>{{ rows.map((row) => { const key = row.key; return t(key) }) }}</template>",
    ),
    inVue(
      "a callback's parameter named like a const",
      "<script setup>const key = `a.${b}`</script><template>{{ keys.map((key) => t(key)) }}{{ keys.map(({ key }) => t(key)) }}{{ keys.map(([, key = 1, ...rest]) => t(key)) }}</template>",
    ),
    inVue(
      "literals",
      `<template><p :title="$t('a')">{{ t(open ? 'a' : 'b') }}</p><T i18n-key="a" /></template>`,
    ),
    inVue("a key of v-for", `<template><li v-for="key in keys">{{ t(key) }}</li></template>`),
  ],
  invalid: [
    {
      ...inVue("text", "<template><p>{{ t(`a.${b}`) }}</p></template>"),
      errors: [{ messageId: "dynamic", line: 1, column: 19 }],
    },
    { ...inVue("an attribute", `<template><p :title="$t('a.' + b)" /></template>`), errors },
    { ...inVue("<T>", `<template><T :i18n-key="'a.' + b" /></template>`), errors },
    { ...inVue("the script", "<script setup>const x = t(`a.${b}`)</script>"), errors },
    {
      ...inVue(
        "a const of the script",
        "<script setup>const key = `a.${b}`</script><template>{{ t(key) }}</template>",
      ),
      errors,
    },
  ],
});

svelte.run("no-dynamic-keys in Svelte", noDynamicKeys, {
  valid: [inSvelte("a literal", `<p>{ui.t("a")}</p>`)],
  invalid: [
    { ...inSvelte("text", "<p>{ui.t(`a.${b}`)}</p>"), errors },
    {
      ...inSvelte(
        "<T> with an expression in the text",
        `<script>import { T } from "@comvi/svelte"; let b = "x";</script><T i18nKey="a.{b}" />`,
      ),
      errors,
    },
  ],
});
