/**
 * `hasUrl`: the value-free yes/no of `pageUrl(...) !== ""` (review round, hasUrl). The Edge
 * middleware's reselection asks it, so it must not bring the parameter encoder, translated
 * values or the error sentences into that bundle (text gate on an esbuild bundle).
 */
import { gzipSync } from "node:zlib";
import path from "node:path";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import {
  compilePathnames,
  hasUrl,
  pageUrl,
  templateRef,
  validatePathnames,
  type PathnamesMap,
} from "../src/index";

const LOCALES = ["en", "de", "fr"];
const compiled = (map: PathnamesMap) => {
  validatePathnames(map, LOCALES, "@comvi/next", { emptyRest: false });
  return compilePathnames(map, false)!;
};

describe('hasUrl answers what pageUrl(...) !== "" answers without values', () => {
  const c = compiled({
    "/[section]/[slug]": {},
    "/blog/[slug]": { de: "/artikel/[slug]" },
    "/blog/new": { de: "/artikel/neu" },
    "/about": { de: false },
    "/admin": false,
  });
  const refs = [
    templateRef(c, "/[section]/[slug]", { section: "de", slug: "x" }),
    templateRef(c, "/[section]/[slug]", { section: "news", slug: "x" }),
    templateRef(c, "/blog/[slug]", { slug: "neu" }),
    templateRef(c, "/blog/[slug]", { slug: "x" }),
    { key: "/about", captures: {} },
    { key: "/admin", captures: {} },
  ];

  it.each(["always", "as-needed", "never"] as const)(
    "%s, every op, with and without locales",
    (mode) => {
      for (const routing of [
        { defaultLocale: "en", localePrefix: mode },
        { defaultLocale: "en", localePrefix: mode, locales: LOCALES },
      ])
        for (const ref of refs)
          for (const locale of LOCALES)
            for (const op of [undefined, 0, 1, 2] as const)
              expect(hasUrl(c, routing, ref, locale, op), `${ref.key} ${locale} ${op}`).toBe(
                pageUrl(c, routing, ref, locale, op === undefined ? {} : { op }) !== "",
              );
    },
  );
});

/** min+gz bytes and text of a production bundle of the core exporting `names`. */
async function bundle(names: string[]) {
  const entry = path.resolve(__dirname, "../src/index.ts");
  const out = await build({
    stdin: {
      contents: `export { ${names.join(", ")} } from ${JSON.stringify(entry)};`,
      resolveDir: path.dirname(entry),
      loader: "ts",
    },
    bundle: true,
    minify: true,
    format: "esm",
    write: false,
    define: { __DEV__: "false" },
    logLevel: "silent",
  });
  const code = out.outputFiles[0]!.text;
  return { code, gzip: gzipSync(code, { level: 9 }).length };
}

/** What only the encoder, the translated values and the error text bring. */
const ENCODER = [
  /param_missing/,
  /param_unknown/,
  /href_template/,
  /has no value for/,
  /translates a parameter/,
];
const MIDDLEWARE = ["resolvePath", "selectLocale", "pathOf", "canonicalOf", "finishUrl"];

describe("the Edge middleware's reselection bundle", () => {
  it("with hasUrl it carries no encoder, values or error sentences; with pageUrl it does", async () => {
    const withHasUrl = await bundle([...MIDDLEWARE, "hasUrl"]);
    const withPageUrl = await bundle([...MIDDLEWARE, "pageUrl"]);
    for (const text of ENCODER) expect(withHasUrl.code).not.toMatch(text);
    // the gate sees the difference: pageUrl drags the encoder in
    expect(ENCODER.some((text) => text.test(withPageUrl.code))).toBe(true);
    expect(withHasUrl.gzip).toBeLessThan(withPageUrl.gzip);
    if (process.env.HASURL_BYTES)
      (await import("node:fs")).writeFileSync(
        process.env.HASURL_BYTES,
        JSON.stringify({ hasUrl: withHasUrl.gzip, pageUrl: withPageUrl.gzip }),
      );
  });
});
