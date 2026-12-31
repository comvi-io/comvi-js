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
export const WRAPPERS = new Set([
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

/** Whether a function or a block of a template expression declares `name`. */
const declares = (node: Node, name: string): boolean =>
  node.params?.some((p: Node) => binds(p, name)) ||
  (node.type === "CatchClause" && binds(node.param, name)) ||
  (node.type === "BlockStatement" &&
    node.body.some((s: Node) =>
      s.type === "VariableDeclaration"
        ? s.declarations.some((d: Node) => binds(d.id, name))
        : s.type === "FunctionDeclaration" && s.id.name === name,
    ));

/** Whether a definition gives a value: `type T`, `<T>` of a generic and `import type` do not. */
const isValue = ({ type, node, parent }: Scope.Definition) =>
  (type as string) !== "Type" &&
  (node as Node).importKind !== "type" &&
  (parent as Node | null)?.importKind !== "type";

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
    // vue-eslint-parser gives a template no scopes.
    for (let n: Node | null | undefined = node; n; n = n.parent)
      if (
        n.type === "VElement"
          ? n.variables.some((v: Node) => v.id.name === name)
          : declares(n, name)
      )
        return null;
    // The template sees the top level of the script.
    scope = sourceCode.scopeManager.scopes.find((s) => s.type === "module");
  } else scope = sourceCode.getScope(node as never);
  for (; scope; scope = scope.upper) {
    const found = scope.set.get(name);
    if (found?.defs.some(isValue)) return found;
  }
  return undefined;
}

/** Where a variable gets its value. */
export const definition = (found: Scope.Variable): Scope.Definition | undefined =>
  found.defs.find(isValue);

/** Whether a variable gets another value later. */
export const isRewritten = (found: Scope.Variable): boolean =>
  found.defs.filter(isValue).length > 1 || found.references.some((r) => r.isWrite() && !r.init);

/** The value a variable is given where it is declared (`const x = …`, not a pattern). */
export function constant(context: Context, node: Node): Node | undefined {
  if (node.type !== "Identifier") return undefined;
  const found = variable(context, node.name, node);
  const def = found && definition(found);
  if (def?.type !== "Variable" || (def.parent as Node | null)?.kind !== "const") return undefined;
  const declarator = def.node as unknown as Node;
  return declarator.id.type === "Identifier" ? (declarator.init ?? undefined) : undefined;
}

type Primitive = string | number | bigint | boolean;

/** Every value an expression can have, or `undefined` when the code does not say. */
function values(context: Context, input: Node, depth: number): Primitive[] | undefined {
  const node = bare(input);
  if (depth > 20) return undefined;
  const read = (n: Node) => values(context, n, depth + 1);
  if (node.type === "Literal")
    return node.value === null || node.regex ? undefined : [node.value as Primitive];
  if (node.type === "ConditionalExpression") {
    const yes = read(node.consequent);
    const no = yes && read(node.alternate);
    return no && [...yes, ...no];
  }
  if (node.type === "TemplateLiteral") {
    let out: Primitive[] | undefined = [node.quasis[0].value.cooked ?? ""];
    for (let i = 0; i < node.expressions.length; i++) {
      out = sums(out, read(node.expressions[i])?.map(String));
      out = sums(out, [node.quasis[i + 1].value.cooked ?? ""]);
    }
    return out;
  }
  if (node.type === "BinaryExpression" && node.operator === "+")
    return sums(read(node.left), read(node.right));
  const value = constant(context, node);
  return value && read(value);
}

/** `1n + 1` throws at run time, so it is no value of the expression. */
const adds = (x: Primitive, y: Primitive) =>
  typeof x === "string" ||
  typeof y === "string" ||
  (typeof x === "bigint") === (typeof y === "bigint");

/** At most 64 values: a longer list says no more, and three nested choices are eight. */
const sums = (a?: Primitive[], b?: Primitive[]): Primitive[] | undefined =>
  a && b && a.length * b.length <= 64
    ? // JavaScript's own `+`: `1 + 2` is 3, `"1" + 2` is "12".
      a.flatMap((x) => b.filter((y) => adds(x, y)).map((y) => (x as string) + (y as string)))
    : undefined;

/**
 * Every text an expression can have, or `undefined` when the code does not say: literals, both
 * branches of a choice, literals put together, and a `const` of any of these.
 */
export const texts = (context: Context, node: Node): string[] | undefined =>
  values(context, node, 0)?.map(String);
