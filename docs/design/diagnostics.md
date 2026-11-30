# Read diagnostics: once per instance, and a successful fallback is not an error

Status: accepted · Date: 2026-11-30 · Owner decision(s): 27.11.2026 (a fallback is not an error),
29.11.2026 (read diagnostics once per instance), lot K1 (COM-219)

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
  hit rule, whatever `onError` is (`"b" has no translation in "pt-BR" …; rendered from "en"`), armed
  again as the read diagnostics below are. A locale with no catalog of the namespace (still loading, failed, or not
  translated on purpose) prints nothing. `has()` never warns. `t(key, { locale })` judges the chain
  of the passed locale.
- An empty string in a catalog is untranslated (it was before this record, and stays): the read
  goes on to the next locale of the chain, and a fallback locale answering it warns like any other.
- No production hook in 0.8.0. The names `onFallback` and `reportFallback` are reserved. If apps ask
  for one, it comes as a plugin, `plugins: [reportFallback(fn)]`, called under the hit rule with
  `{ key, ns, locale, usedLocale }` (`locale` is the read's, `usedLocale` the one that answered). It
  never comes back as an `onError` code.

### Read diagnostics once per instance

`onError` used to get `missing_key`, `missing_param` and `syntax` on every render: a custom reporter
(an error tracker) received one event per re-render of a broken key.

- An instance reports a read diagnostic once. Its identity is `code`, `locale`, `ns`, `key`, and for
  `missing_param` the parameter (a message missing `{name}` and `{count}` is two reports).
  `missing_param` and `syntax` from the renderer carry the message's `ns`: the instance renders
  with an env per namespace, so a nested `t()` of another namespace inside a tag handler reports
  its own.
- **Only a real change re-arms, and only what depends on it.** A slot of (locale, namespace)
  changes when `add()`, a load landing or a server handover leaves it holding other messages than
  before, or when a handover's `null` removes it. Re-adding or re-handing what the slot already
  renders changes nothing (a React or Next handover hands every payload pair again at each
  commit, navigation and `router.refresh()`), nor does a load that fails. What depends on a slot:
  - `missing_key` and the development fallback warning depend on the READ locale's chain (its own
    locale, parents, fallback locales): a change of a locale in that chain re-arms them, a locale
    landing outside it (`fr-CA`, then `fr`, while `en` is on screen) does not;
  - `missing_param` and `syntax` of a message depend on the slot that answered it (the locale of
    the report): only a change of that slot re-arms them. A change elsewhere in the read's chain
    that makes another locale answer gives a report of another identity anyway.
- Ingestion reports — a flat key colliding with a nested one, a leaf that is not a string — are
  not read diagnostics: the flattening reports once per catalog object and they never share an id
  with the parser's `syntax` report of the message it kept.
- An id is the JSON of `[code, locale, key, param]`, so no two tuples share one (a key may hold a
  comma; an internal render-local state may carry a locale that is not a tag).
- `load_failed` and `invalid_locale` are events: a refused switch, and a retry that fails again,
  are reported again. A per-call `{ locale }` that is not a tag is reported once while its chain is
  memoized, not on every read.
- The memory is the instance's (by namespace, then by id, each with what it depends on), never the
  module's: on a server the next request reports its own problems. It has no cap: it grows with
  distinct problems, not reads.
- A report counts when it is made, even if the handler threw (its error is rethrown from a timer).
- The development default reporter prints what the instance reports and keeps no memory of its own.
  Production without `onError` reports through a no-op and records no id; the two empty maps (the
  memory and the envs by namespace) are made with the instance, because making them on first use
  measured +17 B min+gz.

## Consequences

- A custom `onError` is for problems: a missing key, a missing parameter, a syntax error, a failed
  load, an invalid locale.
- The warning is development-only text: its wording is not a contract.

## Alternatives rejected

- **Keep `fallback_used` and document "filter it out".** Every app with a reporter pays an event per
  render and writes the same filter.
- **Warn for the parent chain too.** A regional catalog that overrides a handful of keys would
  print a line for every other key.
- **Remember reports in the module** (as the 0.8 development reporter did). A server's second
  request would print nothing for the same broken key.
- **Re-arm the whole namespace on any `add()`, load or handover** (the first version of this
  record). A React handover re-hands every pair at each commit, so every read diagnostic arrived
  twice per hydration and per navigation; an unrelated locale landing re-reported every missing key
  on screen. The precise rule costs +44 B min+gz over it.
- **Warn when the locale has no catalog at all.** A locale still loading, failed (already reported
  as `load_failed`) or deliberately untranslated would print a line per key.

## Where it lives

`packages/core/src/instance.ts` (`report`, `diag`, `once`, `arm`, `dg`, `ing`, `Core.f`, `tr`, `known`),
`packages/core/src/compile/scanner.ts` (`Env.n`, `missing`), `packages/core/src/compile/cache.ts`,
`packages/core/src/errors.ts` (`I18nErrorCode`, `defaultOnError`),
`packages/core/tests/instance/fallback-warning.test.ts`,
`packages/core/tests/instance/diagnostics-once.test.ts`,
`packages/react/tests/diagnostics-once.test.tsx`.
