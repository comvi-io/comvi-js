// vue-i18n with its rich-text component <i18n-t> (Translation) imported as well; pipe plural
// precompiled to the message AST, runtime compiler dropped. Same output: "2 items".
import { createI18n, useI18n, Translation } from "vue-i18n";
const items = {
  t: 0,
  b: {
    t: 1,
    c: [
      { t: 2, i: [{ t: 3 }], s: "no items" },
      {
        t: 2,
        i: [
          { t: 4, k: "n" },
          { t: 3, v: " item" },
        ],
      },
      {
        t: 2,
        i: [
          { t: 4, k: "n" },
          { t: 3, v: " items" },
        ],
      },
    ],
  },
};
const i18n = createI18n({ legacy: false, locale: "en", messages: { en: { items } } as never });
console.log(i18n.global.t("items", 2), useI18n, Translation);
