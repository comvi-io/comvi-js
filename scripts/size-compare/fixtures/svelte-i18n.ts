// svelte-i18n renders ICU through intl-messageformat; the same plural text as the Comvi row.
import { addMessages, init, format } from "svelte-i18n";
import { get } from "svelte/store";
addMessages("en", { items: "{count, plural, one {# item} other {# items}}" });
init({ fallbackLocale: "en", initialLocale: "en" });
console.log(get(format)("items", { values: { count: 2 } }));
