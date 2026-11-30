---
"@comvi/core": minor
"@comvi/react": minor
"@comvi/vue": minor
"@comvi/solid": minor
"@comvi/svelte": minor
"@comvi/next": minor
"@comvi/nuxt": minor
---

A namespace type argument now needs the namespace it names: `useI18n<"shop">()` (React, Vue, Solid, Svelte, a Next Client Component), `getI18n<"shop">()` on the Next server and `useTranslation<"shop">(event)` in a Nuxt server route are type errors. They typed `t` by the `shop` keys while it read `default`. Write `useI18n("shop")`, `getI18n({ ns: "shop" })`, `useTranslation(event, { ns: "shop" })`; the type argument is inferred from it. A namespace that may be `undefined` (`useI18n(props.ns)` with `ns?: "shop"`) is the same mismatch and is refused in an app with generated types; an app without them, and `useI18n()`, `useI18n(undefined)`, `getI18n()`, are unchanged. Nothing changes at run time. `@comvi/core` exports the argument's type, `NsArgs<NS>`.
