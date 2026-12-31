<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-dark.png">
    <img alt="Comvi" src="https://raw.githubusercontent.com/comvi-io/comvi-js/main/.github/assets/header-logo-light.png" width="640">
  </picture>
</p>

<h1 align="center">@comvi/eslint-plugin</h1>

<p align="center">ESLint rules that find text you forgot to translate, in JSX, Vue and Svelte.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@comvi/eslint-plugin"><img src="https://img.shields.io/npm/v/@comvi/eslint-plugin?color=blue" alt="npm"></a>
  <img src="https://img.shields.io/badge/types-included-blue?logo=typescript&logoColor=white" alt="TypeScript types included">
  <a href="https://github.com/comvi-io/comvi-js/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://comvi.io"><img src="https://img.shields.io/badge/Platform-comvi.io-7c3aed" alt="Comvi Platform"></a>
</p>

Your editor underlines text that did not go through `t()` or `<T>`, translation keys that a search
cannot find, and slots of `<T>` that no tag of the message has.

## Install

```bash
npm install -D @comvi/eslint-plugin # peer: eslint ^9.10 || ^10
```

## Configure

Add the recommended config to the `eslint.config.js` your framework's template gave you, and name
the folder of your catalogs for `tag-names`:

```js title="eslint.config.js"
import comvi from "@comvi/eslint-plugin";

export default [
  // …your framework's configs
  comvi.configs.recommended,
  { rules: { "@comvi/tag-names": ["error", { from: "./src/locales" }] } },
];
```

The rules read a file with the parser your config already gives it: a TypeScript parser for JSX in
`.tsx`, `vue-eslint-parser` for `.vue` (`eslint-plugin-vue` sets it) and `svelte-eslint-parser` for
`.svelte` (`eslint-plugin-svelte` sets it).

[oxlint](https://oxc.rs/docs/guide/usage/linter/js-plugins) loads the plugin through `jsPlugins`
and runs it on JSX and on scripts. It does not read Vue and Svelte templates, so those need ESLint.

## Rules

| Rule                                  | In `recommended` | What it reports                                |
| ------------------------------------- | ---------------- | ---------------------------------------------- |
| [`no-raw-text`](#no-raw-text)         | warning          | Text that is not translated                    |
| [`no-dynamic-keys`](#no-dynamic-keys) | warning          | A translation key put together from parts      |
| [`tag-names`](#tag-names)             | off              | A name in `<T>` that no tag of the message has |

A misspelt key needs no rule: the [generated types](https://comvi.io/docs/i18n/type-safety) report
it.

### no-raw-text

```tsx
import { useI18n } from "@comvi/react";

export function Office({ price, saved }: { price: number; saved: boolean }) {
  const { t } = useI18n();
  return (
    <main>
      <h1>Welcome</h1> {/* reported */}
      <img src="/office.jpg" alt="Our office" /> {/* reported */}
      <button>{saved ? "Saved" : "Save"}</button> {/* both reported */}
      <h2>{t("offers")}</h2>
      <p>{price} · 24/7</p> {/* no letters of its own */}
    </main>
  );
}
```

It reads the content of elements, strings in `{…}` or `{{ … }}` that are shown as they are, and the
attributes people see or hear: `alt`, `title`, `placeholder`, `label`, `aria-label`,
`aria-description`, `aria-placeholder`, `aria-roledescription`, `aria-valuetext`, and `value` of an
`<input>` that is a button. Text in `<code>`, `<kbd>`, `<pre>`, `<samp>` and `<var>`, and under the
standard `translate="no"`, is left alone.

| Option           | What it sets                                                      |
| ---------------- | ----------------------------------------------------------------- |
| `attributes`     | The attributes to read, instead of the list above.                |
| `ignoreElements` | More elements or components whose text is left alone.             |
| `ignoreText`     | Regular expressions: text that matches one of them is left alone. |

```js
export default [
  {
    rules: {
      "@comvi/no-raw-text": ["warn", { ignoreElements: ["Code"], ignoreText: ["^Acme$"] }],
    },
  },
];
```

### no-dynamic-keys

```ts
import { useI18n } from "@comvi/react";

const LABELS = { open: "status.open", closed: "status.closed" } as const;

export function useStatus(code: "open" | "closed") {
  const { t } = useI18n();
  t(`status.${code}`); // reported
  t("status." + code); // reported
  return t(LABELS[code]);
}
```

A search for `status.open` finds the map and not the first two calls. The rule reads the first
argument of `t` and `$t`, called on their own or on an object, `t` and `has` of `useI18n()` under
any name, and `i18nKey` of `<T>`. A `t` that the file gets from another package, such as
`useTranslation()` of `react-i18next`, is left alone.

### tag-names

```json title="src/locales/en.json"
{ "terms": "Read the <link>terms</link>." }
```

```tsx
import { T } from "@comvi/react";

export const Terms = () => <T i18nKey="terms" components={{ lnk: "a" }} />;
// The message "terms" has no tag <lnk>, so this renders nothing. Its tags: <link>.
```

It checks the entries of an inline `components` map in every framework, slots in Vue and Nuxt
(`<template #lnk>`), and snippets in Svelte (`{#snippet lnk()}`), against the tags the message has
in any of your languages. `<T>` is the component of a Comvi package, `T` of `useI18n()`, or in a Nuxt
app the auto-import.

Only what the code spells out is checked. A key or a namespace known at run time only, a map held in
a variable, `<T {...props}>`, and a message that is not in the folder are left alone, so a wrapper
around `<T>` needs no exception.

| Option         | Default                            | What it sets                                                                                                |
| -------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `from`         | required                           | The folder of catalogs, relative to the folder ESLint runs in.                                              |
| `fileTemplate` | `"{namespace}/{languageTag}.json"` | The layout of the folder. `en.json` at its top level is read as well.                                       |
| `requireAll`   | `false`                            | Also report a tag of the message that nothing renders. `<T>` shows the content of such a tag as plain text. |

ESLint's `--cache` does not know about catalogs: after an edit of a catalog, run without it. An open
editor tab shows the change the next time it lints the file.

Where ESLint runs from another folder than the app's, as in a monorepo, give the full path:
`from: import.meta.dirname + "/src/locales"`.

## Read next

- [Links and markup in a message](https://comvi.io/docs/i18n/tag-interpolation): how `<T>` renders tags.
- [Type-check translation keys](https://comvi.io/docs/i18n/type-safety): what the types report.
- [`@comvi/cli`](https://www.npmjs.com/package/@comvi/cli): `comvi check` compares the languages of
  your catalogs.

## License

[MIT](https://github.com/comvi-io/comvi-js/blob/main/LICENSE) © Comvi
