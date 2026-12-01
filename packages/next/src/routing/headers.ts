/**
 * The request header the middleware hands a Server Component the request's domain in (routing
 * contract 5.4): the origin (`https://example.de`) when the host is a configured domain, `""`
 * for another host (a client's own value is replaced); absent without `domains`. Read by the
 * server `<I18nProvider>` for the links it renders.
 */
export const ORIGIN_HEADER = "x-comvi-origin";

/**
 * The deployment base path Next inlines into its bundles (`basePath` in next.config). A neutral
 * module (not `"use client"`), so a Server Component calls it too.
 */
export function basePath(): string {
  const base = typeof process === "undefined" ? undefined : process.env.__NEXT_ROUTER_BASEPATH;
  return base ? base.replace(/\/+$/, "") : "";
}

/**
 * The protocol of an absolute URL a server helper writes with domains (5.4): `https:`; in
 * development `http:` (Next's dev server), which no request tells a helper without one.
 */
export const helperProtocol = (): string =>
  process.env.NODE_ENV === "development" ? "http:" : "https:";
