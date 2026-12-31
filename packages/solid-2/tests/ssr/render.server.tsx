/** Server half: `generate: "ssr"` against Solid's server build. */
import { renderToStream, renderToString } from "@solidjs/web";
import type { JSX } from "@solidjs/web";
import { I18nProvider, type I18n } from "../../src";
import {
  Account,
  Ago,
  Bare,
  Empty,
  Forged,
  Global,
  Keyed,
  Lines,
  Node,
  Page,
  Price,
  Provide,
  Shop,
} from "./app";

const views: Record<string, (q: Record<string, string>) => JSX.Element> = {
  account: () => <Account />,
  ago: () => <Ago />,
  bare: (q) => <Bare name={q.name!} />,
  empty: () => <Empty />,
  forged: () => <Forged />,
  global: () => <Global />,
  keyed: () => <Keyed />,
  lines: (q) => <Lines k={q.k!} />,
  node: () => <Node />,
  price: () => <Price />,
  shop: () => <Shop />,
};

/** `renderToString` under a provider: nothing waits. */
export const sync = (i18n: I18n, view: string, q: Record<string, string> = {}) =>
  renderToString(() => <Provide i18n={i18n}>{views[view]!(q)}</Provide>);

/** `renderToString` with `loading` set: a server is never gated. */
export const syncGated = (i18n: I18n) =>
  renderToString(() => (
    <I18nProvider i18n={i18n} loading="gate">
      <Account />
    </I18nProvider>
  ));

/** The sync render with a Loading boundary. */
export const syncPage = (i18n: I18n, view: string) =>
  renderToString(() => <Page i18n={i18n}>{views[view]!({})}</Page>);

/** An awaited `renderToStream` under a Loading boundary: what a server render awaits. */
export const page = async (i18n: I18n, view: string): Promise<string> =>
  await renderToStream(() => <Page i18n={i18n}>{views[view]!({})}</Page>);

/** An awaited `renderToStream` with no boundary. */
export const noBoundary = async (i18n: I18n, view: string): Promise<string> =>
  await renderToStream(() => <Provide i18n={i18n}>{views[view]!({})}</Provide>);
