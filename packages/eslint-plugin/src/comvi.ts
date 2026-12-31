/** Where a name comes from: which calls and elements of a file are Comvi's. */
import fs from "node:fs";
import path from "node:path";
import {
  bare,
  definition,
  isRewritten,
  texts,
  variable,
  WRAPPERS,
  type Context,
  type Node,
} from "./ast";

/** `#imports` and `#components` are how a Nuxt app names its auto-imports in an import. */
const isComvi = (source: string) => /^(@comvi\/|#imports$|#components$)/.test(source);
/** A package of npm, not a file of the app: `./i18n`, `@/i18n`, `~/i18n`, `$lib/i18n`, `#i18n`. */
const isPackage = (source: string) => /^(@[\w.-]+\/)?[\w-]/.test(source);

export const DEFAULT_NAMESPACE = "default";

/** What a name is: an import, a property taken off a value, or a value. `other`: not known. */
type Origin = (
  | { kind: "import"; source: string; name: string }
  | { kind: "property"; of: Node; name: string }
  | { kind: "value"; of: Node }
  | { kind: "other" }
) & {
  /** The name gets another value later. */
  rewritten?: boolean;
};

function origin(context: Context, name: string, node: Node): Origin | undefined {
  const found = variable(context, name, node);
  if (found === undefined) return undefined;
  const def = found && definition(found);
  if (!def) return { kind: "other" };
  const rewritten = isRewritten(found);
  if (def.type === "ImportBinding") {
    const specifier = def.node as unknown as Node;
    // TypeScript's `import x = require("x")`, and `import x = N.y`.
    if (specifier.type === "TSImportEqualsDeclaration") {
      const source = specifier.moduleReference.expression?.value;
      return source === undefined ? { kind: "other" } : { kind: "import", source, name: "*" };
    }
    return {
      kind: "import",
      source: String((def.parent as unknown as Node).source.value),
      name: specifier.imported?.name ?? (specifier.type === "ImportDefaultSpecifier" ? "" : "*"),
    };
  }
  const { id, init } = (def.type === "Variable" ? def.node : {}) as Partial<Node>;
  if (!init) return { kind: "other" };
  if (id.type === "Identifier") {
    const value = bare(init);
    return value.type === "MemberExpression" && !value.computed
      ? { kind: "property", of: value.object, name: value.property.name, rewritten }
      : { kind: "value", of: init, rewritten };
  }
  if (id.type === "ObjectPattern")
    for (const p of id.properties as Node[]) {
      const target = p.value?.type === "AssignmentPattern" ? p.value.left : p.value;
      if (p.type === "Property" && !p.computed && target.name === name) {
        const property = p.key.name ?? String(p.key.value);
        return { kind: "property", of: init, name: property, rewritten };
      }
    }
  // `const [t] = useTranslation()`
  return { kind: "property", of: init, name: "", rewritten };
}

/** `useI18n`, imported, auto-imported or of `import * as comvi`. */
function isHook(context: Context, callee: Node): boolean {
  const member = callee.type === "MemberExpression" && !callee.computed;
  const head = member ? callee.object : callee;
  if (head.type !== "Identifier") return false;
  const from = origin(context, head.name, head);
  if (!from) return !member && head.name === "useI18n";
  if (from.kind !== "import" || !isComvi(from.source)) return false;
  return member ? from.name === "*" && callee.property.name === "useI18n" : from.name === "useI18n";
}

/** The namespaces of the `useI18n(…)` a value is, straight or through a variable. */
function hook(context: Context, input: Node): { namespaces: string[] | undefined } | undefined {
  let node = bare(input);
  let rewritten: boolean | undefined;
  if (node.type === "Identifier") {
    const from = origin(context, node.name, node);
    if (from?.kind !== "value") return undefined;
    node = bare(from.of);
    rewritten = from.rewritten;
  }
  if (node.type !== "CallExpression" || !isHook(context, bare(node.callee))) return undefined;
  return { namespaces: rewritten ? undefined : namespacesOf(context, node.arguments[0]) };
}

/** Whether a value comes from an npm package that is not Comvi's: `useTranslation().t`. */
function isForeign(context: Context, input: Node): boolean {
  let node = bare(input);
  for (let depth = 0; depth < 20; depth++) {
    if (node.type === "CallExpression") node = bare(node.callee);
    else if (node.type === "AwaitExpression") node = bare(node.argument);
    else if (node.type === "MemberExpression") node = bare(node.object);
    else {
      const from = node.type === "Identifier" && origin(context, node.name, node);
      if (!from || from.kind === "other") return false;
      if (from.kind === "import") return isPackage(from.source) && !isComvi(from.source);
      node = bare(from.of);
    }
  }
  return false;
}

/**
 * Whether a call's callee is Comvi's `t` (or `$t`): by its name, as `t` is passed around and
 * wrapped, unless an npm package other than Comvi's is where the file gets it. Under another name
 * where the file takes it from `useI18n()`; `has` only there.
 */
export function isTranslate(context: Context, input: Node): boolean {
  const callee = bare(input);
  let name: string;
  let owner: Node | undefined;
  if (callee.type === "MemberExpression") {
    if (callee.computed) return false;
    name = callee.property.name;
    owner = callee.object;
  } else if (callee.type === "Identifier") {
    name = callee.name;
    const from = origin(context, name, callee);
    if (from?.kind === "property" && hook(context, from.of)) {
      name = from.name;
      owner = from.of;
    }
  } else return false;
  if (name === "has") return owner !== undefined && hook(context, owner) !== undefined;
  return (name === "t" || name === "$t") && !isForeign(context, callee);
}

/** An element's name as the code has it: `T`, `ui.T`, `h1`. */
export interface ElementName {
  text: string;
  /** Where the name is looked up from. */
  node: Node;
}

/** Whether a file is in a Nuxt app or layer, where `<T>` needs no import. */
const inNuxt = (() => {
  const known = new Map<string, boolean>();
  const look = (dir: string): boolean => {
    let found = known.get(dir);
    if (found === undefined) {
      const parent = path.dirname(dir);
      found =
        ["ts", "js", "mjs", "mts"].some((ext) =>
          fs.existsSync(path.join(dir, `nuxt.config.${ext}`)),
        ) ||
        (parent !== dir && look(parent));
      known.set(dir, found);
    }
    return found;
  };
  return (file: string) => look(path.dirname(file));
})();

/** Whether a Vue file registers a `T` of its own: `components: { T: Table }`, or a map so named. */
const registers = ({ sourceCode }: Context) =>
  sourceCode.ast.tokens.some((token) => {
    if (token.value !== "T") return false;
    const property = (sourceCode.getNodeByRangeIndex(token.range[0]) as Node).parent;
    const map = property?.type === "Property" ? property.parent : undefined;
    if (map?.type !== "ObjectExpression") return false;
    let owner = map.parent;
    while (owner && WRAPPERS.has(owner.type)) owner = owner.parent;
    return (owner?.key ?? owner?.id)?.name === "components";
  });

export interface Translation {
  /** The namespaces it reads: `undefined` when the file does not say. */
  namespaces: string[] | undefined;
  /** `T` of `useI18n(ns)`: an `ns` prop does not move it to another namespace. */
  bound: boolean;
}

/**
 * Whether an element is Comvi's `<T>`: the component imported from a Comvi package, `T` of
 * `useI18n(ns)`, and in a `.vue` file a `T` nothing declares, which in a Nuxt app is the
 * auto-import and elsewhere a component registered somewhere else.
 */
export function translation(
  context: Context,
  { text, node }: ElementName,
): Translation | undefined {
  const exported: Translation = { namespaces: [DEFAULT_NAMESPACE], bound: false };
  const [head, member, more] = text.split(".");
  if (more !== undefined || (member !== undefined && member !== "T")) return undefined;
  const from = origin(context, head, node);
  if (!from) {
    if (text !== "T" || node.type !== "VElement" || registers(context)) return undefined;
    return inNuxt(context.physicalFilename) ? exported : { namespaces: undefined, bound: true };
  }
  if (from.kind === "import")
    return isComvi(from.source) && from.name === (member ? "*" : "T") ? exported : undefined;
  if (from.kind === "other" || (!member && !(from.kind === "property" && from.name === "T")))
    return undefined;
  if (member && from.kind !== "value") return undefined;
  const owner = hook(context, from.of);
  return owner && { namespaces: from.rewritten ? undefined : owner.namespaces, bound: true };
}

/** The namespaces an `ns` argument or prop names; without one, `default`. */
export function namespacesOf(context: Context, ns: Node | undefined): string[] | undefined {
  if (!ns || (ns.type === "Identifier" && ns.name === "undefined")) return [DEFAULT_NAMESPACE];
  return texts(context, ns)?.map((name) => name || DEFAULT_NAMESPACE);
}
