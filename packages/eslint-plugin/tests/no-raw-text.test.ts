import { noRawText } from "../src/rules/no-raw-text";
import { inJsx, inSvelte, inVue, jsx, svelte, vue } from "./tester";

const raw = (text: string) => ({
  message: `Text that is not translated: "${text}". Use t() or <T>.`,
});

jsx.run("no-raw-text in JSX", noRawText, {
  valid: [
    inJsx(
      "a param of the T of a namespace import's useI18n()",
      'import * as comvi from "@comvi/react"; const { T } = comvi.useI18n(); <T i18nKey="a" title="Dr" />',
    ),

    inJsx(
      "params of a T written again",
      `import { useI18n } from "@comvi/react"; let { T: Rich } = useI18n("shop"); Rich = useI18n().T; <Rich i18nKey="a" title="Dr" />`,
    ),
    inJsx(
      "params of a T beside a type import",
      `import type { T } from "./types"; import { useI18n } from "@comvi/react"; const { T } = useI18n(); <T i18nKey="a" title="Dr" />`,
    ),
    inJsx(
      "a value that is hidden at times",
      `<input type={on ? "submit" : "hidden"} value={on ? t("a") : "internal"} />`,
    ),
    inJsx("a script", "<Script id='x'>{`window.dataLayer = [];`}</Script>"),
    inJsx(
      "attributes in braces",
      `<><p translate={"no"}>Acme</p><input type={"text"} value="Hello" /></>`,
    ),
    {
      ...inJsx("no attributes", `<><p title="Hello" /><input type="submit" value="Send" /></>`),
      options: [{ attributes: [] }],
    },
    inJsx(
      "params of T in a generic component",
      `import { T } from "@comvi/react"; function Row<T>(p: T) { return <T i18nKey="a" title="Dr" />; }`,
    ),
    inJsx("translated", `<h1 title={t("a")}>{t("b", { name: "Alice" })}</h1>`),
    inJsx("no letters", `<p>{a} · 100% — &nbsp;{" "}→ {"•"}</p>`),
    inJsx("code", `<pre>npm install</pre>`),
    inJsx("inside code", `<code>{on ? <b>npm</b> : "yarn"}</code>`),
    inJsx(`translate="no"`, `<p translate="no"><b title="Acme">Acme</b></p>`),
    inJsx("attributes nobody reads", `<p className="big red" id="top" data-x="Hello">{1}</p>`),
    inJsx("params of <T>", `import { T } from "@comvi/react"; <T i18nKey="a" title="Dr" />`),
    inJsx(
      "a string that is no text of the page",
      `<p className={on ? "big" : "small"}>{a === "Open" && b}{f("Hello")}</p>`,
    ),
    inJsx("an input's value", `<input type="text" value="Hello" />`),
    { ...inJsx("ignoreText", `<p>Comvi</p>`), options: [{ ignoreText: ["^Comvi$"] }] },
    { ...inJsx("ignoreElements", `<Code>Hello</Code>`), options: [{ ignoreElements: ["Code"] }] },
    {
      ...inJsx("attributes replaces the list", `<p title="Hello" />`),
      options: [{ attributes: ["heading"] }],
    },
  ],
  invalid: [
    {
      ...inJsx("a choice inside a template", '<p>{`${n} ${on ? "Yes" : t("no")}`}</p>'),
      errors: [raw("Yes")],
    },
    {
      ...inJsx(
        "translate=yes inside translate=no",
        `<p translate="no">Comvi <b translate="yes">Hello</b></p>`,
      ),
      errors: [raw("Hello")],
    },

    {
      ...inJsx("a submit button in braces", `<input type={"submit"} value="Send" />`),
      errors: [raw("Send")],
    },
    {
      ...inJsx("text", `<h1>\n  Hello\n  world\n</h1>`),
      errors: [{ ...raw("Hello world"), line: 2, column: 3, endLine: 3, endColumn: 8 }],
    },
    { ...inJsx("text of another script", `<p>Привіт</p>`), errors: [raw("Привіт")] },
    { ...inJsx("a fragment", `<>Hello</>`), errors: [raw("Hello")] },
    { ...inJsx("beside an expression", `<p>Hello, {name}!</p>`), errors: [raw("Hello,")] },
    { ...inJsx("a string in braces", `<p>{"Hello"}</p>`), errors: [raw("Hello")] },
    { ...inJsx("a template", "<p>{`Hello, ${name}`}</p>"), errors: [raw("Hello,")] },
    { ...inJsx("a choice", `<p>{on ? "Yes" : "No"}</p>`), errors: [raw("Yes"), raw("No")] },
    { ...inJsx("a condition", `<p>{on && "Yes"}</p>`), errors: [raw("Yes")] },
    { ...inJsx("a default", `<p>{name || "Guest"}</p>`), errors: [raw("Guest")] },
    { ...inJsx("a sum", `<p>{"Hello " + name}</p>`), errors: [raw("Hello")] },
    {
      ...inJsx(
        "attributes people read",
        `<img alt="A cat" title={"Cat"} aria-label={on ? "On" : t("a")} />`,
      ),
      errors: [raw("A cat"), raw("Cat"), raw("On")],
    },
    { ...inJsx("a prop of a component", `<Field label="Name" />`), errors: [raw("Name")] },
    { ...inJsx("a submit button", `<input type="submit" value="Send" />`), errors: [raw("Send")] },
    {
      ...inJsx(
        "what renders a tag",
        `import { T } from "@comvi/react"; <T i18nKey="a" b={() => <b>Hello</b>} />`,
      ),
      errors: [raw("Hello")],
    },
    {
      ...inJsx("a long text", `<p>One two three four five six seven eight nine ten</p>`),
      errors: [raw("One two three four five six seven eight…")],
    },
    {
      ...inJsx("attributes of the app's own", `<p heading="Hello" />`),
      options: [{ attributes: ["heading"] }],
      errors: [raw("Hello")],
    },
  ],
});

