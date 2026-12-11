// The pipe plural "no items | {n} item | {n} items" as the message AST @intlify/unplugin-vue-i18n
// emits by default (the parent harness's vue/esbuild/tools/compile-vue-i18n-message.mjs prints it
// from the installed @intlify/message-compiler). Shared by the vue-i18n and petite-vue-i18n rows.
export const items = {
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
