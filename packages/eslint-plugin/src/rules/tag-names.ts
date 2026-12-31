/**
 * What a `<T>` renders a tag with, against the tags of its message: a slot, a snippet or an entry
 * of an inline `components` map named after no tag renders nothing.
 *
 * Read from the catalogs and not from the generated types: those know the source language only,
 * and a check of names in the types made correct wrappers around `<T>` fail to compile. Only what
 * the code states is judged: a key, a namespace or a map it does not spell out is let through.
 */
import type { Rule } from "eslint";
import { bare, listen, texts, type Context, type Node } from "../ast";
import { readCatalogs, type CatalogOptions, type MessageTags } from "../catalogs";
import { namespacesOf, translation } from "../comvi";
import { element, ELEMENTS, type Attribute, type Element } from "../markup";
import { docs } from "./docs";

interface Options extends CatalogOptions {
  requireAll?: boolean;
}

/** Vue reads every attribute name camelized. */
const camelize = (name: string) => name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());

/** The texts an attribute can have; `undefined` for what the code does not say. */
const values = (context: Context, attribute: Attribute): string[] | undefined =>
  attribute.expression
    ? texts(context, attribute.expression)
    : attribute.text === undefined
      ? undefined
      : [attribute.text];

/** The entries of an inline `components` map, and whether they are all of it. */
function entries(map: Node | undefined): { names: Attribute[]; all: boolean } {
  const node = map && bare(map);
  if (node?.type !== "ObjectExpression") return { names: [], all: false };
  const out = { names: [] as Attribute[], all: true };
  for (const p of node.properties as Node[]) {
    if (p.type !== "Property" || (p.computed && p.key.type !== "Literal")) out.all = false;
    // `link: undefined` leaves the tag to its slot.
    else if (p.value.type !== "Identifier" || p.value.name !== "undefined")
      out.names.push({ name: p.key.name ?? String(p.key.value), node: p.key });
  }
  return out;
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
    const messagesOf = (read: Element, defaults: string[] | undefined) => {
      const named = (name: string) =>
        read.attributes.find((a) => a.name && camelize(a.name) === name);
      const key = named("i18nKey");
      const ns = named("ns");
      const keys = key && values(context, key);
      const namespaces = !ns
        ? defaults
        : ns.expression
          ? namespacesOf(context, ns.expression)
          : [ns.text || "default"];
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
        messages = messagesOf(read, t.namespaces);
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
      const { names, all } = map ? entries(map.expression) : { names: [], all: true };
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

      const attributes = read.attributes.map((a) => a.name);
      if (
        !options.requireAll ||
        !all ||
        [...given.map((g) => g.name), ...attributes].includes(undefined)
      )
        return;
      const rendered = new Set([
        ...given.map((g) => g.name),
        ...attributes,
        ...attributes.map((name) => camelize(name!)),
      ]);
      for (const name of tags)
        if (!rendered.has(name))
          context.report({ node: node as never, messageId: "missing", data: { key, name } });
    };
    return listen(context, Object.fromEntries(ELEMENTS.map((type) => [type, check])));
  },
};
