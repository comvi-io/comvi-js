/** A key put together from parts: neither a search for the key nor `comvi check` finds its use. */
import type { Rule } from "eslint";
import { bare, constant, listen, texts, type Context, type Node } from "../ast";
import { isTranslate, translation } from "../comvi";
import { element, ELEMENTS } from "../markup";
import { docs } from "./docs";

/** The part of a key expression that is put together at run time. */
function composed(context: Context, input: Node, depth = 0): Node | undefined {
  const node = bare(input);
  if (depth > 20 || texts(context, node)) return undefined;
  const read = (n: Node) => composed(context, n, depth + 1);
  if (node.type === "ConditionalExpression") return read(node.consequent) ?? read(node.alternate);
  if (node.type === "LogicalExpression") return read(node.left) ?? read(node.right);
  if (node.type === "TemplateLiteral")
    // `${key}` is `key`.
    return node.expressions.length === 1 && !node.quasis.some((q: Node) => q.value.raw)
      ? read(node.expressions[0])
      : node;
  if (node.type === "BinaryExpression" && node.operator === "+") return node;
  if (node.type === "CallExpression" && node.callee.type === "MemberExpression") {
    const { computed, property } = node.callee;
    return !computed && (property.name === "join" || property.name === "concat") ? node : undefined;
  }
  // `i18nKey="status.{code}"` in Svelte.
  if (node.type === "SvelteAttribute") return node;
  const value = constant(context, node);
  return value && read(value) && node;
}

export const noDynamicKeys: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    docs: docs("no-dynamic-keys", "Disallow translation keys put together from parts"),
    schema: [],
    messages: {
      dynamic:
        "This translation key is put together at run time, so a search for the key does not find it. Write each key in full, for example in an object that maps each value to its key.",
    },
  },
  create(context) {
    const check = (key: Node | undefined) => {
      const node = key && composed(context, key);
      if (node) context.report({ node: node as never, messageId: "dynamic" });
    };
    const checkElement = (node: Node) => {
      const read = element(node);
      if (!translation(context, read.name)) return;
      check(read.attributes.find((a) => a.name === "i18nKey" || a.name === "i18n-key")?.expression);
    };
    return listen(context, {
      CallExpression(node) {
        if (isTranslate(context, node.callee)) check(node.arguments[0]);
      },
      ...Object.fromEntries(ELEMENTS.map((type) => [type, checkElement])),
    });
  },
};
