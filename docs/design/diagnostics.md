# A successful fallback is not an error

Status: accepted · Date: 2026-11-30 · Owner decision(s): 27.11.2026 (a fallback is not an error),
lot K1 (COM-219)

## Context

Up to the 0.8 release candidate, a key that a fallback locale answered was reported to `onError` as
`fallback_used`, on every read. In production that cost each such read an error object and a call of
an empty reporter, and an app with a custom `onError` (a Sentry hook) got one event per render for
text that rendered as configured. A fallback is the configuration working: the app asked for it with
`fallbackLocale`. What the translator needs to know, a key with no translation in a locale that is
otherwise in place, is a development question.

Two different things are called "fallback" and they must not be mixed up:

- **The parent chain.** `pt-BR` looks in `pt` before anything else. A regional catalog that only
  overrides some keys of its parent is the normal way to publish regional variants; a key `pt-BR`
  takes from `pt` is not a missing translation.
- **The fallback locales.** `fallbackLocale` (and its parents: `en-GB` → `en`) answers what the
  locale's own chain does not have. A key taken from there is a translation the locale lacks.

`has(key, { fallback: false })` cuts both: it looks in the locale alone, not even its parents.

## Decision

**The hit rule** (shared by the development warning and any later production hook): a read reports
a fallback hit when the key was taken from a configured fallback locale or one of its parents, AND
a catalog of the namespace from the locale's own chain (the locale and its parents) is in place AND
every pair of that own chain is settled — in place or failed, nothing in flight; with a loader, a
pair never requested is not settled; without one, the catalogs in place are the complete set. It is
the rule of `missing_key`, applied to the own chain instead of the whole chain.

- `fallback_used` is gone from `I18nErrorCode`; `onError` never hears of a fallback. A production
  build does no work for one: the lookup and the render only.
- A development build prints one `console.warn` per instance and (locale, namespace, key) under the
  hit rule, whatever `onError` is: `"b" has no translation in "pt-BR" (namespace "default");
rendered from "en"`. A locale with no catalog of the namespace (still loading, failed, or not
  translated on purpose) prints nothing. `has()` never warns. `t(key, { locale })` judges the chain
  of the passed locale.
- An empty string in a catalog is untranslated (it was before this record, and stays): the read
  goes on to the next locale of the chain, and a fallback locale answering it warns like any other.
- No production hook in 0.8.0. The names `onFallback` and `reportFallback` are reserved. If apps ask
  for one, it comes as a plugin, `plugins: [reportFallback(fn)]`, called under the hit rule with
  `{ key, ns, locale, usedLocale }` (`locale` is the read's, `usedLocale` the one that answered). It
  never comes back as an `onError` code.

## Consequences

- A custom `onError` is for problems: a missing key, a missing parameter, a syntax error, a failed
  load, an invalid locale.
- The warning is development-only text: its wording is not a contract.

## Alternatives rejected

- **Keep `fallback_used` and document "filter it out".** Every app with a reporter pays an event per
  render and writes the same filter.
- **Warn for the parent chain too.** A regional catalog that overrides a handful of keys would
  print a line for every other key.
- **Warn when the locale has no catalog at all.** A locale still loading, failed (already reported
  as `load_failed`) or deliberately untranslated would print a line per key.

## Where it lives

`packages/core/src/instance.ts` (`tr`, `known`), `packages/core/src/errors.ts` (`I18nErrorCode`),
`packages/core/tests/instance/fallback-warning.test.ts`.
