// i18next with its native suffix-key plural and its built-in Intl formatter (the `number` and
// `datetime` formats in the message). The same output as comvi-core-format.ts.
import i18next from "i18next";
declare const __COUNT__: number;
void i18next.init({
  lng: "en",
  resources: {
    en: {
      translation: {
        line_one: "{{count}} item · {{price, number}} · {{when, datetime}}",
        line_other: "{{count}} items · {{price, number}} · {{when, datetime}}",
      },
    },
  },
});
const line = i18next.t("line", {
  count: __COUNT__,
  price: 1234.5,
  when: new Date(Date.UTC(2026, 11, 11, 12)),
  formatParams: { when: { dateStyle: "medium", timeZone: "UTC" } },
});
console.log(`<p>${line}</p>`);
