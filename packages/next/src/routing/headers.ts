/**
 * The request header the middleware hands a Server Component the request's domain in (routing
 * contract 5.4): the CONFIGURED host of the request's domain (a token: never parsed for a scheme
 * or an authority; the server maps it back to `routing.domains` and takes the protocol from its
 * own rule), `""` for another host. The middleware replaces or removes a client's own value on
 * every response it continues; a request it does not see (a path its matcher skips) may carry
 * any value, which is then an unknown host.
 */
export const DOMAIN_HEADER = "x-comvi-domain";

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
