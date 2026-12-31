/** Elements and their attributes, read alike from JSX, Vue templates and Svelte markup. */
import type { ElementName } from "./comvi";
import { texts, type Context, type Node } from "./ast";

export interface Attribute {
  /** As written; `undefined` for a slot's name computed at run time. */
  name: string | undefined;
  node: Node;
  /** The text of a quoted value. */
  text?: string;
  /** The expression of a computed one. */
  expression?: Node;
  /** The expressions in Svelte's `title="Hello {name}"`, whose `expression` is the attribute. */
  parts?: Node[];
}

export interface Element {
  name: ElementName;
  attributes: Attribute[];
  /** `{...props}`, `v-bind="props"`, `:[name]="x"`: attributes the code does not name. */
  spread: boolean;
  /** Content outside a named slot: the default slot, or `children`. */
  content: boolean;
  /** What fills the element's slots by name: Vue's `#link`, Svelte's `{#snippet link()}`. */
  slots: Attribute[];
}

/** The node types `element()` reads. */
export const ELEMENTS = ["JSXElement", "VElement", "SvelteElement"] as const;

const jsxName = (node: Node): string =>
  node.type === "JSXMemberExpression"
    ? `${jsxName(node.object)}.${jsxName(node.property)}`
    : node.type === "JSXNamespacedName"
      ? `${node.namespace.name}:${node.name.name}`
      : node.name;

const svelteName = (node: Node): string =>
  node.type === "SvelteMemberExpressionName"
    ? `${svelteName(node.object)}.${node.property.name}`
    : node.name;

export function nameOf(node: Node): ElementName {
  if (node.type === "JSXElement") return { text: jsxName(node.openingElement.name), node };
  if (node.type === "VElement") return { text: node.rawName, node };
  return { text: svelteName(node.name), node };
}

const read = new WeakMap<Node, Element>();

export function element(node: Node): Element {
  let out = read.get(node);
  if (out) return out;
  out = { name: nameOf(node), attributes: [], spread: false, content: false, slots: [] };
  read.set(node, out);
  if (node.type === "JSXElement") readJsx(node, out);
  else if (node.type === "VElement") readVue(node, out);
  else readSvelte(node, out);
  return out;
}

function readJsx(node: Node, out: Element): void {
  for (const a of node.openingElement.attributes as Node[]) {
    if (a.type === "JSXSpreadAttribute") {
      out.spread = true;
      continue;
    }
    const attribute: Attribute = { name: jsxName(a.name), node: a };
    if (a.value?.type === "Literal") attribute.text = String(a.value.value);
    else if (a.value?.type === "JSXExpressionContainer") attribute.expression = a.value.expression;
    out.attributes.push(attribute);
  }
  out.content = node.children.some((c: Node) => !isBlank(c, c.value));
}

/** Line breaks between elements, and comments. */
const isBlank = (node: Node, text: string) =>
  node.type === "SvelteHTMLComment" ||
  node.expression?.type === "JSXEmptyExpression" ||
  (/Text$/.test(node.type) && !text.trim());

const slotOf = (directive: Node): Attribute => {
  const { argument } = directive.key;
  return {
    name: argument?.type === "VExpressionContainer" ? undefined : (argument?.rawName ?? "default"),
    node: directive,
  };
};

function readVue(node: Node, out: Element): void {
  for (const a of node.startTag.attributes as Node[]) {
    if (!a.directive) {
      out.attributes.push({ name: a.key.rawName, node: a, text: a.value?.value });
      continue;
    }
    const kind = a.key.name.name;
    if (kind === "slot") out.slots.push(slotOf(a));
    if (kind !== "bind") continue;
    const { argument } = a.key;
    if (!argument || argument.type === "VExpressionContainer") out.spread = true;
    else
      out.attributes.push({
        name: argument.rawName,
        node: a,
        expression: a.value?.expression ?? undefined,
      });
  }
  for (const child of node.children as Node[]) {
    const slots =
      child.type === "VElement" && child.rawName === "template"
        ? (child.startTag.attributes as Node[]).filter(
            (a) => a.directive && a.key.name.name === "slot",
          )
        : [];
    out.slots.push(...slots.map(slotOf));
    if (!slots.length && !isBlank(child, child.value)) out.content = true;
  }
}

function readSvelte(node: Node, out: Element): void {
  for (const a of node.startTag.attributes as Node[]) {
    if (a.type === "SvelteSpreadAttribute") out.spread = true;
    else if (a.type === "SvelteShorthandAttribute")
      out.attributes.push({ name: a.key.name, node: a, expression: a.value });
    else if (a.type === "SvelteAttribute") {
      const attribute: Attribute = { name: a.key.name, node: a };
      const parts = a.value as Node[];
      if (parts.length === 1 && parts[0].type === "SvelteMustacheTag")
        attribute.expression = parts[0].expression;
      // `title="Hello {name}"`: the text around the expressions.
      else attribute.text = parts.map((p) => (p.type === "SvelteLiteral" ? p.value : "")).join("");
      // Text with an expression in it is no value the code gives: `i18nKey="status.{code}"`.
      if (parts.length > 1) {
        attribute.expression = a;
        attribute.parts = parts.flatMap((p) => p.expression ?? []);
      }
      out.attributes.push(attribute);
    }
  }
  for (const child of node.children as Node[])
    if (child.type === "SvelteSnippetBlock")
      out.slots.push({ name: child.id.name, node: child.id });
    else if (!isBlank(child, child.value)) out.content = true;
}

/** The texts an attribute can have; `undefined` when the code does not say. */
export const valuesOf = (context: Context, { expression, text }: Attribute) =>
  expression ? texts(context, expression) : text === undefined ? undefined : [text];
