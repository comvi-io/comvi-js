/**
 * Text from the server (key, locale and namespace names, error bodies, a project name) is
 * printed to a terminal: a control character in it (ESC, BEL, CSI, CR) could rewrite the screen
 * or hide a line. `printable` escapes every C0 and C1 control character as `\u00XX`; with
 * `lines` it keeps `\n` and `\t`, for the CLI's own multi-line messages.
 */
export function printable(text: string, lines = false): string {
  let out = "";
  for (const c of text) {
    const n = c.charCodeAt(0);
    const control = n < 0x20 ? !(lines && (n === 10 || n === 9)) : n >= 0x7f && n <= 0x9f;
    out += control ? "\\u" + n.toString(16).padStart(4, "0") : c;
  }
  return out;
}

type Print = (...args: unknown[]) => void;

/**
 * The CLI binary's console: every string it prints goes through {@link printable} (lines
 * kept), so no server-supplied text reaches the terminal with a control sequence, whatever
 * command prints it.
 */
export function guardConsole(target: { log: Print; error: Print; warn: Print; info: Print }): void {
  for (const name of ["log", "error", "warn", "info"] as const) {
    const print = target[name];
    // once per function: a second call (another command, a test's new spy) wraps only the new one
    if ((print as { [GUARDED]?: true })[GUARDED]) continue;
    const guarded = (...args: unknown[]) =>
      print.apply(
        target,
        args.map((a) => (typeof a === "string" ? printable(a, true) : a)),
      );
    (guarded as { [GUARDED]?: true })[GUARDED] = true;
    target[name] = guarded;
  }
}

const GUARDED = Symbol("printable");
