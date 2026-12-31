/** Text a visitor reads that did not go through `t()` or `<T>`. */
import type { Rule } from "eslint";
import { bare, listen, type Node } from "../ast";
import { translation } from "../comvi";
import { element, ELEMENTS, nameOf, valuesOf, type Element } from "../markup";
import { docs } from "./docs";

/** Attributes a browser shows or a screen reader says. */
const ATTRIBUTES = [
  "alt",
  "title",
  "placeholder",
  "label",
  "aria-label",
  "aria-description",
  "aria-placeholder",
  "aria-roledescription",
  "aria-valuetext",
];
/** Elements whose text is no language: code, and what a page does not show. */
const ELEMENTS_LEFT_ALONE = ["code", "kbd", "pre", "samp", "script", "Script", "style", "var"];

interface Options {
  attributes?: string[];
  ignoreElements?: string[];
  ignoreText?: string[];
}

const ENTITY = /&(#\d+|#x[\da-f]+|[a-z][\da-z]*);/gi;

/** The literals an expression renders as they are: each branch of a choice, each part of a sum. */
function* literals(input: Node): Generator<{ node: Node; text: string }> {
  const node = bare(input);
  if (node.type === "Literal") {
    if (typeof node.value === "string") yield { node, text: node.value };
  } else if (node.type === "TemplateLiteral") {
    yield { node, text: node.quasis.map((q: Node) => q.value.cooked ?? "").join(" ") };
    for (const part of node.expressions) yield* literals(part);
  } else if (node.type === "ConditionalExpression") {
    yield* literals(node.consequent);
    yield* literals(node.alternate);
  } else if (node.type === "LogicalExpression") {
    if (node.operator !== "&&") yield* literals(node.left);
    yield* literals(node.right);
  } else if (node.type === "BinaryExpression" && node.operator === "+") {
    yield* literals(node.left);
    yield* literals(node.right);
  }
}

export const noRawText: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    docs: docs("no-raw-text", "Disallow text in markup that is not translated"),
    schema: [
      {
        type: "object",
        properties: {
          attributes: { type: "array", items: { type: "string" }, uniqueItems: true },
          ignoreElements: { type: "array", items: { type: "string" }, uniqueItems: true },
          ignoreText: { type: "array", items: { type: "string" }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
    messages: { raw: 'Text that is not translated: "{{text}}". Use t() or <T>.' },
  },
  create(context) {
    const options = (context.options[0] ?? {}) as Options;
    const attributes = new Set(options.attributes ?? ATTRIBUTES);
    const leftAlone = new Set([...ELEMENTS_LEFT_ALONE, ...(options.ignoreElements ?? [])]);
    const ignored = (options.ignoreText ?? []).map((source) => new RegExp(source, "u"));

    const check = (raw: string, node: Node, loc = node.loc) => {
      const text = raw.replace(ENTITY, " ").replace(/\s+/g, " ").trim();
      if (!/\p{L}/u.test(text) || ignored.some((pattern) => pattern.test(text))) return;
      context.report({
        loc,
        messageId: "raw",
        data: { text: text.length > 40 ? `${text.slice(0, 39)}…` : text },
      });
    };
    const checkExpression = (expression: Node | null | undefined) => {
      if (expression) for (const { node, text } of literals(expression)) check(text, node);
    };

    /** In an element left alone, or where the nearest standard `translate` attribute says "no". */
    const untouched = (from: Node): boolean => {
      let translate: string[] | undefined;
      for (let node: Node | null | undefined = from; node; node = node.parent)
        if (ELEMENTS.includes(node.type as never)) {
          if (leftAlone.has(nameOf(node).text)) return true;
          const own = element(node).attributes.find((a) => a.name === "translate");
          translate ??= own && valuesOf(context, own);
          if (translate?.every((v) => v === "no")) return true;
        }
      return false;
    };

    const checkText = (node: Node) => {
      if (node.parent?.type === "SvelteStyleElement") return;
      const { sourceCode } = context;
      const [start, end] = node.range!;
      const raw = sourceCode.text.slice(start, end);
      if (!/\p{L}/u.test(raw) || untouched(node)) return;
      // Without the line breaks around it.
      check(raw, node, {
        start: sourceCode.getLocFromIndex(start + raw.search(/\S/)),
        end: sourceCode.getLocFromIndex(start + raw.trimEnd().length),
      });
    };
    /** `{…}` where it is the content of an element. */
    const checkContent = (node: Node) => {
      if (
        /^(JSXElement|JSXFragment|VElement|Svelte.*(Element|Block|Root))$|^Program$/.test(
          node.parent?.type ?? "",
        )
      )
        if (!untouched(node)) checkExpression(node.expression);
    };

    /** The text of a button that is an `<input>` is its `value`. */
    const isButton = ({ name, attributes: own }: Element) =>
      name.text === "input" &&
      own.some(
        (a) =>
          a.name === "type" &&
          valuesOf(context, a)?.every((value) => /^(submit|button|reset)$/i.test(value)),
      );

    const checkElement = (node: Node) => {
      const read = element(node);
      // An attribute of `<T>` is a param of the message.
      if (translation(context, read.name) || untouched(node)) return;
      for (const a of read.attributes) {
        if (
          !a.name ||
          !(attributes.has(a.name) || (!options.attributes && a.name === "value" && isButton(read)))
        )
          continue;
        if (a.text !== undefined) check(a.text, a.node);
        if (a.parts) a.parts.forEach(checkExpression);
        else checkExpression(a.expression);
      }
    };

    return listen(context, {
      JSXText: checkText,
      VText: checkText,
      SvelteText: checkText,
      JSXExpressionContainer: checkContent,
      VExpressionContainer: checkContent,
      SvelteMustacheTag: checkContent,
      ...Object.fromEntries(ELEMENTS.map((type) => [type, checkElement])),
    });
  },
};
