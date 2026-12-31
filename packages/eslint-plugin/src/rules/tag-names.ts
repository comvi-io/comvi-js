/**
 * What a `<T>` renders a tag with, against the tags of its message: a slot, a snippet or an entry
 * of an inline `components` map named after no tag renders nothing.
 *
 * Read from the catalogs and not from the generated types: those know the source language only,
 * and a check of names in the types made correct wrappers around `<T>` fail to compile. Only what
 * the code states is judged: a key, a namespace or a map it does not spell out is let through.
 */
import type { Rule } from "eslint";
import { bare, constant, listen, type Context, type Node } from "../ast";
import { readCatalogs, type CatalogOptions, type MessageTags } from "../catalogs";
import { DEFAULT_NAMESPACE, translation, type Translation } from "../comvi";
import { element, ELEMENTS, valuesOf, type Attribute, type Element } from "../markup";
import { docs } from "./docs";

interface Options extends CatalogOptions {
  requireAll?: boolean;
}

/** Vue reads every attribute name camelized, in templates and in JSX. */
const camelize = (name: string) => name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());

function isUndefined(context: Context, input: Node | undefined, depth = 0): boolean {
  const node = input && bare(input);
  // `const x = x`
  if (!node || depth > 20) return false;
  if (node.type === "UnaryExpression") return node.operator === "void";
  if (node.type !== "Identifier") return false;
  const value = constant(context, node);
  return value ? isUndefined(context, value, depth + 1) : node.name === "undefined";
}

/** Whether an attribute can be a function, which is what renders a tag: not `link="a"`. */
const canRender = (context: Context, { expression, text }: Attribute): boolean =>
  expression
    ? bare(expression).type !== "Literal" && !isUndefined(context, expression)
    : text === undefined;

/** The entries of an inline `components` map, and whether they are all of it. */
function entries(context: Context, map: Node | undefined): { names: Attribute[]; all: boolean } {
  const node = map && bare(map);
  if (node?.type !== "ObjectExpression") return { names: [], all: false };
  const names = new Map<string, Attribute>();
  let all = true;
  for (const p of node.properties as Node[]) {
    if (p.type !== "Property" || (p.computed && p.key.type !== "Literal")) {
      // What follows may replace what came before, with `undefined` too.
      names.clear();
      all = false;
      continue;
    }
    const name = p.key.name ?? String(p.key.value);
    // `link: undefined` leaves the tag to its slot.
    if (isUndefined(context, p.value)) names.delete(name);
    else names.set(name, { name, node: p.key });
  }
  return { names: [...names.values()], all };
}

export const tagNames: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: docs("tag-names", "Require what <T> renders a tag with to name a tag of the message"),
    schema: {
      type: "array",
      minItems: 1,
      maxItems: 1,
      items: [
        {
          type: "object",
          properties: {
            from: { type: "string", minLength: 1 },
            fileTemplate: { type: "string", minLength: 1 },
            requireAll: { type: "boolean" },
          },
          required: ["from"],
          additionalProperties: false,
        },
      ],
    },
    messages: {
      unknown: 'The message "{{key}}" has no tag <{{name}}>, so this renders nothing. {{tags}}',
      missing:
        'The message "{{key}}" has a tag <{{name}}> that nothing here renders: its content shows as plain text.',
      catalogs: "[@comvi/eslint-plugin] tag-names cannot read the catalogs: {{reason}}",
    },
  },
  create(context) {
    const options = context.options[0] as Options;
    let failed = false;

    /** The messages an element can render, or `undefined` when the code or a catalog leaves it open. */
    const messagesOf = (read: Element, t: Translation) => {
      const valuesIn = (name: string) => {
        const attribute = read.attributes.find((a) => a.name && camelize(a.name) === name);
        return attribute && (valuesOf(context, attribute) ?? null);
      };
      const keys = valuesIn("i18nKey");
      const ns = t.bound ? undefined : valuesIn("ns");
      const namespaces =
        ns === undefined ? t.namespaces : ns?.map((name) => name || DEFAULT_NAMESPACE);
      if (!keys || !namespaces) return undefined;
      const catalogs = readCatalogs(context.cwd, options);
      const found: MessageTags[] = [];
      for (const namespace of namespaces)
        for (const k of keys) {
          const message = catalogs.message(namespace, k);
          if (!message?.complete) return undefined;
          found.push(message);
        }
      return { key: keys.join('" or "'), found };
    };

    const check = (node: Node) => {
      const read = element(node);
      const t = translation(context, read.name);
      // A spread may carry another key or namespace.
      if (!t || read.spread || failed) return;
      let messages: ReturnType<typeof messagesOf>;
      try {
        messages = messagesOf(read, t);
      } catch (error) {
        failed = true;
        context.report({
          node: node as never,
          messageId: "catalogs",
          data: { reason: (error as Error).message },
        });
        return;
      }
      if (!messages) return;
      const { key, found } = messages;
      const tags = new Set(found.flatMap((m) => [...m.tags]));
      const open = new Set(found.flatMap((m) => [...m.unclosed]));

      const map = read.attributes.find((a) => a.name === "components");
      const { names, all } = map ? entries(context, map.expression) : { names: [], all: true };
      const given = [...read.slots.filter((s) => s.name !== "default"), ...names];
      for (const { name, node: at } of given)
        if (name !== undefined && !tags.has(name) && !open.has(name))
          context.report({
            node: at as never,
            messageId: "unknown",
            data: {
              key,
              name,
              tags: tags.size
                ? `Its tags: ${[...tags].map((tag) => `<${tag}>`).join(", ")}.`
                : "It has no tags.",
            },
          });

      if (!options.requireAll || !all || read.slots.some((s) => s.name === undefined)) return;
      const rendered = new Set(given.map((g) => g.name));
      for (const a of read.attributes)
        if (a.name && canRender(context, a)) rendered.add(a.name).add(camelize(a.name));
      // Vue's default slot, and `children` of the others.
      if (read.content || read.slots.length > given.length - names.length)
        rendered.add("default").add("children");
      for (const name of tags)
        if (!rendered.has(name))
          context.report({ node: node as never, messageId: "missing", data: { key, name } });
    };
    return listen(context, Object.fromEntries(ELEMENTS.map((type) => [type, check])));
  },
};
