// @comvi/core with the formatters of @comvi/core/format: the same output as i18next-core-format.ts.
// A Comvi message has no {x, number} or {x, date}, so the number and the date are formatted
// next to the message, the way the Comvi docs do it.
import { createI18n } from "@comvi/core";
import { formatDate, formatNumber } from "@comvi/core/format";
const i18n = createI18n({
  locale: "en",
  timeZone: "UTC",
  messages: { en: { items: "{count, plural, one {# item} other {# items}}" } },
});
const t = i18n.t("items" as never, { count: 2 } as never);
const n = formatNumber(i18n, 1234.5);
const d = formatDate(i18n, Date.UTC(2026, 11, 11, 12), { dateStyle: "medium" });
console.log(`<p>${t} · ${n} · ${d}</p>`);
