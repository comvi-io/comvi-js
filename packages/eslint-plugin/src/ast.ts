/** Reading expressions: what the rules share, whatever the parser (espree, typescript, vue, svelte). */
import type { Rule, Scope } from "eslint";

/**
 * A node of any of the parsers. Their trees share ESTree's shape, and each adds node types of its
 * own that no common declaration has.
 */
export interface Node {
  type: string;
  parent?: Node | null;
  range?: [number, number];

  [field: string]: any;
}

export type Context = Rule.RuleContext;
export type Visitor = Record<string, (node: Node) => void>;

/**
 * Registers a rule's visitors. A `.vue` file keeps its template beside the script's tree, and
 * vue-eslint-parser walks it with visitors of its own; JSX and Svelte markup is in the one tree.
 */
export function listen(context: Context, visitor: Visitor): Rule.RuleListener {
  const services = context.sourceCode.parserServices as {
    defineTemplateBodyVisitor?: (template: Visitor, script: Visitor) => Rule.RuleListener;
  };
  return (
    services.defineTemplateBodyVisitor?.(visitor, visitor) ??
    (visitor as unknown as Rule.RuleListener)
  );
}

/** Wrappers that change no value: TypeScript's `as`, `satisfies`, `<X>` and `!`, and `?.`. */
const WRAPPERS = new Set([
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSTypeAssertion",
  "TSNonNullExpression",
  "ChainExpression",
]);

export function bare(node: Node): Node {
  while (WRAPPERS.has(node.type)) node = node.expression;
  return node;
}

const inTemplate = (node: Node): boolean => {
  for (let n: Node | null | undefined = node; n; n = n.parent)
    if (n.type === "VElement") return true;
  return false;
};

/** The variable `name` means at `node`, or `undefined` for one the file does not declare. */
export function variable(context: Context, name: string, node: Node): Scope.Variable | undefined {
  const { sourceCode } = context;
  let scope: Scope.Scope | null | undefined;
  if (inTemplate(node)) {
    // `v-for`, `v-slot`: a name of the template's own.
    for (let n: Node | null | undefined = node; n; n = n.parent)
      if (n.type === "VElement" && n.variables.some((v: Node) => v.id.name === name))
        return undefined;
    // The template sees the top level of the script.
    scope = sourceCode.scopeManager.scopes.find((s) => s.type === "module");
  } else scope = sourceCode.getScope(node as never);
  for (; scope; scope = scope.upper) {
    const found = scope.set.get(name);
    if (found?.defs.length) return found;
  }
  return undefined;
}

/** The value a `const` is given where it is declared (`const x = …`, not a pattern). */
export function constant(context: Context, node: Node): Node | undefined {
  if (node.type !== "Identifier") return undefined;
  const def = variable(context, node.name, node)?.defs[0];
  if (def?.type !== "Variable" || (def.parent as Node | null)?.kind !== "const") return undefined;
  const declarator = def.node as unknown as Node;
  return declarator.id.type === "Identifier" ? (declarator.init ?? undefined) : undefined;
}

/**
 * Every text an expression can have, or `undefined` when the code does not say: literals, both
 * branches of a choice, literals put together, and a `const` of any of these.
 */
export function texts(context: Context, input: Node, depth = 0): string[] | undefined {
  const node = bare(input);
  if (depth > 20) return undefined;
  const read = (n: Node) => texts(context, n, depth + 1);
  if (node.type === "Literal")
    return node.value === null || node.regex ? undefined : [String(node.value)];
  if (node.type === "ConditionalExpression")
    return both(read(node.consequent), read(node.alternate));
  if (node.type === "TemplateLiteral") {
    let out: string[] | undefined = [node.quasis[0].value.cooked ?? ""];
    for (let i = 0; i < node.expressions.length; i++)
      out = product(product(out, read(node.expressions[i])), [
        node.quasis[i + 1].value.cooked ?? "",
      ]);
    return out;
  }
  if (node.type === "BinaryExpression" && node.operator === "+")
    return product(read(node.left), read(node.right));
  const value = constant(context, node);
  return value && read(value);
}

const both = (a?: string[], b?: string[]) => a && b && [...a, ...b];
/** At most 64 texts: a longer list says no more, and three nested choices are eight. */
const product = (a?: string[], b?: string[]) =>
  a && b && a.length * b.length <= 64 ? a.flatMap((x) => b.map((y) => x + y)) : undefined;
