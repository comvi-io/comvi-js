import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { parse, parseExpression, type ParserOptions } from "@babel/parser";

/**
 * A syntax node: ESTree (Babel's `estree` plugin and Svelte's parser agree on it), plus the
 * shapes the templates of Vue and Svelte are turned into: `Element` (with its attributes), `Each`
 * (a loop over `expression` that binds `names`) and `Isolated` (code that sees no
 * name of the script).
 */
export type Node = { type: string; [key: string]: any };

interface ElementAttribute {
  /** Camelized; `undefined` for a directive that is no attribute. */
  name?: string;
  /** A spread (`{...props}`, `v-bind="props"`): its names are unknown. */
  spread?: boolean;
  value?: Node;
}

export interface ParsedSource {
  body: Node[];
  line(node: Node): number;
}

/** Why a file could not be read, with the line when the parser names one. */
export class UnreadableSource extends Error {
  constructor(
    message: string,
    readonly line?: number,
  ) {
    super(message);
  }
}

export const camelize = (name: string) =>
  name.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());

/** The line of an offset in the text. */
export function linesOf(text: string): (offset: number) => number {
  const starts = [0];
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
  return (offset) => {
    let low = 0;
    let high = starts.length;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (starts[middle] <= offset) low = middle;
      else high = middle;
    }
    return low + 1;
  };
}

const literal = (value: string, line: number): Node => ({ type: "Literal", value, line });

/** `T`, `shop.T` or `my-t` as an expression. */
function nameNode(name: string, line: number): Node {
  const [first, ...rest] = name.split(".");
  const pascal = first.includes("-") ? camelize(`-${first}`) : first;
  return rest.reduce<Node>(
    (object, property) => ({
      type: "MemberExpression",
      object,
      property: { type: "Identifier", name: property },
      computed: false,
      line,
    }),
    { type: "Identifier", name: pascal, line },
  );
}

function babelOptions(lang: string, startLine = 1): ParserOptions {
  const typed = /^[cm]?tsx?$/.test(lang);
  return {
    sourceType: "module",
    startLine,
    // What Babel recovers from (a duplicate declaration) leaves a whole tree.
    errorRecovery: true,
    allowReturnOutsideFunction: true,
    allowAwaitOutsideFunction: true,
    allowImportExportEverywhere: true,
    allowSuperOutsideMethod: true,
    allowUndeclaredExports: true,
    allowNewTargetOutsideFunction: true,
    plugins: [
      // Class fields as ESTree has them, and Svelte's parser.
      ["estree", { classFeatures: true }],
      "decorators-legacy",
      "decoratorAutoAccessors",
      "explicitResourceManagement",
      ...(typed ? (["typescript"] as const) : (["flow"] as const)),
      ...(typed && lang !== "tsx" ? [] : (["jsx"] as const)),
    ],
  };
}

function babelError(error: unknown): Error {
  if (error instanceof RangeError) return error;
  const { message, loc } = error as Error & { loc?: { line: number } };
  return new UnreadableSource(message.replace(/\s*\(\d+:\d+\)$/, ""), loc?.line);
}

function parseScript(code: string, lang: string, startLine = 1): Node[] {
  const options = babelOptions(lang, startLine);
  try {
    return parse(code, options).program.body as Node[];
  } catch (error) {
    try {
      // A classic script: `with`, `await` as a name.
      return parse(code, { ...options, sourceType: "script" }).program.body as Node[];
    } catch {
      throw babelError(error);
    }
  }
}

/** An expression of a template, or the statements of an event handler. */
function parseTemplateCode(code: string, lang: string, startLine: number): Node {
  try {
    return parseExpression(`(${code}\n)`, babelOptions(lang, startLine)) as Node;
  } catch {
    return { type: "BlockStatement", body: parseScript(code, lang, startLine) };
  }
}

/**
 * A compiler of the app's own framework, found from the file: an app with `.vue` files has `vue`
 * installed. Strict package managers hide it behind the package that depends on it.
 */
function compilerOf(file: string, names: string[], through: string[]): any {
  const from = createRequire(file);
  const requires = [from];
  for (const name of through) {
    try {
      requires.push(createRequire(from.resolve(name)));
    } catch {
      // Not installed.
    }
  }
  for (const require of requires)
    for (const name of names) {
      try {
        return require(name);
      } catch {
        // The next place.
      }
    }
  throw new UnreadableSource(
    `${names[0]} is not installed here: it is needed to read a ${extname(file)} file`,
  );
}

