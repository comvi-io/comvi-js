import { dirname, resolve, sep } from "node:path";
import { DEFAULT_NAMESPACE } from "../defaults";
import { camelize, type Node, type ParsedSource } from "./SourceParser";

/** Stands for any text in a pattern: no key holds a NUL. */
export const ANY = "\0";

/** Whether a pattern tells keys apart: `*.*` does not. */
export const saysSomething = (pattern: string) =>
  !pattern.includes(ANY) || /[\p{L}\p{N}]/u.test(pattern);

/** All the namespaces of the lists; one that is not known (`null`) makes them any. */
export const allOf = (lists: (string[] | null)[]): string[] | null =>
  lists.includes(null) ? null : [...new Set((lists as string[][]).flat())];

/**
 * How the keys of a file are found. Two rules decide what is never called unused, and neither
 * depends on following values:
 *
 * 1. Text. A key written anywhere in the code, or one that a template or a sum with a known part
 *    may produce, is in doubt, whatever the text is for.
 * 2. Translators. A value of the Comvi API is followed through a short list of forms
 *    (`isUnderstood`). Any other use of it puts the keys it reads in doubt.
 *
 * Following values (`values`) only says more about a key that is not in the text at its call:
 * what it cannot tell is `ANY`.
 */
export interface KeyUse {
  /** A key, with `ANY` where the code decides at run time. */
  pattern: string;
  /** `null`: any namespace. */
  namespaces: string[] | null;
  line: number;
  /** `lost`: a translator went where its calls are not seen. */
  kind: "read" | "text" | "lost";
}

/**
 * What a file exports, by name: a translator, or `null` for anything else. `*` stands for the
 * translators of another module it passes on.
 */
export type Exports = Map<string, Translator | null>;

export interface FileUses {
  uses: KeyUse[];
  exports: Exports;
  /** The `ns` of the options objects no understood call takes. */
  looseNamespaces: (string[] | null)[];
}

/** The keys of the catalog, to leave out texts that are none of them. */
export interface KnownKeys {
  matches(pattern: string): boolean;
}

/** A value of the Comvi API, or one that leads to it. */
export interface Translator {
  /**
   * `result`: what `useI18n()` returns. `call`: a function that gives a translator (`useI18n`,
   * `i18n.ns`, a function of the app). `module`: `import * as`. `catalog`: an imported JSON file.
   * `mixed`: one of several of these.
   */
  kind: "t" | "has" | "T" | "result" | "instance" | "call" | "module" | "catalog" | "mixed";
  /** What it reads without an `ns` of the call, `null`: any namespace. `catalog`: its own. */
  namespaces: string[] | null;
  /** The `<T>` of a `useI18n()`: it ignores an `ns` attribute. */
  bound?: boolean;
  /** Known by its name alone (a parameter `t`): where it came from, its use was judged. */
  weak?: boolean;
  /** `call`: the API function, or what a function of the app returns. */
  api?: string;
  gives?: Translator;
  /** `module`: its source. `catalog`: the path inside it. */
  path?: string;
}

