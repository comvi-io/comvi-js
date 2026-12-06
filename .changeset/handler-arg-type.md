---
"@comvi/react": patch
"@comvi/vue": patch
"@comvi/solid": patch
"@comvi/svelte": patch
---

Without generated catalogs, a tag handler's argument takes the binding's type, not a narrower annotation: `t("message", { strong: (children: string) => children.toUpperCase() })` is a type error, because React passes a Fragment, Solid a list of parts and Vue a list around nested tags. An inline handler gets its argument type, and one annotated `ReactNode` (React), `Children` (Vue) or `JSX.Element` (Solid) is accepted. Svelte's text `t()` passes a handler the tag's text (`(text) => …`); Svelte's `<T>` takes snippets, no handler.
