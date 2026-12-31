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

it("a file of another language under the recommended config → no crash, nothing reported", () => {
  const text = '{ "a": "Hello" }';
  const language = {
    fileType: "text",
    lineStart: 1,
    columnStart: 1,
    nodeTypeKey: "type",
    validateLanguageOptions() {},
    parse: () => ({ ok: true, ast: { type: "Document" } }),
    createSourceCode: () => ({
      text,
      ast: { type: "Document" },
      getLoc: () => ({ start: { line: 1, column: 1 }, end: { line: 1, column: 2 } }),
      getRange: () => [0, text.length],
      getParent: () => undefined,
      traverse: () => [],
    }),
  };

  const messages = new Linter().verify(
    text,
    [
      { files: ["**/*.json"], plugins: { x: { languages: { x: language } } }, language: "x/x" },
      comvi.configs.recommended,
    ] as unknown as Linter.Config[],
    "en.json",
  );

  expect(messages).toEqual([]);
});
