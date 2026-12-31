import tsParser from "@typescript-eslint/parser";
import { RuleTester, type Linter, type Rule } from "eslint";
// @ts-expect-error -- 9.0.0 ships no types of its own
import eslint9 from "eslint-9";
import svelteParser from "svelte-eslint-parser";
import vueParser from "vue-eslint-parser";

const ts = { parser: tsParser, ecmaVersion: "latest", sourceType: "module" } as const;

type Cases = Parameters<RuleTester["run"]>[2];

/** Runs every case on the installed ESLint and on the oldest one the package accepts. */
const tester = (languageOptions: Linter.LanguageOptions) => ({
  run(name: string, rule: Rule.RuleModule, cases: Cases) {
    new RuleTester({ languageOptions }).run(name, rule, cases);
    const Oldest = eslint9.RuleTester as unknown as typeof RuleTester;
    new Oldest({ languageOptions }).run(`${name}, ESLint 9.0.0`, rule, cases);
  },
});

/** React, Next and Solid. */
export const jsx = tester({
  parser: tsParser,
  parserOptions: { ecmaFeatures: { jsx: true } },
});
/** The same without a TypeScript parser. */
export const espree = tester({ parserOptions: { ecmaFeatures: { jsx: true } } });
export const vue = tester({ parser: vueParser, parserOptions: ts });
export const svelte = tester({ parser: svelteParser, parserOptions: ts });

/** A case per framework, with the file name its parser reads the language from. */
export const inVue = (name: string, code: string) => ({ name, code, filename: "Page.vue" });
export const inSvelte = (name: string, code: string) => ({ name, code, filename: "Page.svelte" });
export const inJsx = (name: string, code: string) => ({ name, code, filename: "Page.tsx" });
