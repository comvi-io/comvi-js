import { DEFAULT_NAMESPACE } from "../defaults";
import type { MarkupAttribute, Node, ParsedSource } from "./SourceParser";

/** Stands for text that is not known, in a key pattern. */
export const ANY = "\0";

export interface KeyUse {
  /** The key, with {@link ANY} where a part of it is not known. */
  pattern: string;
  /** The namespaces it may be read from; `null` when that is not known. */
  namespaces: string[] | null;
  line: number;
  /**
   * `read`: `t()`, `has()`, `<T>`. `escape`: `t` goes where its calls cannot be read. `text`: a
   * string with a known start or end, which some code may read as a key.
   */
  kind: "read" | "escape" | "text";
}

/** What the files tell about each other. It only grows, and a file it concerns is read again. */
export class Project {
  /** Other names a translator is stored under (`{ translate: t }`). */
  readonly names = new Set<string>();
  /** `function#index` of the parameters that receive a translator. */
  readonly params = new Set<string>();
  /** Functions that return a translator. */
  readonly returns = new Set<string>();
  /** What `createGetI18n()` was assigned to. */
  readonly getters = new Set<string>();
  /** The modules whose exports may hold keys, by path without extension. */
  readonly modules = new Map<string, ModuleExports>();

  constructor(
    /** Whether `text` is a key of the source catalog. */
    readonly isKey: (text: string) => boolean,
    /** Whether a key matches the pattern. */
    readonly matches: (pattern: string) => boolean,
    /** The exports `source` may name when `file` imports it. */
    readonly resolve: (file: string, source: string) => ModuleExports[],
  ) {}
}

export interface ModuleExports {
  named: Map<string, Binding>;
  /** `export * from`. */
  stars: string[];
  file: string;
}

export interface FileUses {
  uses: KeyUse[];
  /** The catalog keys written out in the file, by their first line. */
  literals: Map<string, number>;
  /** A translator given to a function: `fn#index`, judged once every file is read. */
  passes: { param: string; fn: string; namespaces: string[] | null; line: number }[];
  /** The functions the file declares. */
  functions: Set<string>;
  /** Import sources a key was looked up in without success. */
  unresolved: Set<string>;
  exports?: ModuleExports;
}

interface Binding {
  scope: Scope;
  /** The initializer, and the way from its value to the bound name (`["t"]`, `[0]`). */
  init?: Node;
  path: (string | number | null)[];
  fallback?: Node;
  /** The items of this expression, one at a time (`for…of`, `v-for`, `{#each}`). */
  each?: Node;
  param?: { fn: Node; index: number };
  /** A function or a class, or an enum. */
  declared?: Node;
  imported?: { source: string; name: string; file: string };
  writes: { node: Node; scope: Scope }[];
  /** Changed in a way that is not followed (`map.a = x`, `list.push(x)`). */
  mutated?: boolean;
}

class Scope {
  readonly vars = new Map<string, Binding>();
  constructor(readonly parent?: Scope) {}
  find(name: string): Binding | undefined {
    return this.vars.get(name) ?? this.parent?.find(name);
  }
}

/** A value: an expression in its scope, a list of values, or `null` for one that is not known. */
type Value = { node: Node; scope: Scope; items?: Value[] } | null;

interface FunctionInfo {
  name?: string;
  returns: { node: Node; scope: Scope }[];
  /** The list this function is called with, item by item (`list.map(fn)`). */
  over?: { node: Node; scope: Scope };
}

/** By node, for every file: an imported helper is followed into its own file. */
const functionInfo = new WeakMap<Node, FunctionInfo>();

const WRAPPERS = new Set([
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSNonNullExpression",
  "TSTypeAssertion",
  "TSInstantiationExpression",
  "TypeCastExpression",
  "ParenthesizedExpression",
  "ChainExpression",
  "AwaitExpression",
]);
const FUNCTIONS = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);
const ITERATIONS = new Set([
  "map",
  "forEach",
  "flatMap",
  "filter",
  "find",
  "findLast",
  "some",
  "every",
]);
const SAME_ITEMS = new Set(["filter", "slice", "reverse", "toReversed", "sort", "toSorted"]);
const MUTATIONS = new Set(["push", "unshift", "splice", "fill", "set", "add", "assign"]);
/** Objects whose methods leave their arguments as they are; `Object.assign` is in `MUTATIONS`. */
const READERS = new Set(["Object", "Array", "JSON", "console"]);
/**
 * Calls whose result is what their argument is, or what it returns. Not `ref()` and `$state()`:
 * their value is there to be changed, also from another component.
 */
const TRANSPARENT = new Set([
  "computed",
  "createMemo",
  "freeze",
  "useMemo",
  "readonly",
  "String",
  "$derived",
  "$derived.by",
]);
/** More values than this are read as "not known". */
const MAX_VALUES = 5000;
const MAX_COMBINATIONS = 500;
const MAX_DEPTH = 40;

const isTranslatorName = (name: string, project: Project) =>
  name === "t" || name === "$t" || project.names.has(name);

const unwrap = (node: Node): Node => {
  let at = node;
  while (WRAPPERS.has(at.type)) at = at.expression ?? at.argument;
  return at;
};

/** The written name of a property, `undefined` when it is computed. */
function propertyName(node: Node): string | undefined {
  const key = node.type === "MemberExpression" ? node.property : node.key;
  if (!node.computed && (key.type === "Identifier" || key.type === "PrivateName")) return key.name;
  if (key.type === "Literal" && typeof key.value !== "object") return String(key.value);
  return undefined;
}

/** `useI18n`, or the last name of `a.b.useI18n`. */
function simpleName(node: Node): string | undefined {
  const at = unwrap(node);
  if (at.type === "Identifier") return at.name;
  return at.type === "MemberExpression" ? propertyName(at) : undefined;
}

const collapse = (text: string) => text.replace(/\0{2,}/g, ANY);

