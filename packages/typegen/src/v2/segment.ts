/**
 * The one rule for a namespace or locale segment of a catalog path, shared by the reader
 * (`LocalSource`: the type generator, Vite, Next and Nuxt) and the CLI's `pull`, `push`,
 * `translate` and `check`, so a file one of them reads is a file every one of them reads.
 * Only what makes a path unsafe or hidden is refused: the platform allows any other name.
 */

/**
 * A C0 control character or DEL. Written as a scan rather than a regular expression
 * because a control character inside a regex literal is itself unreadable (and
 * `no-control-regex` refuses it); a surrogate pair reports its high surrogate, which is
 * never a control character.
 */
function hasControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/** Why `value` cannot be a path segment (a leading dot covers `.`, `..` and hidden names). */
export function unsafePathSegmentReason(value: string): string | undefined {
  if (value === "") return "it is empty";
  if (value.includes("/") || value.includes("\\")) return "it contains a path separator";
  if (hasControlCharacter(value)) return "it contains a control character";
  if (value.startsWith(".")) return "it starts with a dot";
  return undefined;
}
