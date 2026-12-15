import type { H3Event } from "h3";
import type { I18n } from "@comvi/core";

/**
 * The server instances of one request, on its own `event.context`: the page's (the plugin
 * reaches the same object as `nuxtApp.ssrContext.event.context`) and `useTranslation`'s.
 * The module's Nitro plugin ends them with the request. An in-process sub-request is its
 * own event with its own context, so it never shares or ends its caller's instances.
 */
const KEY = "__comvi";

type Context = Record<string, Set<I18n> | undefined>;

export function track<T extends I18n>(event: H3Event, i18n: T): T {
  const context = event.context as Context;
  (context[KEY] ||= new Set()).add(i18n);
  return i18n;
}

/**
 * Whether `event` is an in-process sub-request made by a server instance's loader:
 * Nitro passes the caller's `event.context` (`event.$fetch`) to the sub-request as
 * `node.req.__unenv__`. An outside request cannot set it, so it can never pass.
 */
export function fromInstance(event: H3Event): boolean {
  return !!caller(event)?.[KEY];
}

const NESTED = "__comviNested";

/**
 * Whether `event` is a sub-request of a server instance whose page was itself rendered for
 * such a sub-request (`markNested`): a loader that requests a URL of the app no server route
 * answers, without `x-comvi-catalog`, nests so without end.
 */
export function fromNested(event: H3Event): boolean {
  return !!caller(event)?.[NESTED];
}

/** Marks the page render of a server instance's sub-request, for `fromNested`. */
export function markNested(event: H3Event): void {
  if (fromInstance(event)) (event.context as Record<string, unknown>)[NESTED] = true;
}

function caller(event: H3Event): Record<string, unknown> | undefined {
  return (event.node?.req as { __unenv__?: Record<string, unknown> } | undefined)?.__unenv__;
}

/** Destroys every instance of `event`'s request (idempotent: `destroy()` is, and the set empties). */
export function end(event: H3Event | undefined): void {
  const set = (event?.context as Context | undefined)?.[KEY];
  if (!set) return;
  for (const i18n of set) i18n.destroy();
  set.clear();
}
