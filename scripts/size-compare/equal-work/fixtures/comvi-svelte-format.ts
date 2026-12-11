// @comvi/svelte: a component (svelte/ComviFormat.svelte) that renders the plural with useI18n()
// and the number and the date with useFormat(). The entry mounts it, as an app's main.ts does;
// the render check compiles the same component for the server and renders it under Node.
// The same output as svelte-i18n-format.ts.
import { mount } from "svelte";
import { createI18n } from "@comvi/svelte";
import App from "./svelte/ComviFormat.svelte";
export const i18n = createI18n({
  locale: "en",
  timeZone: "UTC",
  messages: { en: { items: "{count, plural, one {# item} other {# items}}" } },
});
export { App };
export const props = { i18n };
export const start = (target: Element) => mount(App, { target, props });
