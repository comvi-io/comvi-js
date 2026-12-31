/** Server half: `generate: "ssr"` against Solid's server build. */
import { Loading } from "solid-js";
import { renderToStream, renderToString } from "@solidjs/web";
import type { JSX } from "@solidjs/web";
import { I18nProvider, type I18n } from "../../src";
import {
  Above,
  Account,
  Ago,
  Bare,
  Below,
  Empty,
  Fallback,
  Fetching,
  Flags,
  Forged,
  Global,
  Has,
  Held,
  Inherited,
  Keeps,
  Keyed,
  Leading,
  Leak,
  Lines,
  Node,
  Option,
  OptionAbove,
  Page,
  Passive,
  PassiveAbove,
  PassiveBelow,
  Pair,
  Price,
  Provide,
  Shop,
  Split,
  Swap,
} from "./app";

const views: Record<string, (q: Record<string, string>) => JSX.Element> = {
  account: () => <Account />,
  ago: () => <Ago />,
  bare: (q) => <Bare name={q.name!} />,
  empty: () => <Empty />,
  fallback: () => <Fallback />,
  fetching: () => <Fetching />,
  forged: () => <Forged />,
  global: () => <Global />,
  inherited: () => <Inherited />,
  keyed: () => <Keyed />,
  has: () => <Has />,
  held: () => <Held />,
  leading: () => <Leading />,
  leak: () => <Leak />,
  lines: (q) => <Lines k={q.k!} />,
  node: () => <Node />,
  option: () => <Option />,
  passive: () => <Passive />,
  price: () => <Price />,
  shop: () => <Shop />,
  split: () => <Split />,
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

/** Whole pages, provider and boundary included. */
const pages: Record<string, (p: { i18n: I18n }) => JSX.Element> = {
  above: Above,
  below: Below,
  flags: Flags,
  optionAbove: OptionAbove,
  pair: Pair,
  passiveAbove: PassiveAbove,
  passiveBelow: PassiveBelow,
  swap: (p) => (
    <Provide i18n={p.i18n}>
      <Loading fallback={<em>waiting</em>}>
        <Swap i18n={p.i18n} />
      </Loading>
    </Provide>
  ),
};

/** A piped stream, as a Node server writes one: its chunks as they are flushed, and an abort. */
export const piped = (i18n: I18n, view: string, keeps?: object) => {
  const Whole = pages[view];
  const chunks: string[] = [];
  let close = () => {};
  const done = new Promise<void>((end) =>
    renderToStream(() =>
      keeps ? (
        <Provide i18n={i18n}>
          <Keeps o={keeps} />
        </Provide>
      ) : Whole ? (
        <Whole i18n={i18n} />
      ) : (
        <Provide i18n={i18n}>{views[view]!({})}</Provide>
      ),
    ).pipe({
      write: (chunk: string) => void chunks.push(chunk),
      end,
      once: (_: string, f: () => void) => void (close = f),
    } as never),
  );
  /** The client went away. */
  return { chunks, done, abort: () => close() };
};