vue.run("no-raw-text in Vue", noRawText, {
  valid: [
    inVue(
      "translated",
      `<template><h1 :title="t('a')" class="big">{{ $t("b") }} {{ a === 'Open' }}</h1></template>`,
    ),
    inVue(
      "no text",
      `<template><p :class="on ? 'big' : 'small'" @click="f('Hello')">&nbsp;·</p></template>`,
    ),
    inVue(`translate="no"`, `<template><p translate="no">Acme</p></template>`),
    inVue("params of <T>", `<template><T i18n-key="a" title="Dr" /></template>`),
    inVue(
      "a script and a style",
      `<script>const a = "Hello"</script><style>p { color: red }</style>`,
    ),
  ],
  invalid: [
    {
      ...inVue("text", `<template><h1>Hello</h1></template>`),
      errors: [{ ...raw("Hello"), line: 1, column: 15 }],
    },
    {
      ...inVue("braces", `<template><p>{{ on ? "Yes" : t("a") }}</p></template>`),
      errors: [raw("Yes")],
    },
    {
      ...inVue("attributes", `<template><img alt="A cat" :title="'Cat'" /></template>`),
      errors: [raw("A cat"), raw("Cat")],
    },
    {
      ...inVue(
        "a slot of <T>",
        `<template><T i18n-key="a"><template #b>Hello</template></T></template>`,
      ),
      errors: [raw("Hello")],
    },
  ],
});

svelte.run("no-raw-text in Svelte", noRawText, {
  valid: [
    inSvelte("translated", `<h1 title={ui.t("a")} class="big">{ui.t("b")}</h1>`),
    inSvelte("code and style", `<code>npm</code><style>p { color: red }</style>`),
    inSvelte(
      "an expression in an attribute nobody reads",
      `<p class="big {on ? 'red' : 'blue'}"></p>`,
    ),
  ],
  invalid: [
    {
      ...inSvelte(
        "a choice in an attribute with text",
        `<p title="{n} {on ? 'Yes' : t('no')}"></p>`,
      ),
      errors: [raw("Yes")],
    },

    { ...inSvelte("text at the top", `Hello`), errors: [raw("Hello")] },
    {
      ...inSvelte("text in a block", `{#if on}<p>Hello</p>{:else}Bye{/if}`),
      errors: [raw("Hello"), raw("Bye")],
    },
    { ...inSvelte("a snippet", `{#snippet row()}Hello{/snippet}`), errors: [raw("Hello")] },
    { ...inSvelte("braces", `<p>{on ? "Yes" : "No"}</p>`), errors: [raw("Yes"), raw("No")] },
    {
      ...inSvelte("attributes", `<img alt="A cat" title="Hi {name}" />`),
      errors: [raw("A cat"), raw("Hi")],
    },
  ],
});
