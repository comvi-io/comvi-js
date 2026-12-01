---
"@comvi/core": minor
"@comvi/vue": minor
"@comvi/next": minor
---

In an app with generated types, a misspelt namespace is now a type error in the four places that still took any name: each entry of the `namespaces` option of `createI18n()` (and of Vue's `createI18n()` and Next's `createGetI18n()`), `i18n.load("acount")`, `i18n.add(locale, messages, "acount")` and `i18n.has(key, { ns: "acount" })`. A union of names with one misspelt member errs too, and so does a misspelt literal beside a `string` in the `namespaces` array (`[fromUrl, "shpo"]`, with or without `as const`). The message lists the declared names. A name of no finite set — a `string` from a URL or a route param, an open template such as `` `page-${slug}` ``, a branded string — is accepted without a cast, since these calls type nothing by it. What no type can check: options typed `I18nOptions` (or checked with `satisfies I18nOptions`) before the call, and an array whose entries have widened to `string`. After a misspelt `i18n.ns("acount")`, the returned `t` is callable and takes a key every declared namespace has. An app without generated types is unchanged, and nothing changes at run time. `@comvi/core` exports the type of such an argument, `NsName<NS>`. The `namespaces` option's check needs TypeScript 5.0 or later (a `const` type parameter).
