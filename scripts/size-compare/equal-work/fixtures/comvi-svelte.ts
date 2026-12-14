// Control: comvi-svelte-format.ts without useFormat() (the plural only). Not paired with another
// library; it shows what @comvi/svelte/format adds.
import { mount } from "svelte";
import { createI18n } from "@comvi/svelte";
import App from "./svelte/Comvi.svelte";
export const i18n = createI18n({
  locale: "en",
  timeZone: "UTC",
  messages: { en: { items: "{count, plural, one {# item} other {# items}}" } },
});
export { App };
export const props = { i18n };
export const start = (target: Element) => mount(App, { target, props });
