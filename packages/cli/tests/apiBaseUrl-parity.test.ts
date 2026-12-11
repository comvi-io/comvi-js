import { describe, expect, it } from "vitest";
import { isApiUrl } from "../src/core/apiBaseUrl";

// The type generator's source, loaded at run time: it is another package's file, outside this
// package's TypeScript project.
const PLATFORM = new URL("../../typegen/src/v2/platform.ts", import.meta.url).href;
const { PlatformSource } = (await import(/* @vite-ignore */ PLATFORM)) as {
  PlatformSource: new (o: { apiKey: string; apiBaseUrl: string }) => unknown;
};

/**
 * The API key goes to the API base URL from two places, the CLI (`isApiUrl`) and the type
 * generator's platform source (inlined into this package and the framework plugins): one rule,
 * pinned here over the same corpus, so neither can accept a URL the other refuses.
 */
const CORPUS = [
  "https://api.comvi.io",
  "HTTPS://API.TEST.COM/v1",
  "http://localhost:3000/",
  "http://127.0.0.1:8080",
  "http://[::1]:3000",
  "https://tms.example.com:8443/api",
  "",
  "api.comvi.io",
  "not a url",
  "ftp://api.comvi.io",
  "file:///etc/passwd",
  "javascript:1",
  "http://api.comvi.io",
  "http://evil.test",
  "http://localhost.evil.test",
  "http://localhost@evil.test",
  "http://127.0.0.2",
  "http://0.0.0.0",
  "http://[::ffff:127.0.0.1]",
  "https://user:pass@api.comvi.io",
  "https://user@api.comvi.io",
  "http://LOCALHOST:1",
];

describe("the API base URL rule: the CLI and the type generator agree", () => {
  it.each(CORPUS)("%j", (value) => {
    let typegen = true;
    try {
      new PlatformSource({ apiKey: "k", apiBaseUrl: value });
    } catch {
      typegen = false;
    }
    expect(isApiUrl(value)).toBe(typegen);
  });
});
