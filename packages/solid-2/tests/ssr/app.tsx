/** The components of the SSR tests, compiled once per side (vitest.config.ts). */
import { Show, Loading } from "solid-js";
import type { JSX } from "@solidjs/web";
import { I18nProvider, T, useI18n, type I18n } from "../../src";
import { useFormat } from "../../src/format";

export const Account = () => {
  const { t, isReady, isFetching } = useI18n("account");
  return <p>{isReady() ? (t("title") as string) : isFetching() ? "loading" : "unavailable"}</p>;
};

/** `useI18n()`: its flags read the configured namespaces (owner brief 2026-11-10). */
export const Global = () => {
  const { t, isReady, isFetching } = useI18n();
  return <p>{isReady() ? (t("hi") as string) : isFetching() ? "loading" : "unavailable"}</p>;
};

/** A page that reads its own namespace only. */
export const Shop = () => <p>{useI18n("shop").t("title") as string}</p>;

/** A component with keys after its useI18n: a server-only id would shift them. */
export const Keyed = () => {
  const { t } = useI18n("account");
  const { t: d, locale } = useI18n();
  return (
    <main lang={locale()}>
      <h1>{d("hi", { name: "Ann" }) as string}</h1>
      <Show when={true}>
        <h2>{t("title") as string}</h2>
      </Show>
      <p>
        <T i18nKey="terms" components={{ link: { component: "a", props: { href: "/t" } } }} />
      </p>
      <p>
        <T i18nKey="lines" components={{ br: "br" }} />
      </p>
    </main>
  );
};

/** An element after `useFormat()`: its hydration key counts what the hook created. */
export const Ago = () => {
  const { relative } = useFormat();
  return <p>{relative(880_000)}</p>;
};

export const Price = () => <p>{useFormat().number(1234.5)}</p>;

export const Lines = (p: { k: string }) => <T i18nKey={p.k} components={{ br: "br" }} />;

export const Empty = () => (
  <T i18nKey="m" components={{ p: (q: { children?: JSX.Element }) => <i>{q.children}</i> }} />
);

/** A parameter in `<T>` right under the provider, with no element around it. */
export const Bare = (p: { name: string }) => <T i18nKey="hi" name={p.name} />;

/**
 * Objects in a plain `{x}` (04.11.2026: always text). `{ t }` is the shape of a Solid server
 * template, which the server inserts as raw HTML; a JSX element is that shape on the server and
 * a DOM element in the browser.
 */
export const FORGED = { t: '<img src="x">' };
export const Forged = () => (
  <p>
    <T i18nKey="hi" {...{ name: FORGED }} />|
    {useI18n().t("hi", { name: FORGED } as never) as string}
  </p>
);
export const Node = () => (
  <p>
    <T i18nKey="hi" {...({ name: <b>x</b> } as object)} />|
    {useI18n().t("hi", { name: <b>x</b> } as never) as string}
  </p>
);

export const Provide = (p: { i18n: I18n; children: JSX.Element }) => (
  <I18nProvider i18n={p.i18n}>{p.children}</I18nProvider>
);

/** The app shape of a Solid server render: a Loading boundary above the provider. */
export const Page = (p: { i18n: I18n; children: JSX.Element }) => (
  <Loading fallback={<em>waiting</em>}>
    <I18nProvider i18n={p.i18n}>{p.children}</I18nProvider>
  </Loading>
);

/** A namespace of its own, asked for in the component's body. */
export const Block = (p: { ns: string }) => {
  const { t } = useI18n(p.ns);
  return <p>{t("title") as string}</p>;
};
/** Two siblings with a namespace each, directly under the provider and its boundary. */
export const Pair = (p: { i18n: I18n }) => (
  <Loading fallback={<em>waiting</em>}>
    <I18nProvider i18n={p.i18n}>
      <Block ns="one" />
      <Block ns="two" />
    </I18nProvider>
  </Loading>
);

/** `has()` alone reads the namespace. */
export const Has = () => {
  const { has } = useI18n("shop");
  return <p>{has("title") ? "has it" : "has it not"}</p>;
};

/** The first component of a process to use its namespace's bound `<T>`. */
export const Leak = () => {
  const { T: Bound } = useI18n("leak");
  return (
    <p>
      <Bound i18nKey="title" />
    </p>
  );
};

