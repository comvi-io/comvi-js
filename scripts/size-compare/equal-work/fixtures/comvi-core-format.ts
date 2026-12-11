// @comvi/core with the formatters of @comvi/core/format. Next to i18next's native
// suffix-key plural: the count is {count}, printed as is, the way i18next prints {{count}}.
// One message holds the line, as on the other side. A Comvi message has no {x, number} or
// {x, date}, so the number and the date are formatted by @comvi/core/format and passed in.
import { createI18n } from "@comvi/core";
import { formatDate, formatNumber } from "@comvi/core/format";
declare const __COUNT__: number;
const i18n = createI18n({
  locale: "en",
  timeZone: "UTC",
  messages: {
    en: { line: "{count, plural, one {{count} item} other {{count} items}} · {price} · {when}" },
  },
});
const line = i18n.t(
  "line" as never,
  {
    count: __COUNT__,
    price: formatNumber(i18n, 1234.5),
    when: formatDate(i18n, Date.UTC(2026, 11, 11, 12), { dateStyle: "medium" }),
  } as never,
);
console.log(`<p>${line}</p>`);
