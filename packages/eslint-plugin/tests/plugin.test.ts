import tsParser from "@typescript-eslint/parser";
import { Linter } from "eslint";
import { expect, it } from "vitest";
import comvi from "../src";

it("the recommended config on a page → a warning per finding, tag-names off", () => {
  const code =
    'import { T } from "@comvi/react"; <p title={t("a." + b)}>Hello <T i18nKey="a" components={{ x: "b" }} /></p>';

  const messages = new Linter().verify(
    code,
    [
      {
        files: ["**/*.tsx"],
        languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
      },
      comvi.configs.recommended,
    ] as Linter.Config[],
    "Page.tsx",
  );

  expect(messages.map((m) => [m.ruleId, m.severity])).toEqual([
    ["@comvi/no-dynamic-keys", 1],
    ["@comvi/no-raw-text", 1],
  ]);
});
