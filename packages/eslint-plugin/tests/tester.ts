import tsParser from "@typescript-eslint/parser";
import { RuleTester } from "eslint";
import svelteParser from "svelte-eslint-parser";
import vueParser from "vue-eslint-parser";

const ts = { parser: tsParser, ecmaVersion: "latest", sourceType: "module" } as const;

/** React, Next and Solid. */
export const jsx = new RuleTester({
  languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
});
export const vue = new RuleTester({
  languageOptions: { parser: vueParser, parserOptions: ts },
});
export const svelte = new RuleTester({
  languageOptions: { parser: svelteParser, parserOptions: ts },
});

/** A case per framework, with the file name its parser reads the language from. */
export const inVue = (name: string, code: string) => ({ name, code, filename: "Page.vue" });
export const inSvelte = (name: string, code: string) => ({ name, code, filename: "Page.svelte" });
export const inJsx = (name: string, code: string) => ({ name, code, filename: "Page.tsx" });