function parseVue(file: string, text: string): ParsedSource {
  const compiler = compilerOf(
    file,
    ["vue/compiler-sfc", "@vue/compiler-sfc"],
    ["nuxt", "@comvi/nuxt", "@comvi/vue"],
  );
  const { descriptor, errors } = compiler.parse(text, { filename: file, sourceMap: false });
  if (errors.length > 0)
    throw new UnreadableSource(errors[0].message, errors[0].loc?.start.line ?? undefined);
  const { script, scriptSetup } = descriptor;
  const template = descriptor.template?.src
    ? externalTemplate(file, descriptor.template, compiler)
    : descriptor.template;
  const lang = scriptSetup?.lang ?? script?.lang ?? "js";
  const statements = (block: Node | null): Node[] =>
    block && !block.src ? parseScript(block.content, block.lang ?? "js", block.loc.start.line) : [];
  const markup: Node[] = [];
  if (template) {
    if (!template.ast || (template.lang && template.lang !== "html"))
      throw new UnreadableSource(
        `a <template${template.lang ? ` lang="${template.lang}"` : ""}> cannot be read`,
        template.loc.start.line,
      );
    // TSX reads both, but not `<T>x` casts, which a template cannot hold either.
    const code = (exp: Node) =>
      parseTemplateCode(exp.content, /^tsx?$/.test(lang) ? "ts" : "js", exp.loc.start.line);
    markup.push(...template.ast.children.flatMap((child: Node) => vueNode(child, code)));
  }
  return {
    body: [
      ...statements(script),
      // Without `setup` a template sees what the component returns, not the names of the script.
      scriptSetup
        ? { type: "BlockStatement", body: [...statements(scriptSetup), ...markup] }
        : { type: "Isolated", body: markup },
    ],
    line: lineOf,
  };
}

/** `<template src="./view.html">`: the lines are those of that file. */
function externalTemplate(file: string, { src, lang, loc }: Node, compiler: any): Node {
  if (!/\.html$/.test(src) || (lang && lang !== "html"))
    throw new UnreadableSource(`the template ${src} is not HTML`, loc.start.line);
  let content: string;
  try {
    content = readFileSync(resolve(dirname(file), src), "utf-8");
  } catch {
    throw new UnreadableSource(`the template ${src} cannot be read`, loc.start.line);
  }
  return compiler.parse(`<template>${content}</template>`, { sourceMap: false }).descriptor
    .template;
}

function vueNode(node: Node, code: (exp: Node) => Node): Node[] {
  if (node.type === (5 as never)) return [code(node.content)];
  if (node.type !== (1 as never)) return [];
  const line = node.loc.start.line as number;
  const attributes: ElementAttribute[] = [];
  let children: Node[] = node.children.flatMap((child: Node) => vueNode(child, code));
  let loop: Node | undefined;
  for (const prop of node.props as Node[]) {
    if (prop.type === (6 as never)) {
      if (prop.value)
        attributes.push({
          name: camelize(prop.name),
          value: literal(prop.value.content, prop.loc.start.line),
        });
      continue;
    }
    const { name, arg, exp } = prop;
    // `@[event]`, `#[slot]`, `:[name]`.
    if (arg && !arg.isStatic) attributes.push({ value: code(arg) });
    if (name === "for") loop = prop.forParseResult;
    else if (name === "slot") {
      if (exp)
        children = [
          {
            ...code({ ...exp, content: `(${exp.content}) => {}` }),
            body: { type: "BlockStatement", body: children },
          },
        ];
    } else if (name === "bind") {
      const known = arg?.isStatic === true;
      const value = exp
        ? code(exp)
        : known && ({ type: "Identifier", name: camelize(arg.content), line } as Node);
      if (value)
        attributes.push(known ? { name: camelize(arg.content), value } : { spread: true, value });
    } else if (exp) attributes.push({ value: code(exp) });
  }
  const element: Node = {
    type: "Element",
    name: nameNode(node.tag, line),
    attributes,
    children,
    line,
  };
  if (!loop) return [element];
  const { source, value, key, index } = loop;
  const params = [value, key, index].filter(Boolean).map((exp: Node) => exp.content);
  const head = code({ type: "Head", content: `(${params.join(", ")}) => {}`, loc: source.loc });
  return [
    {
      type: "Each",
      expression: code(source),
      names: head.params,
      body: [element],
      line,
    },
  ];
}

/** Blanks the styles: they may be in a language Svelte does not read. */
const withoutStyles = (text: string) =>
  text.replace(/<!--[^]*?-->|<(script|style)\b[^>]*>[^]*?(?=<\/\1\s*>)/g, (block, name?: string) =>
    name === "style"
      ? block.replace(
          /^(<style\b[^>]*>)([^]*)$/,
          (_, open: string, css: string) => open + css.replace(/[^\r\n]/g, " "),
        )
      : block,
  );

