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
    expect(seen).toEqual([["a\\u001b]0;x\\u0007", 3], ["✗ \\u001b[31mred\nline"]]);
  });
});
