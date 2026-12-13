import { describe, expect, it } from "vitest";
import { scrubUrls } from "../src/v2/url";

/** The pattern scrubUrls used for `scheme://…` before it was a scan (CodeQL js/polynomial-redos). */
const PREVIOUS = (text: string): string =>
  text
    .replace(/[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]*/gi, "<url>")
    .replace(/(^|[\s:="'([])\/[^\s"'<>)\]]*/g, "$1<path>")
    .replace(/[?&][^\s"'<>=&?]+=[^\s"'<>]*/g, "<query>");

describe("scrubUrls", () => {
  it("replaces what the previous pattern replaced, on 20 000 seeded random texts", () => {
    const alphabet = "aZh1+.-:/ ?&=\"'<>()[]_x";
    let seed = 42;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31);
    for (let n = 0; n < 20_000; n++) {
      let text = "";
      for (let k = next() % 24; k > 0; k--) text += alphabet[next() % alphabet.length];
      expect(scrubUrls(text), JSON.stringify(text)).toBe(PREVIOUS(text));
    }
  });

  it("replaces URLs of any scheme, keeping the text around them", () => {
    expect(scrubUrls("see:https://a.test/x?t=1, ftp://b.test and Ws+1.x-y://c d")).toBe(
      "see:<url> <url> and <url> d",
    );
  });

  // A server's error text is untrusted: each of these used to take quadratic time.
  it.each([
    ["letters without ://", "a".repeat(50_000), "a".repeat(50_000)],
    ["a URL that never ends", `https://${"a".repeat(50_000)}`, "<url>"],
    ["schemes cut short", "a:/".repeat(17_000), "a:<path>"],
    ["empty schemes", "1://".repeat(12_500), "1:<path>"],
    ["paths", "(/".repeat(25_000), "(<path>"],
    ["queries without a value", "?a".repeat(25_000), "?a".repeat(25_000)],
  ])("scrubs %s, about 50 000 characters, within a second", (_label, text, scrubbed) => {
    const started = performance.now();
    expect(scrubUrls(text)).toBe(scrubbed);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
