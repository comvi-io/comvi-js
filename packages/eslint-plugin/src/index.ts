/**
 * @comvi/eslint-plugin — rules for apps translated with Comvi: text that is not translated,
 * keys a search cannot find, and names in `<T>` that no tag of the message has.
 *
 * JSX (React, Next, Solid), Vue templates (vue-eslint-parser) and Svelte markup
 * (svelte-eslint-parser), read with the parser the file is linted with.
 *
 * @example
 * ```js
 * // eslint.config.js
 * import comvi from "@comvi/eslint-plugin";
 *
 * export default [
 *   comvi.configs.recommended,
 *   { rules: { "@comvi/tag-names": ["error", { from: "./src/locales" }] } },
 * ];
 * ```
 */
import type { ESLint, Linter } from "eslint";
import { noDynamicKeys } from "./rules/no-dynamic-keys";
import { noRawText } from "./rules/no-raw-text";
import { tagNames } from "./rules/tag-names";

export interface ComviPlugin extends ESLint.Plugin {
  configs: {
    /** `no-raw-text` and `no-dynamic-keys` as warnings; `tag-names` needs the catalogs' folder. */
    recommended: Linter.Config;
  };
}

const plugin: ComviPlugin = {
  meta: { name: "@comvi/eslint-plugin", version: __VERSION__ },
  rules: {
    "no-dynamic-keys": noDynamicKeys,
    "no-raw-text": noRawText,
    "tag-names": tagNames,
  },
  configs: {
    recommended: {
      name: "@comvi/recommended",
      rules: { "@comvi/no-raw-text": "warn", "@comvi/no-dynamic-keys": "warn" },
    },
  },
};
plugin.configs.recommended.plugins = { "@comvi": plugin };

export default plugin;
