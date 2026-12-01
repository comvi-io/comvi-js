/**
 * THE naming rule of the routes the module generates (design note C.2) and its parse, from
 * the end. The module names its clones with it at build time; without `comvi.pathnames` the
 * runtime carries no name table and derives a clone's name with it too.
 */

/** The route of a page in a locale: the source name, with `___<locale>` on a prefixed clone. */
export const routeNameOf = (source: string, locale: string, prefixed: boolean): string =>
  prefixed ? source + "___" + locale : source;

/**
 * The parts of a route name, read from the END: `___default`, then `___<L>` for a configured
 * locale; the rest is the source name, whatever it contains.
 */
export function parseRouteName(
  name: string,
  locales: readonly string[],
): { source: string; locale?: string; unprefixed: boolean } {
  const unprefixed = name.endsWith("___default");
  const rest = unprefixed ? name.slice(0, -10) : name;
  for (const locale of locales) {
    if (rest.endsWith("___" + locale))
      return { source: rest.slice(0, -locale.length - 3), locale, unprefixed };
  }
  return { source: name, unprefixed: false };
}