export function collectKeyUses(file: string, source: ParsedSource, project: Project): FileUses {
  const result: FileUses = {
    uses: [],
    literals: new Map(),
    passes: [],
    functions: new Set(),
    unresolved: new Set(),
  };
  const root = new Scope();
  /** Judged once the whole file is walked: a use may come before what it reads is written. */
  const reads: (() => void)[] = [];
  const texts: (() => void)[] = [];
  /** Nodes that are the key of a read: the read says more than the text guard. */
  const consumed = new Set<Node>();
  const parents: Node[] = [];
  const module: ModuleExports = { named: new Map(), stars: [], file };

  // --- Values -------------------------------------------------------------

  const active = new Set<Binding>();
  let depth = 0;

  function values(node: Node | null | undefined, scope: Scope): Value[] {
    if (!node) return [];
    if (depth >= MAX_DEPTH) return [null];
    depth++;
    try {
      const found = valuesOf(unwrap(node), scope);
      return found.length > MAX_VALUES ? [null] : found;
    } finally {
      depth--;
    }
  }

  function valuesOf(node: Node, scope: Scope): Value[] {
    switch (node.type) {
      case "ConditionalExpression":
        return [...values(node.consequent, scope), ...values(node.alternate, scope)];
      case "LogicalExpression":
        return node.operator === "&&"
          ? values(node.right, scope)
          : [...values(node.left, scope), ...values(node.right, scope)];
      case "SequenceExpression":
        return values(node.expressions[node.expressions.length - 1], scope);
      case "AssignmentExpression":
        return node.operator === "=" ? values(node.right, scope) : [null];
      case "Identifier": {
        if (node.name === "undefined") return [];
        const binding = scope.find(node.name);
        return binding ? bound(binding) : [null];
      }
      case "MemberExpression": {
        const objects = values(node.object, scope);
        const name = propertyName(node);
        if (name !== undefined)
          return objects.flatMap((object) => {
            const value = property(object, name);
            // A ref and a computed are read as their value.
            return name === "value" && value.includes(null) ? [object] : value;
          });
        const names = strings(node.property, scope);
        return names.some((text) => text.includes(ANY))
          ? objects.flatMap((object) => property(object, null))
          : objects.flatMap((object) => names.flatMap((text) => property(object, text)));
      }
      case "CallExpression":
        return called(node, scope);
      default:
        return [{ node, scope }];
    }
  }

  function bound(binding: Binding): Value[] {
    if (active.has(binding)) return [null];
    active.add(binding);
    try {
      const found: Value[] = [];
      const follow = (start: Value[]) =>
        found.push(
          ...binding.path.reduce((at, step) => at.flatMap((value) => property(value, step)), start),
        );
      if (binding.declared) found.push({ node: binding.declared, scope: binding.scope });
      else if (binding.imported) found.push(...importedValues(binding.imported));
      else if (binding.each)
        follow(values(binding.each, binding.scope).flatMap((list) => property(list, null)));
      else if (binding.param) {
        const { over } = functionInfo.get(binding.param.fn) ?? {};
        if (over && binding.param.index === 0)
          follow(values(over.node, over.scope).flatMap((list) => property(list, null)));
        else found.push(null);
      } else if (binding.init) follow(values(binding.init, binding.scope));
      else if (binding.writes.length === 0) found.push(null);
      if (binding.fallback) found.push(...values(binding.fallback, binding.scope));
      for (const write of binding.writes) found.push(...values(write.node, write.scope));
      if (binding.mutated) found.push(null);
      return found;
    } finally {
      active.delete(binding);
    }
  }

  function importedValues({ source, name, file: from }: NonNullable<Binding["imported"]>): Value[] {
    const seen = new Set<ModuleExports>();
    const lookup = (importer: string, path: string): Value[] =>
      project.resolve(importer, path).flatMap((target) => {
        if (seen.has(target)) return [];
        seen.add(target);
        const binding = target.named.get(name);
        return binding ? bound(binding) : target.stars.flatMap((star) => lookup(target.file, star));
      });
    const found = lookup(from, source);
    if (found.length > 0) return found;
    result.unresolved.add(source);
    return [null];
  }

  /** The property `name` of a value; `null` reads any property or item. */
  function property(value: Value, name: string | number | null): Value[] {
    if (!value) return [null];
    if (value.items) {
      if (name === null) return value.items;
      return [value.items[Number(name)] ?? null];
    }
    const { node, scope } = value;
    if (node.type === "ArrayExpression") {
      const items = (node.elements as (Node | null)[]).filter(
        (item): item is Node => item !== null,
      );
      if (name !== null && !/^\d+$/.test(String(name))) return [null];
      if (name === null || items.some((item) => item.type === "SpreadElement"))
        return items.flatMap((item) =>
          item.type === "SpreadElement"
            ? values(item.argument, scope).flatMap((list) => property(list, null))
            : values(item, scope),
        );
      const item = node.elements[Number(name)];
      return item ? values(item, scope) : [null];
    }
    if (node.type === "ObjectExpression") {
      const found = member(node, scope, name);
      return name !== null && found.length === 0 ? [null] : found;
    }
    if (node.type === "TSEnumDeclaration") {
      const members = (node.members ?? node.body?.members ?? []) as Node[];
      return members
        .filter((member) => name === null || (member.id.name ?? member.id.value) === name)
        .flatMap((member) => (member.initializer ? values(member.initializer, scope) : [null]));
    }
    return [null];
  }

  /** What an object literal, its spreads included, holds under `name`; nothing when it lacks it. */
  function member(node: Node, scope: Scope, name: string | number | null): Value[] {
    let found: Value[] = [];
    for (const item of node.properties as Node[]) {
      if (item.type === "SpreadElement") {
        for (const object of values(item.argument, scope))
          found.push(
            ...(object?.node.type === "ObjectExpression" && !object.items
              ? member(object.node, object.scope, name)
              : [null]),
          );
        continue;
      }
      const key = propertyName(item);
      if (name !== null && key === String(name)) found = values(item.value, scope);
      else if (name === null || key === undefined) found.push(...values(item.value, scope));
    }
    return found;
  }

  function returnsOf(node: Node): Value[] {
    const info = functionInfo.get(node);
    if (!info) return [null];
    return info.returns.flatMap((made) => values(made.node, made.scope));
  }

  function called(node: Node, scope: Scope): Value[] {
    const callee = unwrap(node.callee);
    const name = simpleName(callee);
    const [first] = node.arguments as Node[];
    const member = callee.type === "MemberExpression";
    const objectName = member ? simpleName(callee.object) : undefined;
    if (objectName === "Object" && first && /^(?:keys|values|entries)$/.test(name ?? ""))
      return values(first, scope).map((object) => {
        const target = object?.node;
        if (target?.type !== "ObjectExpression") return null;
        const items: Value[] = [];
        for (const item of target.properties as Node[]) {
          const key = item.type === "SpreadElement" ? undefined : propertyName(item);
          if (key === undefined) return null;
          const text: Value = { node: { type: "Literal", value: key }, scope };
          const each = values(item.value, object!.scope);
          if (name === "keys") items.push(text);
          else if (name === "values") items.push(...each);
          else for (const one of each) items.push({ node: target, scope, items: [text, one] });
        }
        return { node: target, scope, items };
      });
    const wrapper = objectName?.startsWith("$") ? `${objectName}.${name}` : name;
    if (wrapper !== undefined && first && TRANSPARENT.has(wrapper)) {
      if (!member || objectName === "Object" || objectName?.startsWith("$")) {
        const target = unwrap(first);
        return FUNCTIONS.has(target.type) ? returnsOf(target) : values(first, scope);
      }
    }
    if (member && name !== undefined) {
      if (SAME_ITEMS.has(name)) return values(callee.object, scope);
      if ((name === "map" || name === "flatMap") && first && FUNCTIONS.has(unwrap(first).type)) {
        const items = returnsOf(unwrap(first));
        return name === "map"
          ? [{ node: callee, scope, items }]
          : [{ node: callee, scope, items: items.flatMap((item) => property(item, null)) }];
      }
      if (name === "find" || name === "at")
        return values(callee.object, scope).flatMap((list) => property(list, null));
      if (name === "toString") return values(callee.object, scope);
    }
    return values(callee, scope).flatMap((fn) => {
      if (!fn) return [null];
      if (FUNCTIONS.has(fn.node.type)) return returnsOf(fn.node);
      // The accessor of `createMemo()`: its value stands for it.
      return fn.node.type === "ClassDeclaration" ? [null] : [fn];
    });
  }

  /** The texts an expression may have, {@link ANY} for the parts that are not known. */
  function strings(node: Node, scope: Scope): string[] {
    const found = new Set<string>();
    for (const value of values(node, scope)) {
      if (!value || value.items) {
        found.add(ANY);
        continue;
      }
      const at = value.node;
      if (at.type === "Literal") {
        if (typeof at.value === "string" || typeof at.value === "number")
          found.add(String(at.value));
        else if (at.value !== null && typeof at.value !== "boolean") found.add(ANY);
      } else if (at.type === "TemplateLiteral") {
        const quasis = (at.quasis as Node[]).map((quasi) => quasi.value.cooked ?? ANY);
        let made = [quasis[0]];
        (at.expressions as Node[]).forEach((expression, i) => {
          made = join(made, strings(expression, value.scope)).map((text) => text + quasis[i + 1]);
        });
        for (const text of made) found.add(collapse(text));
      } else if (at.type === "BinaryExpression" && at.operator === "+") {
        const left = strings(at.left, value.scope);
        for (const text of join(left, strings(at.right, value.scope))) found.add(collapse(text));
      } else found.add(ANY);
    }
    return [...found];
  }

  function join(left: string[], right: string[]): string[] {
    const ends = left.length * right.length > MAX_COMBINATIONS ? [ANY] : right;
    return left.flatMap((start) => ends.map((end) => start + end));
  }

  // --- Namespaces and translators ------------------------------------------

  /** The namespaces an argument names; absent or `undefined` is `default`. */
  function namespacesOf(node: Node | undefined, scope: Scope): string[] | null {
    if (!node) return [DEFAULT_NAMESPACE];
    const names = strings(node, scope);
    if (names.some((name) => name.includes(ANY))) return null;
    return names.length > 0 ? names.map((name) => name || DEFAULT_NAMESPACE) : [DEFAULT_NAMESPACE];
  }

  /** Whether a name is Comvi's own: imported from it, or auto-imported (Nuxt). */
  function isComvi(name: string, scope: Scope): boolean {
    const binding = scope.find(name);
    return !binding || /^(?:@comvi\/|#)/.test(binding.imported?.source ?? "");
  }

  /** The `ns` of an options object; `first` reads the first name of a list. */
  function optionNamespaces(node: Node | undefined, scope: Scope): string[] | null {
    if (!node) return [DEFAULT_NAMESPACE];
    const all: string[] = [];
    for (const value of values(node, scope)) {
      if (value?.node.type !== "ObjectExpression") return null;
      const members = value.node.properties as Node[];
      if (members.some((member) => member.type === "SpreadElement")) return null;
      const ns = members.find((member) => propertyName(member) === "ns");
      if (!ns) all.push(DEFAULT_NAMESPACE);
      else
        for (const name of values(ns.value, value.scope)) {
          const list = name?.node.type === "ArrayExpression" ? property(name, 0) : [name];
          for (const item of list) {
            const names = item && !item.items ? namespacesOf(item.node, item.scope) : null;
            if (!names) return null;
            all.push(...names);
          }
        }
    }
    return all;
  }

  /**
   * For an expression that is an i18n instance or the result of `useI18n()` and the like: the
   * namespace of its `t`. `undefined`: not known to be one.
   */
  function instanceNamespaces(
    node: Node,
    scope: Scope,
    level = 0,
  ): { namespaces: string[] | null } | undefined {
    const at = unwrap(node);
    if (level > 10) return undefined;
    if (at.type === "CallExpression") {
      const callee = unwrap(at.callee);
      const name = simpleName(callee);
      const args = at.arguments as Node[];
      if (args.some((arg) => arg.type === "SpreadElement")) return undefined;
      if (callee.type === "MemberExpression" && name === "ns")
        return { namespaces: namespacesOf(args[0], scope) };
      const getter = name === "bindServerHooks" ? simpleName(callee.object) : name;
      if (getter !== undefined && project.getters.has(getter))
        return { namespaces: optionNamespaces(args[0], scope) };
      if (callee.type !== "Identifier" || !isComvi(callee.name, scope)) return undefined;
      if (name === "useI18n") return { namespaces: namespacesOf(args[0], scope) };
      if (name === "useTranslation") return { namespaces: optionNamespaces(args[1], scope) };
      return name === "createI18n" ? { namespaces: [DEFAULT_NAMESPACE] } : undefined;
    }
    if (at.type === "MemberExpression")
      return /^\$?i18n$/.test(propertyName(at) ?? "") &&
        instanceNamespaces(at.object, scope, level + 1)
        ? { namespaces: [DEFAULT_NAMESPACE] }
        : undefined;
    if (at.type !== "Identifier") return undefined;
    const binding = scope.find(at.name);
    if (!binding?.init || binding.writes.length > 0) return undefined;
    const from = () => instanceNamespaces(binding.init!, binding.scope, level + 1);
    if (binding.path.length === 0) return from();
    // `const { i18n } = useI18n("shop")`: the instance, whose `t` reads `default`.
    return binding.path.length === 1 && binding.path[0] === "i18n" && from()
      ? { namespaces: [DEFAULT_NAMESPACE] }
      : undefined;
  }

  interface Translator {
    namespaces: string[] | null;
    /** It is `t` by what it comes from, not by its name alone. */
    sure: boolean;
  }

  function translator(node: Node, scope: Scope, level = 0): Translator | undefined {
    const at = unwrap(node);
    if (level > 10) return undefined;
    if (at.type === "CallExpression") {
      const name = simpleName(at.callee);
      return name !== undefined && project.returns.has(name)
        ? { namespaces: null, sure: true }
        : undefined;
    }
    if (at.type === "MemberExpression") {
      const name = propertyName(at);
      if (name === undefined || !isTranslatorName(name, project)) return undefined;
      const instance = instanceNamespaces(at.object, scope);
      if (instance) return { ...instance, sure: true };
      return name === "$t"
        ? { namespaces: [DEFAULT_NAMESPACE], sure: true }
        : {
            namespaces: null,
            sure: project.names.has(name) || /i18n/i.test(simpleName(at.object) ?? ""),
          };
    }
    if (at.type !== "Identifier") return undefined;
    const byName = isTranslatorName(at.name, project)
      ? { namespaces: null, sure: project.names.has(at.name) }
      : undefined;
    const binding = scope.find(at.name);
    if (!binding)
      return at.name === "$t" ? { namespaces: [DEFAULT_NAMESPACE], sure: true } : byName;
    const last = binding.path[binding.path.length - 1];
    const taken = typeof last === "string" && isTranslatorName(last, project);
    if (binding.param) {
      const fn = functionInfo.get(binding.param.fn)?.name;
      if (binding.path.length === 0 && project.params.has(`${fn}#${binding.param.index}`))
        return { namespaces: null, sure: true };
      return taken ? { namespaces: null, sure: project.names.has(last) } : byName;
    }
    if (binding.imported)
      return isTranslatorName(binding.imported.name, project)
        ? { namespaces: null, sure: project.names.has(binding.imported.name) }
        : byName;
    if (binding.init && taken) {
      const instance =
        binding.path.length === 1 ? instanceNamespaces(binding.init, binding.scope) : undefined;
      return instance
        ? { ...instance, sure: true }
        : // `const { t } = useAppI18n()`: some function made it, so it is no other `t`.
          { namespaces: null, sure: unwrap(binding.init).type === "CallExpression" };
    }
    const alias =
      binding.init && binding.path.length === 0
        ? translator(binding.init, binding.scope, level + 1)
        : undefined;
    if (alias && binding.writes.length === 0) return alias;
    for (const write of binding.writes)
      if (alias || translator(write.node, write.scope, level + 1))
        return { namespaces: null, sure: true };
    return byName;
  }

  /** The namespace of the component `T`, exported or bound; `undefined` for any other. */
  function componentNamespaces(
    node: Node,
    scope: Scope,
  ): { namespaces: string[] | null } | undefined {
    if (node.type === "MemberExpression")
      return propertyName(node) === "T"
        ? (instanceNamespaces(node.object, scope) ?? { namespaces: null })
        : undefined;
    if (node.type !== "Identifier") return undefined;
    const binding = scope.find(node.name);
    if (!binding) return node.name === "T" ? { namespaces: [DEFAULT_NAMESPACE] } : undefined;
    if (binding.imported)
      return binding.imported.name === "T"
        ? { namespaces: isComvi(node.name, scope) ? [DEFAULT_NAMESPACE] : null }
        : undefined;
    if (binding.path[binding.path.length - 1] === "T")
      return (
        (binding.init && instanceNamespaces(binding.init, binding.scope)) || { namespaces: null }
      );
    return undefined;
  }

  // --- Reads ---------------------------------------------------------------

  function consume(node: Node): void {
    const at = unwrap(node);
    if (at.type === "ConditionalExpression") [at.consequent, at.alternate].forEach(consume);
    else if (at.type === "LogicalExpression") [at.left, at.right].forEach(consume);
    else consumed.add(at);
  }

  function read(
    keys: string[],
    namespaces: string[] | null,
    line: number,
    kind: KeyUse["kind"] = "read",
  ): void {
    for (const pattern of keys) result.uses.push({ pattern, namespaces, line, kind });
  }

  /** A read of `key` with the per-call options `params`, which may name another `ns`. */
  function readWith(
    key: Node,
    params: Node | undefined,
    own: string[] | null,
    scope: Scope,
    line: number,
  ): void {
    const keys = strings(key, scope);
    let namespaces: string[] | null = [];
    let certain = true;
    for (const value of params ? values(params, scope) : []) {
      if (value?.node.type !== "ObjectExpression") {
        certain = false;
        continue;
      }
      let named = false;
      for (const member of value.node.properties as Node[]) {
        if (member.type === "SpreadElement") certain = false;
        else if (propertyName(member) === "ns") {
          named = true;
          const list = namespacesOf(member.value, value.scope);
          namespaces = list && namespaces && [...namespaces, ...list];
        }
      }
      if (!named) namespaces = own && namespaces && [...namespaces, ...own];
    }
    if (namespaces?.length === 0) namespaces = own;
    if (namespaces !== null) consume(key);
    read(keys, namespaces, line);
    // Params held in a variable may carry `ns`: the other namespaces are in doubt too.
    if (!certain && namespaces !== null) read(keys, null, line, "text");
  }

  function visitCall(node: Node, scope: Scope): void {
    const callee = unwrap(node.callee);
    const args = node.arguments as Node[];
    const line = source.line(node);
    const name = simpleName(callee);
    const member = callee.type === "MemberExpression";

    if (member && name !== undefined) {
      if (MUTATIONS.has(name)) {
        const target = simpleName(callee.object) === "Object" ? args[0] : callee.object;
        if (target) mutate(target, scope);
      }
      if (ITERATIONS.has(name) && args[0]) {
        const fn = unwrap(args[0]);
        const over = { node: callee.object, scope };
        if (FUNCTIONS.has(fn.type)) pendingOver.set(fn, over);
        else
          reads.push(() => {
            const given = translator(fn, scope);
            if (!given?.sure) return;
            const keys = values(callee.object, scope)
              .flatMap((list) => property(list, null))
              .flatMap((item) => (item && !item.items ? strings(item.node, item.scope) : [ANY]));
            read(keys, given.namespaces, line);
          });
      }
    }

    mutateArguments(callee, args, scope);

    reads.push(() => {
      if (args.length === 0) return;
      let own = translator(callee, scope)?.namespaces;
      if (own === undefined && name === "has") {
        if (member) {
          const instance = instanceNamespaces(callee.object, scope);
          if (instance) own = instance.namespaces;
          else if (/i18n$/i.test(simpleName(callee.object) ?? "")) own = null;
        }
      }
      if (own === undefined && callee.type === "Identifier") {
        const binding = scope.find(callee.name);
        if (binding?.init && binding.path.length === 1 && binding.path[0] === "has")
          own = instanceNamespaces(binding.init, binding.scope)?.namespaces;
      }
      if (own === undefined) return;
      if (args[0].type === "SpreadElement") read([ANY], null, line);
      else readWith(args[0], args[1], own, scope, line);
    });
  }

  const pendingOver = new Map<Node, { node: Node; scope: Scope }>();

  /**
   * `node` is a translator read as a value, not called: where it goes decides who calls it.
   */
  function visitEscape(node: Node, scope: Scope): void {
    let child = node;
    let i = parents.length - 1;
    for (; i >= 0; i--) {
      const parent = parents[i];
      if (
        WRAPPERS.has(parent.type) ||
        (parent.type === "ConditionalExpression" && parent.test !== child) ||
        (parent.type === "LogicalExpression" &&
          (parent.right === child || parent.operator !== "&&"))
      )
        child = parent;
      else break;
    }
    const parent = parents[i];
    if (!parent) return;
    const line = source.line(node);
    const given = (then: (namespaces: string[] | null) => void): void => {
      reads.push(() => {
        const found = translator(node, scope);
        if (found?.sure) then(found.namespaces);
      });
    };
    const lost = () => given((namespaces) => read([ANY], namespaces, line, "escape"));
    const stored = (name: string | undefined) =>
      name === undefined ? lost() : given(() => void project.names.add(name));

    switch (parent.type) {
      case "CallExpression":
      case "NewExpression": {
        if (parent.callee === child) return;
        const index = parent.arguments.indexOf(child);
        const callee = unwrap(parent.callee);
        const fn = simpleName(callee);
        const target = callee.type === "MemberExpression" ? simpleName(callee.object) : fn;
        if (target === "console" || /^(?:expect|assert)/.test(target ?? "")) return;
        if (callee.type === "MemberExpression" && ITERATIONS.has(fn ?? "")) return;
        if (fn === undefined || index < 0) return lost();
        // A package function may only share its name with one of the app.
        const from = callee.type === "Identifier" && scope.find(callee.name)?.imported?.source;
        if (from && !/^(?:\.|#|~|@\/|\$lib\/|src\/)/.test(from)) lost();
        return given((namespaces) => {
          result.passes.push({ param: `${fn}#${index}`, fn, namespaces, line });
        });
      }
      case "Property":
      case "PropertyDefinition":
      case "ClassProperty":
        return parent.value === child ? stored(propertyName(parent)) : undefined;
      case "MarkupAttribute":
        return parent.name === undefined ? undefined : stored(parent.name);
      case "AssignmentExpression": {
        const left = unwrap(parent.left);
        if (parent.right !== child || left.type === "Identifier") return;
        return stored(left.type === "MemberExpression" ? propertyName(left) : undefined);
      }
      case "ExportSpecifier":
        return stored(parent.exported.name ?? parent.exported.value);
      case "ReturnStatement":
      case "ArrowFunctionExpression": {
        for (let j = i; j >= 0; j--) {
          if (!FUNCTIONS.has(parents[j].type)) continue;
          const name = functionName(parents[j], j - 1);
          return name === undefined ? lost() : given(() => void project.returns.add(name));
        }
        return;
      }
      case "ArrayExpression": {
        // The dependencies of an effect or a memo.
        const outer = parents[i - 1];
        const hook = outer?.type === "CallExpression" ? simpleName(outer.callee) : undefined;
        return hook !== undefined && /^(?:use[A-Z]|watch|on$)/.test(hook) ? undefined : lost();
      }
      case "MemberExpression":
        return /^(?:call|apply|bind)$/.test(propertyName(parent) ?? "") ? lost() : undefined;
      case "ExportDefaultDeclaration":
      case "SpreadElement":
      case "YieldExpression":
        return lost();
    }
  }

  // --- The walk ------------------------------------------------------------

  function mutate(node: Node, scope: Scope): void {
    let at = unwrap(node);
    while (at.type === "MemberExpression") at = unwrap(at.object);
    const binding = at.type === "Identifier" ? scope.find(at.name) : undefined;
    if (!binding || binding.mutated) return;
    binding.mutated = true;
    // `const copy = list; copy.push(x)` changes `list` too.
    if (binding.init) mutate(binding.init, binding.scope);
  }

  /** A list or a map given to a function may come back changed; one written `as const` cannot. */
  function mutateArguments(callee: Node, args: Node[], scope: Scope): void {
    const name = simpleName(callee);
    const owner = callee.type === "MemberExpression" ? simpleName(callee.object) : undefined;
    if (name === undefined || TRANSPARENT.has(name) || isTranslatorName(name, project)) return;
    if (owner !== undefined && READERS.has(owner)) return;
    for (const argument of args) {
      const init = argument.type === "Identifier" ? scope.find(argument.name)?.init : undefined;
      if (init?.type === "ArrayExpression" || init?.type === "ObjectExpression")
        mutate(argument, scope);
    }
  }

  function declare(
    pattern: Node | null | undefined,
    from: Omit<Binding, "path" | "writes" | "scope">,
    scope: Scope,
    initScope: Scope,
    path: Binding["path"] = [],
  ): void {
    if (!pattern) return;
    const next = (child: Node, step: Binding["path"][number]) =>
      declare(child, from, scope, initScope, [...path, step]);
    switch (pattern.type) {
      case "Identifier":
        scope.vars.set(pattern.name, { ...from, path, writes: [], scope: initScope });
        return;
      case "ObjectPattern":
      case "ObjectExpression": // Svelte's `let:x={{ y }}`
        for (const member of pattern.properties as Node[])
          if (member.type === "RestElement" || member.type === "SpreadElement")
            next(member.argument, null);
          else next(member.value, propertyName(member) ?? null);
        return;
      case "ArrayPattern":
        (pattern.elements as (Node | null)[]).forEach((element, i) => {
          if (element?.type === "RestElement") next(element.argument, null);
          else if (element) next(element, i);
        });
        return;
      case "AssignmentPattern":
        declare(pattern.left, { ...from, fallback: pattern.right }, scope, initScope, path);
        return;
      case "RestElement":
        next(pattern.argument, null);
        return;
      case "TSParameterProperty":
        declare(pattern.parameter, from, scope, initScope, path);
    }
  }

  /** The names a list of statements declares, before any of them is walked. */
  function hoist(statements: Node[], scope: Scope): void {
    for (const statement of statements) {
      const exported =
        statement.type === "ExportNamedDeclaration" ||
        statement.type === "ExportDefaultDeclaration";
      const node = exported ? statement.declaration : statement;
      if (!node) continue;
      if (node.type === "VariableDeclaration") {
        for (const { id, init } of node.declarations as Node[]) {
          // A second `var` of a name writes the first one, out of its block too.
          const again =
            node.kind === "var" && id.type === "Identifier" && scope.find(id.name) !== undefined;
          if (again) mutate(id, scope);
          declare(id, { init: init ?? undefined }, scope, scope);
          if (again) mutate(id, scope);
        }
      } else if (
        /^(?:FunctionDeclaration|ClassDeclaration|TSEnumDeclaration)$/.test(node.type) &&
        node.id
      ) {
        declare(node.id, { declared: node }, scope, scope);
      } else if (node.type === "ImportDeclaration" && node.importKind !== "type") {
        for (const specifier of node.specifiers as Node[]) {
          const name =
            specifier.type === "ImportSpecifier"
              ? (specifier.imported.name ?? specifier.imported.value)
              : specifier.type === "ImportDefaultSpecifier"
                ? "default"
                : "*";
          declare(
            specifier.local,
            { imported: { source: String(node.source.value), name, file } },
            scope,
            scope,
          );
        }
      }
    }
  }

  function functionName(node: Node, parent: number): string | undefined {
    if (node.id) return node.id.name;
    let at = parents[parent];
    // `memo((props) => …)`, `useCallback(() => …)`
    while (at && (WRAPPERS.has(at.type) || at.type === "CallExpression")) at = parents[--parent];
    if (at?.type === "VariableDeclarator") return at.id.name;
    if (at?.type === "MethodDefinition" && at.kind === "constructor") {
      for (let i = parent; i >= 0; i--)
        if (/^Class/.test(parents[i].type) && parents[i].id) return parents[i].id.name;
      return undefined;
    }
    if (at?.type === "AssignmentExpression") return simpleName(at.left);
    return at && at.key ? propertyName(at) : undefined;
  }

  const functions: FunctionInfo[] = [];

  function visitAll(nodes: (Node | null | undefined)[], scope: Scope): void {
    for (const node of nodes) if (node) visit(node, scope);
  }

  function visitBlock(statements: Node[], scope: Scope): void {
    const inner = new Scope(scope);
    hoist(statements, inner);
    visitAll(statements, inner);
  }

  /** The default values and computed keys inside a pattern. */
  function visitPattern(pattern: Node | null | undefined, scope: Scope): void {
    if (!pattern) return;
    if (pattern.type === "AssignmentPattern") {
      visitPattern(pattern.left, scope);
      visit(pattern.right, scope);
    } else if (pattern.type === "ObjectPattern")
      for (const member of pattern.properties as Node[]) {
        if (member.computed) visit(member.key, scope);
        visitPattern(member.value ?? member.argument, scope);
      }
    else if (pattern.type === "ArrayPattern")
      (pattern.elements as (Node | null)[]).forEach((element) => visitPattern(element, scope));
    else if (pattern.type === "RestElement") visitPattern(pattern.argument, scope);
    else if (pattern.type === "TSParameterProperty") visitPattern(pattern.parameter, scope);
    if (pattern.typeAnnotation) visit(pattern.typeAnnotation, scope);
  }

  function visitFunction(node: Node, scope: Scope): void {
    const inner = new Scope(scope);
    const info: FunctionInfo = {
      name: functionName(node, parents.length - 1),
      returns: [],
      over: pendingOver.get(node),
    };
    functionInfo.set(node, info);
    // What a rest parameter receives is not followed.
    if (info.name && !(node.params as Node[]).some((param) => param.type === "RestElement"))
      result.functions.add(info.name);
    (node.params as Node[]).forEach((param, index) =>
      declare(param, { param: { fn: node, index } }, inner, inner),
    );
    parents.push(node);
    functions.push(info);
    for (const param of node.params as Node[]) visitPattern(param, inner);
    if (node.body?.type === "BlockStatement") visitBlock(node.body.body, inner);
    else if (node.body) {
      info.returns.push({ node: node.body, scope: inner });
      visit(node.body, inner);
    }
    functions.pop();
    parents.pop();
  }

  function visitMarkup(
    name: Node,
    attributes: MarkupAttribute[],
    children: Node[],
    scope: Scope,
    line: number,
  ): void {
    const key = attributes.find((attribute) => attribute.name === "i18nKey")?.value;
    const ns = attributes.find((attribute) => attribute.name === "ns")?.value;
    const spread = attributes.some((attribute) => attribute.spread);
    reads.push(() => {
      const component = componentNamespaces(name, scope);
      const own = ns ? namespacesOf(ns, scope) : component ? component.namespaces : null;
      if (key) {
        if (own !== null) consume(key);
        const keys = strings(key, scope);
        read(keys, own, line);
        if (spread && !ns && own !== null) read(keys, null, line, "text");
      } else if (component && spread) read([ANY], ns ? own : null, line);
    });
    if (name.type === "MemberExpression") visit(name, scope);
    // Solid: `<For each={tabs}>{(tab) => …}</For>`.
    const list = attributes.find((attribute) => attribute.name === "each")?.value;
    if (list && /^(?:For|Index)$/.test(name.name))
      for (const child of children) {
        const fn = unwrap(child.type === "JSXExpressionContainer" ? child.expression : child);
        if (FUNCTIONS.has(fn.type)) pendingOver.set(fn, { node: list, scope });
      }
    for (const attribute of attributes)
      if (attribute.value) {
        parents.push({ type: "MarkupAttribute", name: attribute.name });
        visit(attribute.value, scope);
        parents.pop();
      }
    visitAll(children, scope);
  }

  const jsxName = (node: Node): Node =>
    node.type === "JSXMemberExpression"
      ? {
          type: "MemberExpression",
          object: jsxName(node.object),
          property: { type: "Identifier", name: node.property.name },
          computed: false,
          loc: node.loc,
        }
      : { type: "Identifier", name: node.name?.name ?? node.name, loc: node.loc };

  function visitJsx(node: Node, scope: Scope): void {
    const attributes = (node.openingElement.attributes as Node[]).map(
      (attribute): MarkupAttribute => {
        if (attribute.type === "JSXSpreadAttribute")
          return { spread: true, value: attribute.argument };
        const { value } = attribute;
        return {
          name: typeof attribute.name.name === "string" ? attribute.name.name : undefined,
          value: value?.type === "JSXExpressionContainer" ? value.expression : (value ?? undefined),
        };
      },
    );
    visitMarkup(
      jsxName(node.openingElement.name),
      attributes,
      node.children,
      scope,
      source.line(node),
    );
  }

  /** Whether a name may be a translator: the full answer needs the whole file. */
  function mayTranslate(name: string, scope: Scope): boolean {
    if (isTranslatorName(name, project)) return true;
    const binding = scope.find(name);
    if (!binding || binding.declared) return false;
    const last = binding.path[binding.path.length - 1];
    if (typeof last === "string" && isTranslatorName(last, project)) return true;
    if (binding.param || binding.imported || binding.writes.length > 0) return true;
    const init = binding.init && binding.path.length === 0 ? unwrap(binding.init) : undefined;
    return init !== undefined && /^(?:Member|Call)Expression$|^Identifier$/.test(init.type);
  }

  function visitText(node: Node, scope: Scope): void {
    texts.push(() => {
      if (consumed.has(node)) return;
      for (const pattern of strings(node, scope)) {
        if (!pattern.includes(ANY)) {
          if (project.isKey(pattern)) literal(pattern, source.line(node));
          continue;
        }
        const head = pattern.slice(0, pattern.indexOf(ANY));
        const tail = pattern.slice(pattern.lastIndexOf(ANY) + 1);
        // `${name}s` or `${a}-${b}` would put every key in doubt and says nothing.
        if (/[\p{L}\p{N}]{2}/u.test(head) || /^[._:/-][\p{L}\p{N}]{2}/u.test(tail))
          if (project.matches(pattern)) read([pattern], null, source.line(node), "text");
      }
    });
  }

  /** `en.nav.home` of an imported JSON catalog. */
  function visitCatalogPath(node: Node, scope: Scope): void {
    const path: string[] = [];
    let at = node;
    for (; at.type === "MemberExpression"; at = unwrap(at.object)) {
      const name = propertyName(at);
      if (name === undefined) return;
      path.unshift(name);
    }
    const from = at.type === "Identifier" ? scope.find(at.name)?.imported?.source : undefined;
    if (from?.endsWith(".json") && project.isKey(path.join(".")))
      literal(path.join("."), source.line(node));
  }

  function literal(text: string, line: number): void {
    const known = result.literals.get(text);
    if (known === undefined || line < known) result.literals.set(text, line);
  }

  function visit(node: Node, scope: Scope): void {
    switch (node.type) {
      case "Literal":
        if (typeof node.value === "string" && project.isKey(node.value)) {
          const line = source.line(node);
          texts.push(() => {
            if (!consumed.has(node)) literal(node.value, line);
          });
        }
        return;
      case "Identifier":
        if (mayTranslate(node.name, scope)) visitEscape(node, scope);
        return;
      case "ImportDeclaration":
      case "ExportAllDeclaration":
      case "BreakStatement":
      case "ContinueStatement":
      case "MetaProperty":
        if (node.type === "ExportAllDeclaration") module.stars.push(String(node.source.value));
        return;
      case "FunctionDeclaration":
      case "FunctionExpression":
      case "ArrowFunctionExpression":
        visitFunction(node, scope);
        return;
      case "JSXElement":
        visitJsx(node, scope);
        return;
      case "Markup":
        visitMarkup(node.name, node.attributes, node.children, scope, source.line(node));
        return;
      case "Each": {
        visit(node.expression, scope);
        const inner = new Scope(scope);
        declare(node.pattern, { each: node.expression }, inner, scope);
        for (const other of node.others) declare(other, {}, inner, scope);
        visitBlock(node.body, inner);
        return;
      }
      case "BlockStatement":
      case "StaticBlock":
      case "TSModuleBlock":
        visitBlock(node.body, scope);
        return;
    }

    parents.push(node);
    visitChildren(node, scope);
    parents.pop();
  }

  function visitChildren(node: Node, scope: Scope): void {
    switch (node.type) {
      case "VariableDeclarator": {
        visitPattern(node.id, scope);
        if (node.init) visit(node.init, scope);
        const init = node.init ? unwrap(node.init) : undefined;
        if (
          init?.type === "CallExpression" &&
          simpleName(init.callee) === "createGetI18n" &&
          node.id.type === "Identifier"
        )
          project.getters.add(node.id.name);
        return;
      }
      case "ExportNamedDeclaration":
        if (node.declaration) visit(node.declaration, scope);
        // A prop of a Svelte component: its initializer is only the default.
        if (node.declaration?.kind === "let")
          for (const { id } of node.declaration.declarations as Node[]) mutatePattern(id, scope);
        for (const specifier of (node.specifiers ?? []) as Node[]) {
          if (specifier.type !== "ExportSpecifier") continue;
          const local = specifier.local.name ?? specifier.local.value;
          const exported = specifier.exported.name ?? specifier.exported.value;
          if (node.source)
            module.named.set(exported, {
              scope,
              path: [],
              writes: [],
              imported: { source: String(node.source.value), name: local, file },
            });
          else {
            const binding = scope.find(local);
            if (binding) module.named.set(exported, binding);
            parents.push(specifier);
            visit(specifier.local, scope);
            parents.pop();
          }
        }
        return;
      case "ExportDefaultDeclaration":
        module.named.set("default", {
          scope,
          path: [],
          writes: [],
          ...(node.declaration.type === "FunctionDeclaration"
            ? { declared: node.declaration }
            : { init: node.declaration }),
        });
        visit(node.declaration, scope);
        return;
      case "AssignmentExpression": {
        const left = unwrap(node.left);
        if (left.type === "Identifier") {
          const binding = scope.find(left.name);
          if (!binding) {
            /* a global */
          } else if (/^(?:=|\|\|=|&&=|\?\?=)$/.test(node.operator))
            binding.writes.push({ node: node.right, scope });
          else binding.mutated = true;
        } else if (left.type === "MemberExpression") {
          mutate(left, scope);
          visit(left, scope);
        } else {
          mutatePattern(left, scope);
          visitPattern(left, scope);
        }
        visit(node.right, scope);
        return;
      }
      case "UpdateExpression":
        mutate(node.argument, scope);
        visit(node.argument, scope);
        return;
      case "UnaryExpression":
        if (node.operator === "delete") mutate(node.argument, scope);
        visit(node.argument, scope);
        return;
      case "ForOfStatement":
      case "ForInStatement": {
        const inner = new Scope(scope);
        visit(node.right, scope);
        if (node.left.type === "VariableDeclaration")
          declare(
            node.left.declarations[0].id,
            node.type === "ForOfStatement" ? { each: node.right } : {},
            inner,
            scope,
          );
        else mutatePattern(node.left, scope);
        visit(node.body, inner);
        return;
      }
      case "ForStatement": {
        const inner = new Scope(scope);
        if (node.init) hoist([node.init], inner);
        visitAll([node.init, node.test, node.update, node.body], inner);
        return;
      }
      case "SwitchStatement": {
        visit(node.discriminant, scope);
        const cases = node.cases as Node[];
        const inner = new Scope(scope);
        hoist(
          cases.flatMap((one) => one.consequent),
          inner,
        );
        for (const one of cases) visitAll([one.test, ...one.consequent], inner);
        return;
      }
      case "CatchClause": {
        const inner = new Scope(scope);
        declare(node.param, {}, inner, inner);
        visit(node.body, inner);
        return;
      }
      case "LabeledStatement":
        visit(node.body, scope);
        return;
      case "ReturnStatement": {
        if (node.argument) {
          functions[functions.length - 1]?.returns.push({ node: node.argument, scope });
          visit(node.argument, scope);
        }
        return;
      }
      case "MemberExpression": {
        const name = propertyName(node);
        if (name !== undefined && isTranslatorName(name, project)) {
          parents.pop();
          visitEscape(node, scope);
          parents.push(node);
        }
        visitCatalogPath(node, scope);
        visit(node.object, scope);
        if (node.computed) visit(node.property, scope);
        return;
      }
      case "Property":
      case "MethodDefinition":
      case "PropertyDefinition":
        if (node.computed || node.key.type === "Literal") visit(node.key, scope);
        if (node.value) visit(node.value, scope);
        if (node.type === "Property" && propertyName(node) === "i18nKey")
          visitKeyProperty(node, scope);
        visitAll((node.decorators ?? []) as Node[], scope);
        return;
      case "TSEnumDeclaration":
        for (const member of (node.members ?? node.body?.members ?? []) as Node[])
          if (member.initializer) visit(member.initializer, scope);
        return;
      case "CallExpression":
      case "NewExpression":
        if (node.type === "CallExpression") visitCall(node, scope);
        break;
      case "TemplateLiteral":
        visitText(node, scope);
        break;
      case "BinaryExpression":
        if (node.operator === "+") {
          const outer = parents[parents.length - 2];
          if (!(outer?.type === "BinaryExpression" && outer.operator === "+"))
            visitText(node, scope);
        }
        break;
    }
    for (const key of Object.keys(node)) {
      const value = node[key];
      if (value === null || typeof value !== "object" || key === "loc" || key === "range") continue;
      if (Array.isArray(value)) {
        for (const item of value) if (typeof item?.type === "string") visit(item, scope);
      } else if (typeof value.type === "string") visit(value, scope);
    }
  }

  function mutatePattern(pattern: Node, scope: Scope): void {
    const names = new Scope();
    declare(pattern, {}, names, names);
    for (const name of names.vars.keys()) {
      const binding = scope.find(name);
      if (binding) binding.mutated = true;
    }
  }

  /** `h(T, { i18nKey: "a", ns: "b" })`, or props prepared for `<T>`. */
  function visitKeyProperty(node: Node, scope: Scope): void {
    const object = parents[parents.length - 2];
    const line = source.line(node);
    reads.push(() => {
      const ns = (object.properties as Node[]).find((member) => propertyName(member) === "ns");
      readWith(node.value, undefined, ns ? namespacesOf(ns.value, scope) : null, scope, line);
    });
  }

  hoist(source.body, root);
  visitAll(source.body, root);
  for (const judge of reads) judge();
  for (const judge of texts) judge();

  for (const statement of source.body) {
    const declaration = statement.type === "ExportNamedDeclaration" && statement.declaration;
    if (!declaration) continue;
    const names = new Scope();
    hoist([declaration], names);
    for (const name of names.vars.keys()) {
      module.named.set(name, root.vars.get(name)!);
      // Other files import it under this name.
      if (translator({ type: "Identifier", name }, root)?.sure) project.names.add(name);
    }
  }
  // Only a module that writes keys can answer a lookup: the others are not kept in memory.
  const keyed = result.literals.size > 0 || result.uses.some((use) => use.kind === "text");
  if (module.stars.length > 0 || [...module.named.values()].some((b) => keyed || b.imported))
    result.exports = module;
  return result;
}
