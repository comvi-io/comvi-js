// 0.8: ICU is in the core's base, so this row carries the plural engine although its message
// has only a parameter. It is the row next to bare `i18next`, which carries its own suffix-key
// plurals.
import { createI18n } from "@comvi/core";
const i18n = createI18n({ locale: "en", messages: { en: { greeting: "Hello, {name}!" } } });
console.log(i18n.t("greeting" as never, { name: "world" } as never));
