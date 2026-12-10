// One `@comvi/svelte` specifier; ICU is always on, so the row renders the plural text, the same
// work as svelte-i18n's intl-messageformat. setI18n() and useI18n() are what a component's
// <script> runs (the size gate's fw-svelte-default shape).
import { createI18n, setI18n, useI18n } from "@comvi/svelte";
const i18n = createI18n({
  locale: "en",
  messages: { en: { items: "{count, plural, one {# item} other {# items}}" } },
});
export const setup = () => {
  setI18n(i18n);
  return useI18n().t("items" as never, { count: 2 } as never);
};
console.log(i18n.t("items" as never, { count: 2 } as never));
