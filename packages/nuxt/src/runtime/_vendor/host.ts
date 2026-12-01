// GENERATED from packages/locale-routing/src/host.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
/**
 * The host a request is for: `Host`, or the first value of `X-Forwarded-Host` only with
 * `trustForwardedHost: true` (else a client could choose where a redirect goes). Lower case,
 * trimmed; `undefined` when the header is absent. The one helper both adapters call.
 */
export function requestHost(
  host: string | null | undefined,
  forwardedHost: string | null | undefined,
  trustForwardedHost: boolean | undefined,
): string | undefined {
  // an empty first forwarded value (`, b.test`) is no value: `Host` (review N4)
  const forwarded = trustForwardedHost && forwardedHost ? forwardedHost.split(",")[0]!.trim() : "";
  return (forwarded || (host || "").trim()).toLowerCase() || undefined;
}