function parseSvelte(file: string, text: string): ParsedSource {
  const compiler = compilerOf(file, ["svelte/compiler"], ["@comvi/svelte"]);
  const options = { modern: true, filename: file };
  let ast: Node;
  try {
    ast = compiler.parse(text, options);
  } catch {
    try {
      ast = compiler.parse(withoutStyles(text), options);
    } catch (error) {
      if (error instanceof RangeError) throw error;
      const { message, start } = error as Error & { start?: { line: number } };
      throw new UnreadableSource(message.split("\n")[0], start?.line);
    }
  }
  const at = linesOf(text);
  const line = (node: Node) => node.line ?? node.loc?.start.line ?? at(node.start ?? 0);
  return {
    body: [
      ...(ast.module?.content.body ?? []),
      {
        type: "BlockStatement",
        body: [...(ast.instance?.content.body ?? []), ...svelteNodes(ast.fragment, line)],
      },
    ],
    line,
  };
}

function svelteNodes(fragment: Node | null | undefined, line: (node: Node) => number): Node[] {
  const block = (body: Node[]): Node => ({ type: "BlockStatement", body });
  const inner = (part: Node | null | undefined) => block(svelteNodes(part, line));
  return (fragment?.nodes ?? []).flatMap((node: Node): Node[] => {
    switch (node.type) {
      case "Text":
      case "Comment":
      case "DebugTag":
        return [];
      case "ConstTag":
      case "DeclarationTag":
        return [node.declaration];
      case "IfBlock":
        return [node.test, inner(node.consequent), inner(node.alternate)];
      case "KeyBlock":
        return [node.expression, inner(node.fragment)];
      case "EachBlock":
        return [
          {
            type: "Each",
            expression: node.expression,
            names: [node.context, node.index && { type: "Identifier", name: node.index }].filter(
              Boolean,
            ),
            body: [...(node.key ? [node.key] : []), ...svelteNodes(node.body, line)],
            line: line(node),
          },
          inner(node.fallback),
        ];
      case "AwaitBlock":
        return [
          node.expression,
          inner(node.pending),
          {
            type: "ArrowFunctionExpression",
            params: [node.value].filter(Boolean),
            body: inner(node.then),
          },
          {
            type: "ArrowFunctionExpression",
            params: [node.error].filter(Boolean),
            body: inner(node.catch),
          },
        ];
      case "SnippetBlock":
        return [
          {
            type: "FunctionDeclaration",
            id: node.expression,
            params: node.parameters,
            body: inner(node.body),
          },
        ];
    }
    if (!node.attributes) return node.expression ? [node.expression] : [];
    const lets: Node[] = [];
    const attributes: ElementAttribute[] = [];
    for (const attribute of node.attributes as Node[]) {
      if (attribute.type === "Attribute") {
        const value = svelteValue(attribute.value, line(attribute));
        if (value) attributes.push({ name: attribute.name, value });
      } else if (attribute.type === "SpreadAttribute")
        attributes.push({ spread: true, value: attribute.expression });
      else if (attribute.type === "LetDirective")
        lets.push(attribute.expression ?? { type: "Identifier", name: attribute.name });
      else {
        const value = attribute.expression ?? svelteValue(attribute.value, line(attribute));
        if (value) attributes.push({ value });
      }
    }
    // `<svelte:component this>`, `<svelte:element this>`.
    const what = node.expression ?? node.tag;
    if (what) attributes.push({ value: what });
    const children = svelteNodes(node.fragment, line);
    return [
      {
        type: "Element",
        name: nameNode(node.name ?? "", line(node)),
        attributes,
        children: [
          lets.length > 0
            ? { type: "ArrowFunctionExpression", params: lets, body: block(children) }
            : block(children),
        ],
        line: line(node),
      },
    ];
  });
}

/** `"a"`, `{b}` or `"a.{b}"` as one expression. */
function svelteValue(value: any, line: number): Node | undefined {
  if (!value || value === true) return undefined;
  const parts: Node[] = Array.isArray(value) ? value : [value];
  if (parts.length === 1)
    return parts[0].type === "Text" ? literal(parts[0].data, line) : parts[0].expression;
  const quasis = [""];
  const expressions: Node[] = [];
  for (const part of parts) {
    if (part.type === "Text") quasis[quasis.length - 1] += part.data;
    else {
      expressions.push(part.expression);
      quasis.push("");
    }
  }
  return {
    type: "TemplateLiteral",
    quasis: quasis.map((cooked) => ({ type: "TemplateElement", value: { cooked } })),
    expressions,
    line,
  };
}

const lineOf = (node: Node): number => node.line ?? node.loc?.start.line ?? 1;

/** Whether the file is read as text: no parser for it comes with the CLI or the app. */
export const isTextSource = (file: string) => /\.(?:astro|mdx|html)$/.test(file);

/** The syntax tree of a script or component. Throws {@link UnreadableSource}. */
export function parseSource(file: string, text: string): ParsedSource {
  try {
    if (file.endsWith(".vue")) return parseVue(file, text);
    if (file.endsWith(".svelte")) return parseSvelte(file, text);
    return { body: parseScript(text, extname(file).slice(1)), line: lineOf };
  } catch (error) {
    if (error instanceof UnreadableSource || error instanceof RangeError) throw error;
    throw new UnreadableSource(error instanceof Error ? error.message : String(error));
  }
}
