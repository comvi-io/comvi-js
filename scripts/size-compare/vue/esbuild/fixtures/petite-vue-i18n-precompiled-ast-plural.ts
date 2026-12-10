// petite-vue-i18n with the pipe plural precompiled to the message AST (the shape
// @intlify/unplugin-vue-i18n emits by default), runtime compiler dropped. Same output: "2 items".
import { createI18n, useI18n } from "petite-vue-i18n";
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
const i18n = createI18n({ locale: "en", messages: { en: { items } } as never });
console.log(i18n.global.t("items", 2), useI18n);
