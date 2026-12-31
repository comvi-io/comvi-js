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
  const { parserServices, scopeManager } = context.sourceCode;
  // JSON, CSS or Markdown linted under the same config.
  if (!scopeManager) return {};
  const services = parserServices as {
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

/** Whether a parameter, or a pattern in one, binds `name`. */
const binds = (pattern: Node | null, name: string): boolean => {
  switch (pattern?.type) {
    case "Identifier":
      return pattern.name === name;
    case "ObjectPattern":
      return pattern.properties.some((p: Node) => binds(p.value ?? p.argument, name));
    case "ArrayPattern":
      return pattern.elements.some((e: Node | null) => binds(e, name));
    case "AssignmentPattern":
      return binds(pattern.left, name);
    case "RestElement":
      return binds(pattern.argument, name);
    default:
      return false;
  }
};

/**
 * The variable `name` means at `node`: `undefined` for one the file does not declare, `null` for
 * one a Vue template declares, whose value is never known.
 */
export function variable(
  context: Context,
  name: string,
  node: Node,
): Scope.Variable | null | undefined {
  const { sourceCode } = context;
  let scope: Scope.Scope | null | undefined;
  if (inTemplate(node)) {
    // vue-eslint-parser gives a template no scopes: `v-for`, `v-slot`, and a callback's parameters.
    for (let n: Node | null | undefined = node; n; n = n.parent)
      if (
        n.type === "VElement"
          ? n.variables.some((v: Node) => v.id.name === name)
          : n.params?.some((p: Node) => binds(p, name))
      )
        return null;
    // The template sees the top level of the script.
    scope = sourceCode.scopeManager.scopes.find((s) => s.type === "module");
  } else scope = sourceCode.getScope(node as never);
  for (; scope; scope = scope.upper) {
    const found = scope.set.get(name);
    // In `function Row<T>(…)` the `<T>` of the markup is still the import: a type is no value.
    if (found?.defs.some((d) => (d.type as string) !== "Type")) return found;
  }
  return undefined;
}

/** Where a variable gets the one value it ever has; `undefined` for one that is written again. */
export function definition(found: Scope.Variable): Scope.Definition | undefined {
  const defs = found.defs.filter((d) => (d.type as string) !== "Type");
  const rewritten = found.references.some((r) => r.isWrite() && !r.init);
  return defs.length === 1 && !rewritten ? defs[0] : undefined;
}

/** The value a variable is given where it is declared (`const x = …`, not a pattern). */
export function constant(context: Context, node: Node): Node | undefined {
  if (node.type !== "Identifier") return undefined;
  const found = variable(context, node.name, node);
  const def = found && definition(found);
  if (def?.type !== "Variable" || (def.parent as Node | null)?.kind !== "const") return undefined;
  const declarator = def.node as unknown as Node;
  return declarator.id.type === "Identifier" ? (declarator.init ?? undefined) : undefined;
}

/** Whether a `+` with this operand puts texts together: `1 + 2` is no text. */
function isText(context: Context, input: Node, depth = 0): boolean {
  const node = bare(input);
  if (node.type === "Literal") return typeof node.value === "string";
  if (node.type === "TemplateLiteral") return true;
  if (node.type === "BinaryExpression" && node.operator === "+")
    return isText(context, node.left, depth) || isText(context, node.right, depth);
  const value = depth < 20 && constant(context, node);
  return value ? isText(context, value, depth + 1) : false;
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
    return isText(context, node) ? product(read(node.left), read(node.right)) : undefined;
  const value = constant(context, node);
  return value && read(value);
}

const both = (a?: string[], b?: string[]) => a && b && [...a, ...b];
/** At most 64 texts: a longer list says no more, and three nested choices are eight. */
const product = (a?: string[], b?: string[]) =>
  a && b && a.length * b.length <= 64 ? a.flatMap((x) => b.map((y) => x + y)) : undefined;
