import { describe, expect, it } from "vitest";
import { guardConsole, printable } from "../src/utils/printable";

/** Release security review L2: server-supplied text never reaches the terminal raw. */
describe("printable", () => {
  it("escapes C0 and C1 control characters; with lines, keeps \\n and \\t", () => {
    const hostile = "key\x1b[2J\x07\x9b31m\r\nnext\tcol\x00";
    expect(printable(hostile)).toBe(
      "key\\u001b[2J\\u0007\\u009b31m\\u000d\\u000anext\\u0009col\\u0000",
    );
    expect(printable(hostile, true)).toBe(
      "key\\u001b[2J\\u0007\\u009b31m\\u000d\nnext\tcol\\u0000",
    );
    expect(printable("plain ü 名")).toBe("plain ü 名");
  });
  it("guardConsole escapes every string argument of log, error, warn and info", () => {
    const seen: unknown[][] = [];
    const fake = {
      log: (...a: unknown[]) => seen.push(a),
      error: (...a: unknown[]) => seen.push(a),
      warn: (...a: unknown[]) => seen.push(a),
      info: (...a: unknown[]) => seen.push(a),
    };
    guardConsole(fake);
    fake.log("a\x1b]0;x\x07", 3);
    fake.error("✗ \x1b[31mred\nline");
    expect(seen).toEqual([["a\\u001b]0;x\\u0007", "3"], ["✗ \\u001b[31mred\nline"]]);
  });
  it("escapes the bidirectional controls that reorder what a terminal shows (Trojan Source)", () => {
    const bidi = "\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069\u200e\u200f\u061c";
    expect(printable(`a${bidi}b`)).toBe(
      "a" +
        [...bidi].map((c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")).join("") +
        "b",
    );
  });
  it("guardConsole escapes what an Error or an object prints too, not only a string argument", () => {
    const seen: unknown[][] = [];
    const fake = {
      log: (...a: unknown[]) => seen.push(a),
      error: (...a: unknown[]) => seen.push(a),
      warn: (...a: unknown[]) => seen.push(a),
      info: (...a: unknown[]) => seen.push(a),
    };
    guardConsole(fake);
    fake.error(new Error("server said \x1b[2J"));
    fake.log({ name: "k\x07" });
    const printed = seen.map((a) => a.join(" "));
    const control = (t: string) =>
      [...t].some((c) => {
        const n = c.charCodeAt(0);
        return (n < 0x20 && n !== 10 && n !== 9) || (n >= 0x7f && n <= 0x9f);
      });
    expect(printed.some(control)).toBe(false);
    expect(printed[0]).toContain("server said \\u001b[2J");
  });
});
