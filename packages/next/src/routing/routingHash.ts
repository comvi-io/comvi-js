/**
 * INTERNAL: a short hash of a routing as data (its JSON without `use` and `domains`, which the
 * generated module leaves out). `withComvi()` writes it into the routing module it generates for
 * `next dev`; the development server computes it from the routing it renders with, so the
 * browser can tell that the generated module is stale (FNV-1a, 32 bits: a change detector, not
 * a digest).
 */
export function routingHash(routing: object): string {
  const { use: _use, domains: _domains, ...data } = routing as Record<string, unknown>;
  const json = JSON.stringify(data);
  let hash = 0x811c9dc5;
  for (let i = 0; i < json.length; i++) {
    hash ^= json.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}