const own = [DEFAULT_NAMESPACE];
const instance: Translator = { kind: "instance", namespaces: own };
const CALLS = new Set(["useI18n", "useTranslation", "createI18n", "createGetI18n", "getI18n"]);
const COMVI = /^(?:@comvi\/|#imports$|#components$)/;
/** An import of a file of the app, by path or alias, rather than of a package. */
const APP_FILE = /^(?:\.|#|~|@\/|\$|src\/)/;

/** What `@comvi/*` exports under `name`. */
function apiOf(name: string): Translator | undefined {
  if (CALLS.has(name)) return { kind: "call", namespaces: own, api: name };
  return name === "T" ? { kind: "T", namespaces: own } : undefined;
}

/** What a name nothing declares, or a property of an unknown object, is taken for. */
function byName(name: string | undefined): Translator | undefined {
  if (name === "i18n" || name === "$i18n") return instance;
  if (name === "$t") return { kind: "t", namespaces: own };
  return name === "t" ? { kind: "t", namespaces: null, weak: true } : undefined;
}

function anywhere(from: Translator): Translator {
  return { ...from, namespaces: null, ...(from.gives ? { gives: anywhere(from.gives) } : {}) };
}

/** One of the two. */
export function either(a?: Translator, b?: Translator): Translator | undefined {
  if (!a || !b) return a ?? b;
  if (JSON.stringify(a) === JSON.stringify(b)) return a;
  // A bound `<T>` ignores the `ns` the other one obeys.
  const isSame = a.kind === b.kind && a.path === b.path && a.api === b.api && !a.bound === !b.bound;
  if (!isSame) return { kind: "mixed", namespaces: null };
  return {
    ...a,
    namespaces: allOf([a.namespaces, b.namespaces])?.sort() ?? null,
    weak: a.weak && b.weak,
    gives: either(a.gives, b.gives),
  };
}

/** What the files of the app export, by name, and the translation files they import. */
export class AppExports {
  /** What each file exports under a name. */
  private readonly found = new Map<string, Map<string, Translator | null>>();
  /** The modules that export a translator, by path. */
  private readonly translating = new Set<string>();

  constructor(
    /** The namespace of each translation file, by its absolute path. */
    private readonly catalogs: ReadonlyMap<string, string>,
  ) {}

  private static moduleOf(path: string): string {
    return path
      .split(sep)
      .join("/")
      .replace(/\?.*$/, "")
      .replace(/(?:\.svelte)?\.(?:[cm]?[jt]sx?|vue|svelte)$/, "")
      .replace(/\/index$/, "");
  }

  private static pathOf(source: string, importer: string): string {
    return source.startsWith(".") ? resolve(dirname(importer), source) : source;
  }

  /** The name of a default export: that of its file, which is what Nuxt imports it by. */
  static defaultOf(path: string): string {
    const file = AppExports.moduleOf(path).split("/").pop()!;
    return `default ${camelize(file.replace(/^\W+/, ""))}`;
  }

  /** Adds the exports of a file. Returns the names other files may now read otherwise. */
  add(exports: Exports, file: string): string[] {
    const changed: string[] = [];
    const module = AppExports.moduleOf(file);
    if ([...exports.values()].some(Boolean) && !this.translating.has(module)) {
      this.translating.add(module);
      changed.push("*");
    }
    for (const [name, translator] of exports) {
      const files = this.found.get(name) ?? new Map<string, Translator | null>();
      this.found.set(name, files);
      const known = files.get(file);
      // Only ever added to, so that reading the files again comes to an end.
      const next = either(known ?? undefined, translator ?? undefined) ?? null;
      files.set(file, next);
      const matters = next ?? this.unionOf(name) ?? apiOf(name) ?? byName(name);
      if (matters && JSON.stringify(known) !== JSON.stringify(next)) changed.push(name);
    }
    return changed;
  }

  /** Whether a file with this text may read what `name`, returned by `add`, stands for. */
  static isRead(name: string, text: string): boolean {
    if (name === "*") return /\*\s*(?:as|from)\b|\b(?:import|require)\s*\(/.test(text);
    const file = name.replace(/^default /, "");
    if (text.includes(file)) return true;
    // A default import has a name of its own.
    return file !== name && /\bdefault\b|\bimport\s+[\w$]/.test(text);
  }

  private unionOf(name: string): Translator | undefined {
    return [...(this.found.get(name)?.values() ?? [])].reduce<Translator | undefined>(
      (all, one) => either(all, one ?? undefined),
      undefined,
    );
  }

  /** Whether the module exports a translator. */
  isTranslating(source: string, importer: string): boolean {
    const module = AppExports.moduleOf(AppExports.pathOf(source, importer));
    if (source.startsWith(".")) return this.translating.has(module);
    // Behind an alias the start of the path is not known, of a package only its name is.
    const end = APP_FILE.test(source)
      ? module.replace(/^[^/]*/, "")
      : `/${module.split("/").pop()}`;
    return [...this.translating].some((path) => `${path}/`.includes(`${end}/`));
  }

  /** `null`: the app exports the name, and it is no translator. `undefined`: nothing is known. */
  get(source: string, name: string, importer: string): Translator | null | undefined {
    const path = AppExports.pathOf(source, importer);
    const key = name === "default" ? AppExports.defaultOf(path) : name;
    const files = this.found.get(key);
    if (!files) return undefined;
    if (source.startsWith("."))
      for (const [file, translator] of files)
        if (AppExports.moduleOf(file) === AppExports.moduleOf(path)) return translator;
    // Behind an alias or an `export *`: any file that exports the name may be the one.
    const translator = this.unionOf(key);
    if (!translator) return APP_FILE.test(source) ? null : undefined;
    const isSure = APP_FILE.test(source) && ![...files.values()].includes(null);
    return isSure ? translator : anywhere(translator);
  }

  /**
   * What a name is that no file declares or imports: a part of the Comvi API, or an export of the
   * app that a framework imports by itself.
   */
  undeclared(name: string): Translator | undefined {
    const api = apiOf(name) ?? byName(name);
    const [own, file] = [name, `default ${name}`].map((key) => this.get("#imports", key, ""));
    const found = [own, file].reduce<Translator | undefined>(
      (all, one) => either(all, one ?? undefined),
      api,
    );
    return found && api && own === null ? anywhere(found) : found;
  }

  /** The names in the app that lead to a translator and do not say so. */
  names(): string[] {
    return [...this.found.keys()]
      .filter((name) => {
        const kind = this.unionOf(name)?.kind;
        return kind && kind !== "catalog" && kind !== "module" && !apiOf(name) && !byName(name);
      })
      .map((name) => name.replace(/^default /, ""));
  }

  /** The namespaces an imported JSON file may be the catalog of; `undefined` when it is none. */
  catalogOf(source: string, importer: string): string[] | undefined {
    const path = source.replace(/\?.*$/, "");
    // An alias hides the start of the path, up to the last `..` in it.
    const end = path.replace(/^(?:.*\/\.\.(?=\/)|[^/]*)/, "");
    const isFile = path.startsWith(".")
      ? (file: string) => file === resolve(dirname(importer), path)
      : (file: string) => file.split(sep).join("/").endsWith(end);
    const found = [...this.catalogs].filter(([file]) => isFile(file)).map(([, name]) => name);
    return found.length > 0 ? [...new Set(found)] : undefined;
  }
}

/** Where the value of a name comes from. */
interface Source {
  init?: Node;
  import?: { source: string; name: string };
  /** From that value to the name: a property, `null` for one that is not known. */
  path: (string | null)[];
}

interface Binding {
  name: string;
  sources: Source[];
  /** A `const` with this one value. */
  constant: boolean;
}

class Scope {
  readonly vars = new Map<string, Binding>();
  constructor(
    readonly parent?: Scope,
    /** Where a `var` goes. */
    readonly isFunction = false,
  ) {}
  find(name: string): Binding | undefined {
    return this.vars.get(name) ?? this.parent?.find(name);
  }
}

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
const BLOCKS = new Set(["BlockStatement", "StaticBlock", "SwitchStatement", "TSModuleBlock"]);
const TYPE_FIELDS = new Set([
  "typeAnnotation",
  "typeParameters",
  "typeArguments",
  "returnType",
  "superTypeParameters",
  "superTypeArguments",
  "implements",
]);
/** Fields of a node that lead to no child: what `walk` adds to it among them. */
const NO_CHILD = new Set([
  "type",
  "loc",
  "start",
  "end",
  "range",
  "extra",
  "$up",
  "$in",
  "leadingComments",
  "trailingComments",
  "innerComments",
]);
const MAX_VALUES = 1000;

/** Values `values()` tells apart from an expression. */
const UNKNOWN: Node = { type: "Unknown" };
/** `undefined`, `null`, `false`, or `""`: no key, and no namespace either. */
const NOTHING: Node = { type: "Nothing" };

const unwrap = (node: Node): Node => {
  let at = node;
  while (WRAPPERS.has(at.type)) at = at.expression ?? at.argument;
  return at;
};

const isText = (node: Node): boolean => node.type === "Literal" && typeof node.value === "string";
const isSum = (node: Node): boolean => node.type === "BinaryExpression" && node.operator === "+";
const isContainer = (node: Node): boolean =>
  node.type === "ObjectExpression" || node.type === "ArrayExpression";

/** The written name of a property, `undefined` when it is computed. */
function propertyName(node: Node): string | undefined {
  const key = node.type === "MemberExpression" ? node.property : node.key;
  if (!key) return undefined;
  if (!node.computed && key.type === "Identifier") return key.name;
  return key.type === "Literal" && typeof key.value !== "object" ? String(key.value) : undefined;
}

/** The texts and the expressions a template or a sum puts together. */
function partsOf(node: Node): (string | Node)[] {
  const at = unwrap(node);
  if (isText(at)) return [at.value];
  if (at.type === "TemplateLiteral" || at.type === "TSTemplateLiteralType")
    return (at.quasis as Node[]).flatMap(({ value }, i) => {
      const expression = (at.expressions ?? at.types)[i];
      const text: string = value.cooked ?? value.raw;
      return expression ? [text, ...partsOf(expression)] : [text];
    });
  return isSum(at) ? operandsOf(at).flatMap(partsOf) : [at];
}

/** `a + b + c`, however long: generated code has sums of thousands. */
function operandsOf(sum: Node): Node[] {
  const operands: Node[] = [];
  let at = sum;
  for (; isSum(at); at = unwrap(at.left)) operands.unshift(at.right);
  return [at, ...operands];
}

const collapse = (text: string) => text.replace(/\0{2,}/g, ANY);

export function collectKeyUses(
  source: ParsedSource,
  keys: KnownKeys,
  app: AppExports,
  file: string,
): FileUses {
  const result: FileUses = { uses: [], exports: new Map(), looseNamespaces: [] };
  /** Expressions that may be a translator. */
  const candidates: Node[] = [];
  const elements: Node[] = [];
  const options: Node[] = [];
  const optionsRead = new Set<Node>();
  /** `params.ns = "shop"`. */
  const writes: { member: Node; value: Node }[] = [];
  /** Done once the file is walked, as a name may be used before it is declared: first … */
  const later: (() => void)[] = [];
  /** … what completes the bindings, then what reads them. */
  const last: (() => void)[] = [];

  const read = (patterns: string[], namespaces: string[] | null, at: Node, lost = false) => {
    for (const pattern of patterns)
      result.uses.push({
        pattern,
        namespaces,
        line: source.line(at),
        kind: lost ? "lost" : "read",
      });
  };

  // --- Rule 1: text ---------------------------------------------------------

  function text(pattern: string, at: Node): void {
    if (saysSomething(pattern) && keys.matches(pattern))
      result.uses.push({ pattern, namespaces: null, line: source.line(at), kind: "text" });
  }

  const textOf = (node: Node) =>
    collapse(
      partsOf(node)
        .map((part) => (typeof part === "string" ? part : ANY))
        .join(""),
    );

  /** The text of a template or a sum, also with the constants of the file in it. */
  function joinedText(node: Node, start = ""): void {
    const written = collapse(start + textOf(node));
    text(written, node);
    last.push(() => {
      for (const found of combined(node))
        if (collapse(start + found) !== written) text(collapse(start + found), node);
    });
  }

  // --- The walk -------------------------------------------------------------

  function declare(name: string, from: Source, scope: Scope, constant: boolean): void {
    const binding = scope.vars.get(name);
    if (!binding) scope.vars.set(name, { name, sources: [from], constant });
    else {
      binding.sources.push(from);
      binding.constant = false;
    }
  }

  /** Declares the names of a pattern and walks the code inside it. */
  function bind(pattern: Node, from: Source, scope: Scope, up: Node, constant = true): void {
    pattern.$up = up;
    pattern.$in = scope;
    const next = (child: Node | null, step: string | null, plain = constant) =>
      child && bind(child, { ...from, path: [...from.path, step] }, scope, pattern, plain);
    if (pattern.typeAnnotation) walk(pattern.typeAnnotation, scope, pattern, true);
    switch (pattern.type) {
      case "Identifier":
        declare(pattern.name, from, scope, constant);
        return;
      case "AssignmentPattern":
        walk(pattern.right, scope, pattern);
        bind(pattern.left, from, scope, pattern, false);
        return;
      case "ObjectPattern":
        for (const member of pattern.properties as Node[]) {
          if (member.type === "RestElement") {
            // The rest of a result is read like the result.
            bind(member.argument, from, scope, pattern, false);
            continue;
          }
          if (member.computed) walk(member.key, scope, pattern);
          next(member.value, propertyName(member) ?? null);
        }
        return;
      case "ArrayPattern":
        for (const element of pattern.elements as (Node | null)[]) next(element, null, false);
        return;
      case "RestElement":
        next(pattern.argument, null, false);
        return;
      case "TSParameterProperty":
        bind(pattern.parameter, from, scope, pattern, false);
        return;
      default:
        walk(pattern, scope, up);
    }
  }

  /** The names a pattern writes: their values are not followed. */
  function write(target: Node, scope: Scope, up: Node, init?: Node): void {
    const at = unwrap(target);
    if (at.type !== "Identifier") {
      if (at.type !== "ObjectPattern" && at.type !== "ArrayPattern") return walk(at, scope, up);
      at.$up = up;
      at.$in = scope;
      for (const part of (at.properties ?? at.elements) as (Node | null)[]) {
        const value = part && (part.value ?? part.argument ?? part);
        if (!value) continue;
        if (part.computed && part.key) walk(part.key, scope, at);
        if (value.type === "AssignmentPattern") walk(value.right, scope, at);
        write(value.type === "AssignmentPattern" ? value.left : value, scope, at);
      }
      return;
    }
    later.push(() => {
      if (init) scope.find(at.name)?.sources.push({ init, path: [] });
    });
  }

  function walkAll(nodes: (Node | null | undefined)[], scope: Scope, up: Node): void {
    for (const node of nodes) if (node) walk(node, scope, up);
  }

  function walkFields(node: Node, scope: Scope, types: boolean): void {
    for (const field of Object.keys(node)) {
      if (NO_CHILD.has(field)) continue;
      const value = node[field];
      const inTypes = types || TYPE_FIELDS.has(field);
      for (const child of Array.isArray(value) ? value : [value])
        if (child && typeof child.type === "string") walk(child, scope, node, inTypes);
    }
  }

  function walkFunction(node: Node, scope: Scope): void {
    const inner = new Scope(scope, true);
    if (node.id) {
      const from = { init: node, path: [] };
      declare(node.id.name, from, node.type === "FunctionDeclaration" ? scope : inner, true);
    }
    node.$returns = [];
    candidates.push(node);
    for (const param of node.params as Node[]) bind(param, { path: [] }, inner, node);
    if (node.returnType) walk(node.returnType, scope, node, true);
    if (!node.body) return; // An overload, an abstract method.
    if (node.body.type !== "BlockStatement") node.$returns.push(node.body);
    walk(node.body, inner, node);
  }

  function walk(node: Node, scope: Scope, up: Node, types = false): void {
    node.$up = up;
    node.$in = scope;
    if (types) {
      if (isText(node)) text(node.value, node);
      if (node.type === "TemplateLiteral" || node.type === "TSTemplateLiteralType")
        text(textOf(node), node);
      return walkFields(node, scope, true);
    }
    if (FUNCTIONS.has(node.type)) return walkFunction(node, scope);
    if (BLOCKS.has(node.type)) return walkFields(node, new Scope(scope), false);
    switch (node.type) {
      case "Literal":
        if (isText(node)) text(node.value, node);
        return;
      case "Identifier":
        candidates.push(node);
        return;
      case "TemplateLiteral":
        joinedText(node);
        return walkAll(node.expressions, scope, node);
      case "BinaryExpression":
        if (!isSum(node)) break;
        joinedText(node);
        return walkAll(operandsOf(node), scope, node);
      case "AssignmentExpression":
        if (node.operator === "+=") joinedText(node.right, ANY);
        if (unwrap(node.left).type === "MemberExpression")
          writes.push({ member: unwrap(node.left), value: node.right });
        write(node.left, scope, node, node.operator === "+=" ? undefined : node.right);
        return walk(node.right, scope, node);
      case "VariableDeclaration": {
        let target = scope;
        if (node.kind === "var") while (!target.isFunction && target.parent) target = target.parent;
        for (const declarator of node.declarations as Node[]) {
          declarator.$up = node;
          declarator.$in = scope;
          const from = { init: declarator.init ?? undefined, path: [] };
          bind(declarator.id, from, target, declarator, node.kind === "const");
          if (declarator.init) walk(declarator.init, scope, declarator);
        }
        return;
      }
      case "ClassDeclaration":
      case "ClassExpression":
        if (node.id) declare(node.id.name, { path: [] }, scope, false);
        walkAll([...(node.decorators ?? []), node.superClass], scope, node);
        return walk(node.body, scope, node);
      case "TSEnumDeclaration":
        declare(node.id.name, { path: [] }, scope, false);
        for (const member of (node.members ?? node.body?.members ?? []) as Node[])
          if (member.initializer) walk(member.initializer, scope, node);
        return;
      case "ForStatement":
        return walkFields(node, new Scope(scope), false);
      case "ForOfStatement":
      case "ForInStatement": {
        const inner = new Scope(scope);
        walk(node.right, scope, node);
        if (node.left.type === "VariableDeclaration") {
          bind(node.left.declarations[0].id, { path: [] }, inner, node, false);
        } else write(node.left, scope, node);
        return walk(node.body, inner, node);
      }
      case "Each": {
        const inner = new Scope(scope);
        walk(node.expression, scope, node);
        for (const name of node.names as Node[]) bind(name, { path: [] }, inner, node);
        return walkAll(node.body, inner, node);
      }
      case "CatchClause": {
        const inner = new Scope(scope);
        if (node.param) bind(node.param, { path: [] }, inner, node);
        return walk(node.body, inner, node);
      }
      case "MemberExpression":
        candidates.push(node);
        walk(node.object, scope, node);
        if (node.computed) walk(node.property, scope, node);
        return;
      case "Property":
      case "PropertyDefinition":
      case "AccessorProperty":
      case "MethodDefinition":
        walkAll(node.decorators ?? [], scope, node);
        if (node.computed || isText(node.key)) walk(node.key, scope, node);
        if (node.typeAnnotation) walk(node.typeAnnotation, scope, node, true);
        if (!node.value) return;
        // The props of a `<T>` before it is one: `h(T, { i18nKey })`.
        if (propertyName(node) === "i18nKey" && node.type === "Property")
          last.push(() => read(strings(node.value), null, node));
        return walk(node.value, scope, node);
      case "ObjectExpression":
        options.push(node);
        break;
      case "CallExpression":
      case "NewExpression":
      case "ImportExpression":
        candidates.push(node);
        break;
      case "ReturnStatement": {
        let fn = up;
        while (fn.$up && !FUNCTIONS.has(fn.type)) fn = fn.$up;
        if (node.argument) fn.$returns?.push(node.argument);
        break;
      }
      case "ImportDeclaration":
        if (node.importKind === "type") return;
        for (const { type, local, imported } of node.specifiers as Node[]) {
          const name =
            type === "ImportSpecifier"
              ? (imported.name ?? imported.value)
              : type === "ImportDefaultSpecifier"
                ? "default"
                : "*";
          const from = { import: { source: String(node.source.value), name }, path: [] };
          declare(local.name, from, scope, true);
        }
        return;
      case "ExportAllDeclaration":
        if (node.exported) {
          const [name, from] = [node.exported.name ?? node.exported.value, node.source.value];
          last.push(() => result.exports.set(name, ofImport(from, "*", name) ?? null));
        } else if (COMVI.test(String(node.source.value)))
          for (const name of [...CALLS, "T"]) result.exports.set(name, apiOf(name)!);
        else
          last.push(() => {
            const path = String(node.source.value);
            if (app.isTranslating(path, file))
              result.exports.set("*", { kind: "module", namespaces: null, path });
          });
        return;
      case "ExportNamedDeclaration":
        return walkExport(node, scope);
      case "ExportDefaultDeclaration":
        walk(node.declaration, scope, node);
        last.push(() =>
          result.exports.set(AppExports.defaultOf(file), translator(node.declaration) ?? null),
        );
        return;
      case "JSXElement":
      case "JSXFragment":
        return walkElement(jsxElement(node), scope, up);
      case "Element":
        return walkElement(node, scope, up);
      case "Isolated":
        return walkAll(node.body, new Scope(undefined, true), node);
      default:
        if (!WRAPPERS.has(node.type) && /^TS(?!Export|ModuleD|ParameterP)/.test(node.type))
          return walkFields(node, scope, true);
    }
    walkFields(node, scope, false);
  }

  function walkExport(node: Node, scope: Scope): void {
    const nameOf = (id: Node): string => id.name ?? id.value;
    const save = (name: string, found: Translator | undefined) =>
      result.exports.set(name === "default" ? AppExports.defaultOf(file) : name, found ?? null);
    if (node.declaration) {
      const before = new Set(scope.vars.keys());
      walk(node.declaration, scope, node);
      for (const [name, binding] of scope.vars)
        if (!before.has(name)) last.push(() => save(name, ofBinding(binding)));
    }
    for (const { local, exported } of (node.specifiers ?? []) as Node[]) {
      if (!local) continue;
      if (node.source) {
        const from = String(node.source.value);
        last.push(() => save(nameOf(exported), ofImport(from, nameOf(local), nameOf(exported))));
        continue;
      }
      last.push(() => {
        const binding = scope.find(nameOf(local));
        if (binding) save(nameOf(exported), ofBinding(binding));
      });
    }
  }

  function jsxElement(node: Node): Node {
    const nameOf = (name: Node): Node | undefined => {
      if (name.type === "JSXMemberExpression")
        return {
          type: "MemberExpression",
          object: nameOf(name.object)!,
          property: { type: "Identifier", name: name.property.name },
          loc: name.loc,
        };
      if (name.type !== "JSXIdentifier") return undefined;
      return { type: "Identifier", name: name.name, loc: name.loc };
    };
    const inner = (child: Node | null): Node | undefined => {
      if (!child) return undefined;
      const at = child.type === "JSXExpressionContainer" ? child.expression : child;
      return at.type === "JSXEmptyExpression" || at.type === "JSXText" ? undefined : at;
    };
    const opening = node.openingElement;
    const name = opening && nameOf(opening.name);
    return {
      type: "Element",
      loc: node.loc,
      // `<div>` is no value; `<my.T>` is.
      name: name?.type === "Identifier" && /^[a-z]/.test(name.name) ? undefined : name,
      attributes: ((opening?.attributes ?? []) as Node[]).map((attribute) =>
        attribute.type === "JSXSpreadAttribute"
          ? { spread: true, value: attribute.argument }
          : {
              name: attribute.name.type === "JSXIdentifier" ? attribute.name.name : undefined,
              value: inner(attribute.value),
            },
      ),
      children: (node.children as Node[]).map((child) =>
        inner(child.type === "JSXSpreadChild" ? child.expression : child)!,
      ),
    };
  }

  function walkElement(element: Node, scope: Scope, up: Node): void {
    element.$up = up;
    element.$in = scope;
    elements.push(element);
    if (element.name) walk(element.name, scope, element);
    for (const attribute of element.attributes as Node[]) {
      attribute.type = "Attribute";
      attribute.$up = element;
      attribute.$in = scope;
      if (attribute.value) walk(attribute.value, scope, attribute);
    }
    walkAll(element.children, scope, element);
  }

  // --- Values: only what is plainly closed ------------------------------------

  const active = new Set<Binding | Node>();
  /** How often a cycle was cut short: what was found meanwhile may not be all. */
  let cuts = 0;

  /** Runs `find`, unless it is running for `at` already: a cycle has no answer. */
  function once<V>(at: Binding | Node, cycle: V, find: () => V): V {
    if (active.has(at)) {
      cuts++;
      return cycle;
    }
    active.add(at);
    try {
      return find();
    } finally {
      active.delete(at);
    }
  }

  /** The values an expression can have, `UNKNOWN` for one that is not plain in the code. */
  function values(node: Node | null | undefined): Node[] {
    if (!node) return [NOTHING];
    const at = unwrap(node);
    const found = once(at, [UNKNOWN], () => valuesOf(at));
    return found.length > MAX_VALUES ? [UNKNOWN] : found;
  }

  function valuesOf(node: Node): Node[] {
    switch (node.type) {
      case "Literal":
        return [node.value === null || node.value === false ? NOTHING : node];
      case "TemplateLiteral":
      case "ObjectExpression":
      case "ArrayExpression":
        return [node];
      case "BinaryExpression":
        return [isSum(node) ? node : UNKNOWN];
      case "ConditionalExpression":
        return [...values(node.consequent), ...values(node.alternate)];
      case "LogicalExpression":
        return [...(node.operator === "&&" ? [NOTHING] : values(node.left)), ...values(node.right)];
      case "Identifier": {
        const binding = node.$in?.find(node.name) as Binding | undefined;
        if (!binding) return [node.name === "undefined" ? NOTHING : UNKNOWN];
        const [{ init, path }] = binding.sources;
        if (!binding.constant || !init || path.length > 0) return [UNKNOWN];
        const found = values(init);
        // What is inside a list or an object may have changed.
        return found.some(isContainer) ? [UNKNOWN] : found;
      }
      default:
        return [UNKNOWN];
    }
  }

  /** The keys an expression can be, `ANY` for what is not known. */
  function strings(node: Node): string[] {
    const found = values(node).flatMap((value) => {
      if (value === NOTHING) return [];
      if (isText(value)) return [value.value as string];
      return value.type === "TemplateLiteral" || isSum(value) ? combined(value) : [ANY];
    });
    return [...new Set(found)];
  }

  function combined(node: Node): string[] {
    let found = [""];
    for (const part of partsOf(node)) {
      const texts =
        typeof part === "string"
          ? [part]
          : values(part).map((value) => (isText(value) ? (value.value as string) : ANY));
      found = found.flatMap((start) => texts.map((end) => start + end));
      if (found.length > MAX_VALUES) return [textOf(node)];
    }
    return found.map(collapse);
  }

  /** The namespaces `node` names; `fallback` for `undefined`. */
  function namespacesOf(node: Node | undefined, fallback: string[] | null): string[] | null {
    const found: (string[] | null)[] = values(node).flatMap((value) => {
      if (value === NOTHING) return [fallback];
      // `getI18n({ ns: ["shop", "admin"] })` binds `t` to the first.
      if (value.type === "ArrayExpression") return [namespacesOf(value.elements[0], fallback)];
      // A number is no name: `sizes[i] = 0`.
      if (value.type === "Literal" && !isText(value)) return [];
      if (!isText(value)) return [null];
      return [value.value ? [value.value] : fallback];
    });
    return allOf(found);
  }

  /** The namespaces of `{ ns }`, the options of a call. */
  function namespacesIn(node: Node | undefined, fallback: string[] | null): string[] | null {
    const found = values(node).map((value) => {
      if (value === NOTHING) return fallback;
      if (value.type !== "ObjectExpression") return null;
      optionsRead.add(value);
      let named: string[] | null | undefined;
      for (const member of value.properties as Node[]) {
        const name = member.type === "SpreadElement" ? undefined : propertyName(member);
        if (name === undefined) return null;
        if (name === "ns") named = namespacesOf(member.value, fallback);
      }
      return named === undefined ? fallback : named;
    });
    return allOf(found);
  }

  // --- Rule 2: translators ----------------------------------------------------

  const known = new Map<Node, Translator | undefined>();
  /** What was found inside a cycle: good for the question that led there, not for another. */
  const partial = new Map<Node, Translator | undefined>();

  function translator(node: Node | null | undefined): Translator | undefined {
    if (!node) return undefined;
    const at = unwrap(node);
    if (known.has(at)) return known.get(at);
    if (partial.has(at)) {
      cuts++;
      return partial.get(at);
    }
    const before = cuts;
    const found = once(at, undefined, () => translatorOf(at));
    if (active.size === 0) partial.clear();
    (cuts === before || active.size === 0 ? known : partial).set(at, found);
    return found;
  }

  function translatorOf(node: Node): Translator | undefined {
    if (FUNCTIONS.has(node.type)) {
      const gives = (node.$returns as Node[] | undefined)
        ?.map(translator)
        .reduce(either, undefined);
      // `() => import("./en.json")` is how a catalog gets to the instance.
      if (gives?.kind === "catalog") return undefined;
      return gives && { kind: "call", namespaces: gives.namespaces, weak: gives.weak, gives };
    }
    switch (node.type) {
      case "Identifier": {
        const binding = node.$in?.find(node.name) as Binding | undefined;
        return binding ? ofBinding(binding) : app.undeclared(node.name);
      }
      case "MemberExpression": {
        const name = propertyName(node);
        const from = translator(node.object);
        if (!from) return byName(name);
        const found = memberOf(from, name);
        return found === "other" ? undefined : found;
      }
      case "ConditionalExpression":
        return either(translator(node.consequent), translator(node.alternate));
      case "LogicalExpression":
        return either(
          node.operator === "&&" ? undefined : translator(node.left),
          translator(node.right),
        );
      case "AssignmentExpression":
        return either(
          node.operator === "=" ? undefined : translator(node.left),
          translator(node.right),
        );
      case "ImportExpression":
        return moduleOf(node.source);
      case "CallExpression":
      case "NewExpression": {
        if (node.callee.type === "Import" || node.callee.name === "require")
          return moduleOf(node.arguments[0]);
        const callee = translator(isRunAtOnce(node) ? node.arguments[0] : node.callee);
        return callee?.kind === "call" ? resultOf(callee, node.arguments) : undefined;
      }
    }
    return undefined;
  }

  /** Svelte's `untrack(() => createI18n())`, React's `useMemo`: the value is what `fn` returns. */
  const isRunAtOnce = (call: Node) =>
    /^(?:untrack|useMemo)$/.test(unwrap(call.callee).name) &&
    FUNCTIONS.has(call.arguments[0]?.type);

  /** `import(from)`, `require(from)`. */
  const moduleOf = (from: Node | undefined): Translator | undefined =>
    from && isText(from) ? ofImport(from.value, "*", "") : undefined;

  function ofBinding(binding: Binding): Translator | undefined {
    return once(binding, undefined, () =>
      binding.sources
        .map((from) => {
          if (from.import) return ofImport(from.import.source, from.import.name, binding.name);
          const init = from.init && unwrap(from.init);
          let found = translator(init);
          for (const step of from.path) {
            const name = step ?? undefined;
            const next: Translator | "other" | undefined =
              (found && memberOf(found, name)) ?? byName(name);
            if (next === "other") return undefined;
            found = next;
          }
          // `const { t } = usePackage()`: nobody judged where that `t` came from.
          if (found?.weak && init?.type === "CallExpression") return { ...found, weak: false };
          if (found || from.path.length > 0) return found;
          // `const i18n = { locales: [] }` is a name like any other.
          return init && /^(?:Object|Array|Function|Class|Arrow|Literal|Template)/.test(init.type)
            ? undefined
            : byName(binding.name);
        })
        .reduce(either, undefined),
    );
  }

  function ofImport(from: string, name: string, local: string): Translator | undefined {
    if (/\.json(?:\?.*)?$/.test(from)) {
      const namespaces = app.catalogOf(from, file);
      const path = /^(?:default|\*)$/.test(name) ? "" : name;
      return namespaces && { kind: "catalog", namespaces, path };
    }
    if (name === "*") {
      const weak = !COMVI.test(from) && !app.isTranslating(from, file);
      return { kind: "module", namespaces: null, path: from, weak };
    }
    if (COMVI.test(from)) return from.startsWith("#") ? app.undeclared(name) : apiOf(name);
    const learned = app.get(from, name, file);
    if (learned !== undefined) return learned ?? undefined;
    // A module that is not read, or one that wraps the API: it may read any namespace.
    const like = name === "default" ? local : name;
    const guess = apiOf(like) ?? byName(like);
    return guess && { ...anywhere(guess), weak: false };
  }

  /** What `from.name` is: `"other"` for a part that leads to no key, `undefined` when unknown. */
  function memberOf(from: Translator, name: string | undefined): Translator | "other" | undefined {
    if (from.kind === "catalog")
      return {
        ...from,
        path:
          name === "default" && !from.path
            ? ""
            : `${from.path ? `${from.path}.` : ""}${name ?? ANY}`,
      };
    if (name === undefined) return undefined;
    const { namespaces, weak } = from;
    switch (from.kind) {
      case "result":
        if (name === "i18n") return instance;
        if (name === "T") return { kind: "T", namespaces, bound: true };
        if (name === "then" || name === "catch" || name === "finally") return undefined;
        return name === "t" || name === "has" ? { kind: name, namespaces } : "other";
      case "instance":
        if (name === "ns") return { kind: "call", namespaces, api: "ns" };
        return name === "t" || name === "has" ? { kind: name, namespaces } : "other";
      case "t":
      case "has":
        return name === "bind"
          ? { kind: "call", namespaces, weak, gives: from, api: "bind" }
          : undefined;
      case "call":
        return from.api === "getI18n" && name === "bindServerHooks" ? from : undefined;
      case "module":
        if (name === "then") return undefined;
        return ofImport(from.path!, name, name) ?? "other";
    }
    return undefined;
  }

  /** What a call of `from` returns. */
  function resultOf(from: Translator, args: Node[]): Translator | undefined {
    const spread = args.some(({ type }) => type === "SpreadElement");
    // `t.bind(null, key)` holds a key already.
    if (from.api === "bind" && (spread || args.length > 1)) return undefined;
    if (from.gives) return from.gives;
    const namespaces = (find: () => string[] | null) =>
      from.namespaces === null || spread ? null : find();
    switch (from.api) {
      case "createI18n":
        return { ...instance, namespaces: from.namespaces };
      case "createGetI18n":
        return { kind: "call", namespaces: from.namespaces, api: "getI18n" };
      case "ns":
        // The name says it all, whatever the instance.
        return { kind: "t", namespaces: namespacesOf(args[0], own) };
      case "useI18n":
        return { kind: "result", namespaces: namespaces(() => namespacesOf(args[0], own)) };
      default: {
        const at = from.api === "useTranslation" ? args[1] : args[0];
        return { kind: "result", namespaces: namespaces(() => namespacesIn(at, own)) };
      }
    }
  }

  /** Follows a translator out to the largest expression that still is one, and judges its use. */
  const judged = new Set<Node>();
  function judge(node: Node): void {
    if (!translator(node)) return;
    let at = node;
    for (let up = at.$up as Node; up; up = at.$up) {
      const leads =
        WRAPPERS.has(up.type) ||
        (up.type === "ConditionalExpression" && up.test !== at) ||
        (up.type === "LogicalExpression" && (up.right === at || up.operator !== "&&")) ||
        (up.type === "MemberExpression" && up.object === at && translator(up)) ||
        (up.type === "CallExpression" && up.callee === at && translator(up));
      if (!leads) break;
      at = up;
    }
    if (judged.has(at)) return;
    judged.add(at);
    const found = translator(at)!;
    if (found.kind === "catalog") return readCatalog(found, at);
    if (!isUnderstood(at, found, at.$up)) lose(found, at);
  }

  function lose(found: Translator, at: Node): void {
    if (found.weak) return;
    // An instance and an exported `<T>` read what their call says.
    const bounded = /^(?:t|has|result)$/.test(found.kind) || found.bound || found.gives;
    read([ANY], bounded ? found.namespaces : null, at, true);
  }

  /** What the code takes from a catalog itself: `en.nav[page]`, `Object.keys(en)`. */
  function readCatalog({ path, namespaces }: Translator, at: Node): void {
    if (path === "") {
      if (!isPassedOn(at, at.$up)) read([ANY], namespaces, at);
      return;
    }
    const names = path!.split(".");
    const parts = names.map((_, i) => names.slice(0, i + 1).join("."));
    read([...parts, `${path}.${ANY}`].map(collapse), namespaces, at);
  }

  /** A whole catalog on its way to the instance, or to another name. */
  function isPassedOn(node: Node, up: Node): boolean {
    switch (up.type) {
      case "CallExpression": {
        const callee = unwrap(up.callee);
        return (
          isComvi(callee) ||
          (callee.type === "MemberExpression" && translator(callee.object)?.kind === "instance")
        );
      }
      case "SpreadElement":
        return up.$up.type === "ObjectExpression";
      case "Attribute":
        return isComvi(up.$up.name);
      case "VariableDeclarator":
      case "AssignmentExpression":
      case "Property":
      case "ReturnStatement":
      case "ExportDefaultDeclaration":
      case "ExpressionStatement":
        return true;
    }
    return FUNCTIONS.has(up.type) && up.body === node;
  }

  /** The uses of a translator that say what it reads, or that lead to its other uses. */
  function isUnderstood(node: Node, found: Translator, up: Node): boolean {
    const { kind } = found;
    switch (up.type) {
      case "CallExpression":
      case "NewExpression": {
        if (up.callee === node) {
          if (kind === "t" || kind === "has") readCall(found, up);
          return kind === "t" || kind === "has";
        }
        if (isRunAtOnce(up) && up.arguments[0] === node) return true;
        const callee = unwrap(up.callee);
        if (kind === "instance")
          return (
            isComvi(callee) ||
            // `app.use(i18n)`, `i18n.t.bind(i18n)`.
            (callee.type === "MemberExpression" &&
              /^(?:use|bind)$/.test(propertyName(callee) ?? ""))
          );
        // `h(T, { i18nKey })`: the key is read where the property is.
        const [first, props] = up.arguments as Node[];
        return (
          kind === "T" &&
          first === node &&
          /^(?:h|createElement|_?jsxs?)$/.test(callee.name ?? propertyName(callee) ?? "") &&
          props?.type === "ObjectExpression" &&
          (props.properties as Node[]).every((own) => own.type === "Property" && !own.computed)
        );
      }
      case "MemberExpression":
        return up.object === node && memberOf(found, propertyName(up)) === "other";
      case "VariableDeclarator":
        return isPatternUnderstood(up.id, found);
      case "AssignmentExpression": {
        const left = unwrap(up.left);
        if (left === node || up.left === node) return true;
        // `return (shared ||= createI18n())`: the value goes on too.
        if (up.$up.type !== "ExpressionStatement") judge(up);
        if (left.type === "Identifier") return node.$in.find(left.name) !== undefined;
        return left.type === "MemberExpression" && isNamed(kind, propertyName(left));
      }
      case "Property":
        return (
          up.value === node &&
          (isNamed(kind, propertyName(up)) ||
            // Vue: `components: { T }`.
            (kind === "T" &&
              propertyName(up) === "T" &&
              up.$up.$up.type === "Property" &&
              propertyName(up.$up.$up) === "components"))
        );
      case "Attribute":
        return isNamed(kind, up.name) || (kind === "instance" && isComvi(up.$up.name));
      case "Element":
        return up.name === node && kind === "T";
      case "ArrayExpression": {
        // The dependencies of an effect or a memo.
        const call = up.$up as Node;
        return (
          call.type === "CallExpression" &&
          call.arguments.indexOf(up) > 0 &&
          /^use[A-Z]/.test(unwrap(call.callee).name ?? propertyName(unwrap(call.callee)) ?? "")
        );
      }
      // The function is judged in turn; an export is known by its name.
      case "ReturnStatement":
      case "ArrowFunctionExpression":
      case "ExportDefaultDeclaration":
      case "ExpressionStatement":
      case "IfStatement":
      case "ConditionalExpression":
      case "LogicalExpression":
      case "UnaryExpression":
      case "BinaryExpression":
        return true;
    }
    // A function that is declared is judged by the uses of its name.
    return node.type === "FunctionDeclaration";
  }

  /** `i18n` keeps its meaning under that name: whoever gets the object reads it as `x.i18n`. */
  const isNamed = (kind: Translator["kind"], name: string | undefined) =>
    kind === "instance" && (name === "i18n" || name === "$i18n");

  function isComvi(node: Node | undefined): boolean {
    if (node?.type !== "Identifier") return false;
    const from = (node.$in?.find(node.name) as Binding | undefined)?.sources[0].import?.source;
    return from !== undefined && COMVI.test(from);
  }

  function isPatternUnderstood(pattern: Node, found: Translator): boolean {
    const at = pattern.type === "AssignmentPattern" ? pattern.left : pattern;
    if (at.type === "Identifier") return true;
    if (at.type !== "ObjectPattern") return false;
    return (at.properties as Node[]).every((member) => {
      if (member.type === "RestElement") return true;
      const next = memberOf(found, propertyName(member));
      return next === "other" || (next !== undefined && isPatternUnderstood(member.value, next));
    });
  }

  function readCall(found: Translator, call: Node): void {
    const [key, params] = call.arguments as Node[];
    if (!key) return;
    if (key.type === "SpreadElement" || params?.type === "SpreadElement")
      return read([ANY], null, call);
    read(strings(key), namespacesIn(params, found.namespaces), call);
  }

  /** `<T i18nKey>`, or any element that takes an `i18nKey`: a component of the app around `<T>`. */
  function readElement(element: Node): void {
    const tag = element.name && translator(element.name);
    const attributes = element.attributes as Node[];
    const named = (name: string) => attributes.filter((attribute) => attribute.name === name);
    const key = named("i18nKey");
    if (tag?.kind !== "T" && key.length === 0) return;
    /** Whether a spread may set it: only one that no attribute of that name follows. */
    const names = attributes.map(({ name, spread }) => (spread ? "..." : name));
    const isOpen = (name: string) => names.lastIndexOf("...") > names.lastIndexOf(name);
    let namespaces = tag?.kind === "T" ? tag.namespaces : null;
    if (!tag?.bound && namespaces)
      namespaces = isOpen("ns") ? null : namespacesOf(named("ns").pop()?.value, namespaces);
    if (isOpen("i18nKey")) read([ANY], namespaces, element);
    for (const { value } of key) read(value ? strings(value) : [ANY], namespaces, element);
  }

  /** Whether a property is an `ns`: `{ [field]: "shop" }` may be one. */
  const isNs = (name: string | undefined, computed: Node | false) =>
    name === undefined
      ? Boolean(computed) && strings(computed as Node).some((it) => it === "ns" || it.includes(ANY))
      : name === "ns";

  // --------------------------------------------------------------------------

  const root = new Scope(undefined, true);
  walkAll(source.body, root, { type: "Program" });
  for (const step of [...later]) step();
  for (const step of last) step();
  elements.forEach(readElement);
  candidates.forEach(judge);
  for (const node of options) {
    if (optionsRead.has(node)) continue;
    for (const member of node.properties as Node[]) {
      if (member.type !== "Property") continue;
      if (isNs(propertyName(member), member.computed && member.key))
        result.looseNamespaces.push(namespacesOf(member.value, own));
    }
  }
  for (const { member, value } of writes)
    if (isNs(propertyName(member), member.computed && member.property))
      result.looseNamespaces.push(namespacesOf(value, own));
  return result;
}