/** Reads another namespace once `shop` is in: a second render of its boundary changes the hook. */
export const Swap = (p: { i18n: I18n }) => {
  const ns = p.i18n.has("title", { ns: "shop" }) ? "detail" : "shop";
  const { t, isReady } = useI18n(ns);
  const text = isReady() ? (t("title") as string) : "not ready";
  return <p>{text}</p>;
};

/** A `<T>` that holds nothing, after a boundary whose component holds its namespace. */
export const Split = () => (
  <main>
    <Loading fallback={<em>waiting</em>}>
      <Shop />
    </Loading>
    <T i18nKey="title" ns="shop" />
  </main>
);

/** The provider above the boundary, the component directly in it. */
export const Above = (p: { i18n: I18n }) => (
  <I18nProvider i18n={p.i18n}>
    <Loading fallback={<em>waiting</em>}>
      <Block ns="shop" />
    </Loading>
  </I18nProvider>
);
/** The boundary above the provider, below the page's own markup. */
export const Below = (p: { i18n: I18n }) => (
  <main>
    <Loading fallback={<em>waiting</em>}>
      <I18nProvider i18n={p.i18n}>
        <Block ns="shop" />
      </I18nProvider>
    </Loading>
  </main>
);

/** A `<T>` that holds nothing, alone. */
export const Passive = () => <T i18nKey="title" ns="shop" />;
export const PassiveAbove = (p: { i18n: I18n }) => (
  <I18nProvider i18n={p.i18n}>
    <Loading fallback={<em>waiting</em>}>
      <Passive />
    </Loading>
  </I18nProvider>
);
export const PassiveBelow = (p: { i18n: I18n }) => (
  <Loading fallback={<em>waiting</em>}>
    <I18nProvider i18n={p.i18n}>
      <Passive />
    </I18nProvider>
  </Loading>
);
/** A namespace named in the options only, which no hook here covers. */
const Other = () => <p>{useI18n("default").t("title", { ns: "shop" }) as string}</p>;
export const OptionAbove = (p: { i18n: I18n }) => (
  <I18nProvider i18n={p.i18n}>
    <Loading fallback={<em>waiting</em>}>
      <Other />
    </Loading>
  </I18nProvider>
);

/** The same `<T>` before the boundary: nothing has asked for its namespace when it renders. */
export const Leading = () => (
  <main>
    <T i18nKey="title" ns="shop" />
    <Loading fallback={<em>waiting</em>}>
      <Shop />
    </Loading>
  </main>
);
/** As `Leading`, with the namespace held above both. */
export const Held = () => {
  useI18n("shop");
  return <Leading />;
};

/** A namespace the hook does not hold, read through the `ns` option beside its holder. */
export const Option = () => {
  const { t, has } = useI18n();
  return (
    <main>
      <Shop />
      <p>{t("title", { ns: "shop" }) as string}</p>
      <p>{has("title", { ns: "shop" }) ? "has it" : "has it not"}</p>
    </main>
  );
};
/** `t` and `has` given an options object that only inherits `ns`: the core ignores it. */
export const Inherited = () => {
  const { t, has } = useI18n("shop");
  const o = Object.create({ ns: "other" }) as { ns?: string };
  return (
    <p>
      {t("title", o) as string}|{has("title", o) ? "has it" : "has it not"}
    </p>
  );
};
export const Fetching = () => <p>{useI18n("shop").isFetching() ? "busy" : "idle"}</p>;
export const Fallback = () => <p>{useI18n("shop").isFallback() ? "fallback" : "own"}</p>;
/** The configured namespaces' flags in the JSX, the provider above the boundary. */
export const Flags = (p: { i18n: I18n }) => (
  <I18nProvider i18n={p.i18n}>
    <Loading fallback={<em>waiting</em>}>
      <Global />
    </Loading>
  </I18nProvider>
);
/** Keeps `o` reachable for as long as the render is. */
export const Keeps = (p: { o: object }) => {
  const { t } = useI18n("shop");
  return <p title={p.o ? "o" : ""}>{[t("title") as string, p.o ? "" : "!"]}</p>;
};
