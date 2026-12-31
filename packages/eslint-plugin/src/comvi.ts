/** Where a name comes from: which calls and elements of a file are Comvi's. */
import { bare, texts, variable, type Context, type Node } from "./ast";

/** `#imports` and `#components` are how a Nuxt app names its auto-imports in an import. */
const isComvi = (source: string) => /^(@comvi\/|#imports$|#components$)/.test(source);
/** A package of npm, not a file of the app: `./i18n`, `@/i18n`, `~/i18n`, `$lib/i18n`, `#i18n`. */
const isPackage = (source: string) => /^(@[\w.-]+\/)?[\w-]/.test(source);

const DEFAULT_NAMESPACE = "default";

/** What a name is: an import, a property taken off a value, or a value. */
type Origin =
  | { kind: "import"; source: string; name: string }
  | { kind: "property"; of: Node; name: string }
  | { kind: "value"; of: Node }
  | { kind: "other" };

function origin(context: Context, name: string, node: Node): Origin | undefined {
  const def = variable(context, name, node)?.defs[0];
  if (!def) return undefined;
  if (def.type === "ImportBinding") {
    const specifier = def.node as unknown as Node;
    return {
      kind: "import",
      source: String((def.parent as unknown as Node).source.value),
      name: specifier.imported?.name ?? (specifier.type === "ImportDefaultSpecifier" ? "" : "*"),
    };
  }
  const { id, init } = (def.type === "Variable" ? def.node : {}) as Partial<Node>;
  if (!init) return { kind: "other" };
  if (id.type === "Identifier") return { kind: "value", of: init };
  if (id.type === "ObjectPattern")
    for (const p of id.properties as Node[]) {
      const target = p.value?.type === "AssignmentPattern" ? p.value.left : p.value;
      if (p.type === "Property" && !p.computed && target.name === name)
        return { kind: "property", of: init, name: p.key.name ?? String(p.key.value) };
    }
  return { kind: "other" };
}

/** The `useI18n(…)` call a value is, straight or through a `const`. */
function useI18nCall(context: Context, input: Node): Node | undefined {
  let node = bare(input);
  if (node.type === "Identifier") {
    const from = origin(context, node.name, node);
    if (from?.kind !== "value") return undefined;
    node = bare(from.of);
  }
  if (node.type !== "CallExpression" || node.callee.type !== "Identifier") return undefined;
  const from = origin(context, node.callee.name, node);
  const name = from
    ? from.kind === "import" && isComvi(from.source) && from.name
    : node.callee.name;
  return name === "useI18n" ? node : undefined;
}

/**
 * Whether a call's callee is Comvi's `t` (or `$t`): by its name, as `t` is passed around and
 * wrapped, unless an npm package other than Comvi's is where the file gets it. Under another name
 * where the file takes it from `useI18n()`; `has` only there.
 */
export function isTranslate(context: Context, input: Node): boolean {
  const callee = bare(input);
  if (callee.type === "MemberExpression") {
    if (callee.computed) return false;
    const { name } = callee.property;
    return (
      name === "t" ||
      name === "$t" ||
      (name === "has" && useI18nCall(context, callee.object) !== undefined)
    );
  }
  if (callee.type !== "Identifier") return false;
  const from = origin(context, callee.name, callee);
  if (from?.kind === "property" && useI18nCall(context, from.of))
    return from.name === "t" || from.name === "has";
  if (from?.kind === "import" && isPackage(from.source) && !isComvi(from.source)) return false;
  return callee.name === "t" || callee.name === "$t";
}

/** An element's name as the code has it: `T`, `ui.T`, `h1`. */
export interface ElementName {
  text: string;
  /** Where the name is looked up from. */
  node: Node;
}

/**
 * Whether an element is Comvi's `<T>`, and the namespaces it reads without an `ns` prop:
 * `undefined` for one the file does not say. The component imported from a Comvi package, `T` of
 * `useI18n(ns)`, and in a `.vue` file a `T` nothing declares (a Nuxt auto-import).
 */
export function translation(
  context: Context,
  { text, node }: ElementName,
): { namespaces: string[] | undefined } | undefined {
  const [head, member, more] = text.split(".");
  if (more !== undefined) return undefined;
  let call: Node | undefined;
  if (member !== undefined) {
    if (member !== "T") return undefined;
    const from = origin(context, head, node);
    if (from?.kind === "import")
      return isComvi(from.source) && from.name === "*"
        ? { namespaces: [DEFAULT_NAMESPACE] }
        : undefined;
    call = from?.kind === "value" ? useI18nCall(context, from.of) : undefined;
  } else {
    const from = origin(context, head, node);
    if (!from)
      return head === "T" && node.type === "VElement"
        ? { namespaces: [DEFAULT_NAMESPACE] }
        : undefined;
    if (from.kind === "import")
      return isComvi(from.source) && from.name === "T"
        ? { namespaces: [DEFAULT_NAMESPACE] }
        : undefined;
    if (from.kind === "property")
      call = from.name === "T" ? useI18nCall(context, from.of) : undefined;
    else if (from.kind === "value") {
      // `const T = useI18n("shop").T`
      const value = bare(from.of);
      if (value.type === "MemberExpression" && !value.computed && value.property.name === "T")
        call = useI18nCall(context, value.object);
    }
  }
  return call && { namespaces: namespacesOf(context, call.arguments[0]) };
}

/** The namespaces an `ns` argument or prop names; without one, `default`. */
export function namespacesOf(context: Context, ns: Node | undefined): string[] | undefined {
  if (!ns || (ns.type === "Identifier" && ns.name === "undefined")) return [DEFAULT_NAMESPACE];
  return texts(context, ns)?.map((name) => name || DEFAULT_NAMESPACE);
}
