// Framework size fixture: an app that imports ONLY `createI18n` from the `@comvi/svelte` root —
// the code of core-icu.ts through the binding's root. The root re-exports the loaders, the
// plugins, the devtools hook and the formatters (one package per framework, lot 0a); none of
// them, and none of the binding, may reach this bundle: the row's increment over core-icu is
// capped at 0 B.
import { createI18n } from "@comvi/svelte";

const i18n = createI18n({
  locale: "en",
  messages: {
    en: { hi: "Hello, {name}!", items: "{count, plural, one {# item} other {# items}}" },
  },
});
export const out = [i18n.t("hi", { name: "Ann" }), i18n.t("items", { count: 2 })];
