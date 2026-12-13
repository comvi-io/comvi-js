import { describe, expect, it } from "vitest";
import { scrubUrls } from "../src/v2/url";

/**
 * The patterns scrubUrls used before the scheme scan (CodeQL js/polynomial-redos). Since then a
 * path also takes the `)` and `]` in it, so the random texts below hold neither.
 */
const PREVIOUS = (text: string): string =>
  text
    .replace(/[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]*/gi, "<url>")
    .replace(/(^|[\s:="'([])\/[^\s"'<>)\]]*/g, "$1<path>")
    .replace(/[?&][^\s"'<>=&?]+=[^\s"'<>]*/g, "<query>");

describe("scrubUrls", () => {
  it("replaces what the previous pattern replaced, on 20 000 seeded random texts", () => {
    const alphabet = "aZh1+.-:/ ?&=\"'<>([_x";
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

  // CodeRabbit: a `)` or `]` inside a path left its tail, secret and all.
  it.each([
    ["Route GET:/gw/a)tail-secret/v1/translations not found", "Route GET:<path> not found"],
    ["Route GET:/gw/a]tail-secret/v1/x not found", "Route GET:<path> not found"],
    ["Route GET:/gw/(a)s3cret not found", "Route GET:<path> not found"],
    ["Wrong address (see /docs).", "Wrong address (see <path>"],
    ["Wrong address (see /docs)", "Wrong address (see <path>)"],
    ["Wrong address [see /docs/a)b]", "Wrong address [see <path>]"],
  ])("takes the whole path token out: %s", (text, scrubbed) => {
    expect(scrubUrls(text)).toBe(scrubbed);
  });

  // CodeRabbit: a server may repeat one parameter of the request's query, with no `?` or `&`.
  it.each([
    ["https://api.test/v1/project?token=s3cret", "Bad token=s3cret.", "Bad <query>."],
    [
      "https://api.test/v1/translations?token=s3cret&locales=en%2Cde&namespaces=admin",
      "Bad token=s3cret for locales=en,de and namespaces=admin",
      "Bad <query> for <query> and <query>",
    ],
    // Decoded, the value holds `&x=y`: the whole pair goes before the generic query pass.
    [
      "https://api.test/gw?token=abc%26x%3Dy&v=1",
      "Bad token=abc&x=y and v=1",
      "Bad <query> and <query>",
    ],
    ["https://api.test/gw?token=abc%26x%3Dy&v=1", "Bad /gw?token=abc&x=y", "Bad <path>"],
  ])("takes each name=value of the request's query out: %s", (url, text, scrubbed) => {
    expect(scrubUrls(text, url)).toBe(scrubbed);
  });

  it("leaves name=value pairs the request did not send", () => {
    expect(scrubUrls("limit=5 reached", "https://api.test/v1/x?token=s3cret")).toBe(
      "limit=5 reached",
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
