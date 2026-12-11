// The pipe plural "{n} item | {n} items" as the message AST @intlify/unplugin-vue-i18n 11.2.9 emits
// by default in production: baseCompile(msg, { location: false, minify: true, jit: true }).ast from
// the installed @intlify/message-compiler 11.4.27. Shared by the vue-i18n and petite-vue-i18n rows.
export const items = {
  t: 0,
  b: {
    t: 1,
    c: [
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
