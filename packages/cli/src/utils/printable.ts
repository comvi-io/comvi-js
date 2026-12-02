import { inspect } from "node:util";

/**
 * Text from the server (key, locale and namespace names, error bodies, a project name) is
 * printed to a terminal: a control character in it (ESC, BEL, CSI, CR) could rewrite the screen
 * or hide a line, and a bidirectional control (U+202A–U+202E, U+2066–U+2069, U+200E, U+200F,
 * U+061C) can reorder what it shows. `printable` escapes each as `\uXXXX`; with `lines` it keeps
 * `\n` and `\t`, for the CLI's own multi-line messages.
 */
export function printable(text: string, lines = false): string {
  let out = "";
  for (const c of text) {
    const n = c.charCodeAt(0);
    const control =
      n < 0x20
        ? !(lines && (n === 10 || n === 9))
        : (n >= 0x7f && n <= 0x9f) ||
          (n >= 0x202a && n <= 0x202e) ||
          (n >= 0x2066 && n <= 0x2069) ||
          n === 0x200e ||
          n === 0x200f ||
          n === 0x061c;
    out += control ? "\\u" + n.toString(16).padStart(4, "0") : c;
  }
  return out;
}

type Print = (...args: unknown[]) => void;

/**
 * The CLI binary's console: everything it prints goes through {@link printable} (lines kept):
 * a string as it is, any other argument (an Error, an object) as Node would format it, so no
 * server-supplied text reaches the terminal with a control sequence, whatever command prints it.
 */
export function guardConsole(target: { log: Print; error: Print; warn: Print; info: Print }): void {
  for (const name of ["log", "error", "warn", "info"] as const) {
    const print = target[name];
    // once per function: a second call (another command, a test's new spy) wraps only the new one
    if ((print as { [GUARDED]?: true })[GUARDED]) continue;
    const guarded = (...args: unknown[]) =>
      print.apply(
        target,
        args.map((a) => printable(typeof a === "string" ? a : inspect(a), true)),
      );
    (guarded as { [GUARDED]?: true })[GUARDED] = true;
    target[name] = guarded;
  }
}

const GUARDED = Symbol("printable");
