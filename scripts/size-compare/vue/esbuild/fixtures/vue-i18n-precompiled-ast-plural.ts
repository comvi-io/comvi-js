// vue-i18n with the pipe plural precompiled to the message AST, the shape
// @intlify/unplugin-vue-i18n 11.2.9 emits by default (jit: true): @intlify/bundle-utils
// generateResourceAst() = baseCompile(msg, { location: false, minify: true, jit: true }).ast in
// production. The AST below is that call's output for "no items | {n} item | {n} items" (see
// ../tools/compile-vue-i18n-message.txt). The runtime message compiler is dropped
// (__INTLIFY_DROP_MESSAGE_COMPILER__); vue-i18n evaluates the AST. Same visible output: "2 items".
import { createI18n, useI18n } from "vue-i18n";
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
console.log(i18n.global.t("items", 2), useI18n);
