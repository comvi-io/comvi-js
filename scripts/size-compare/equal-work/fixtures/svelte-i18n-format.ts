// svelte-i18n: a component (svelte/SvelteI18nFormat.svelte) that renders the plural, the number
// and the date from one ICU message through intl-messageformat. The entry registers the message
// and mounts the component, as an app's main.ts does; the render check compiles the same
// component for the server. The same output as comvi-svelte-format.ts.
import { mount } from "svelte";
import { addMessages, init } from "svelte-i18n";
import App from "./svelte/SvelteI18nFormat.svelte";
addMessages("en", {
  line: "{count, plural, one {# item} other {# items}} · {price, number} · {when, date, utcMedium}",
});
init({
  fallbackLocale: "en",
  initialLocale: "en",
  // The date style with its time zone, through init's custom formats.
  formats: { date: { utcMedium: { dateStyle: "medium", timeZone: "UTC" } } } as never,
});
export { App };
export const props = {};
export const start = (target: Element) => mount(App, { target, props });
