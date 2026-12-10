// vue-i18n with the pipe plural already compiled to a message function, so the build drops the
// runtime message compiler (__INTLIFY_DROP_MESSAGE_COMPILER__). The function body is the code
// @intlify/message-compiler 11.4.27 baseCompile(msg, { mode: "arrow" }) generates for
// "no items | {n} item | {n} items" (see ../tools/compile-vue-i18n-message.txt); only type
// annotations were added. Same visible output: "2 items".
import { createI18n, useI18n } from "vue-i18n";

type Ctx = {
  normalize: (parts: unknown[]) => string;
  interpolate: (value: unknown) => unknown;
  named: (key: string) => unknown;
  plural: (messages: string[]) => string;
};
const items = (ctx: Ctx) => {
  const { normalize: _normalize, interpolate: _interpolate, named: _named, plural: _plural } = ctx;
  return _plural([
    _normalize(["no items"]),
    _normalize([_interpolate(_named("n")), " item"]),
    _normalize([_interpolate(_named("n")), " items"]),
  ]);
};

const i18n = createI18n({ legacy: false, locale: "en", messages: { en: { items } } });
console.log(i18n.global.t("items", 2), useI18n);
