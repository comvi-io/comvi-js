// i18next + i18next-icu: the plural, the number and the date in one ICU message, formatted by
// intl-messageformat. The same output as comvi-core-format.ts.
import i18next from "i18next";
import ICU from "i18next-icu";
void i18next.use(ICU).init({
  lng: "en",
  resources: {
    en: {
      translation: {
        line: "{count, plural, one {# item} other {# items}} · {price, number} · {when, date, medium}",
      },
    },
  },
});
console.log(
  `<p>${i18next.t("line", { count: 2, price: 1234.5, when: new Date(Date.UTC(2026, 11, 11, 12)) })}</p>`,
);
