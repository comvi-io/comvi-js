/**
 * Zero bytes for the unused (routing contract 5.12; design note B.7): an Edge bundle of what a
 * no-domains, no-alternateLinks Next middleware imports from the core carries NONE of the code
 * of `domains.ts`, `alternate-links.ts` and `host.ts`; those arrive only with the plugin the app
 * imports (`use: [domains, alternateLinks]`). Text gate on esbuild bundles, walking every export
 * of the three modules (not a list of names), and the measured bytes of the four bundles.
 *
 * The base is read from the Next adapter's own import of the core, so a name the middleware
 * starts importing is in the base without a line here; plus what the wired adapter will import
 * unconditionally (`routingPlugins`, `incomingOp`).
 */
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import * as domainsModule from "../src/domains";
import * as linksModule from "../src/alternate-links";
import * as hostModule from "../src/host";

const ENTRY = path.resolve(__dirname, "../src/index.ts");
const NEXT = path.resolve(__dirname, "../../next/src");

/** The names a Next source file imports from the core today (types left out). */
export function coreImports(file: string): string[] {
  const text = readFileSync(path.join(NEXT, file), "utf8");
  return [...text.matchAll(/import\s*\{([^}]*)\}\s*from\s*"@comvi\/locale-routing"/g)]
    .flatMap((m) => m[1]!.split(","))
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith("type "));
}

/** The middleware's base: its own import, plus what the wired adapter adds unconditionally. */
export const BASE = [
  ...new Set([...coreImports("middleware/createMiddleware.ts"), "routingPlugins", "incomingOp"]),
];
/**
 * The client navigation helpers' base (review S3): the core imports of `defineRouting`, the
 * switch, the URL helpers and the routing provider, plus `routingDest` (how they reach a
 * destination: through the routing's plugins only).
 */
export const CLIENT = [
  ...new Set([
    ...coreImports("routing/defineRouting.ts"),
    ...coreImports("routing/localeSwitch.ts"),
    ...coreImports("routing/utils.ts"),
    ...coreImports("routing/context.tsx"),
    "routingDest",
  ]),
];

async function bundle(names: readonly string[], minify: boolean) {
  const out = await build({
    stdin: {
      contents: `export { ${names.join(", ")} } from ${JSON.stringify(ENTRY)};`,
      resolveDir: path.dirname(ENTRY),
      loader: "ts",
    },
    bundle: true,
    minify,
    format: "esm",
    write: false,
    define: { __DEV__: "false" },
    logLevel: "silent",
  });
  const code = out.outputFiles[0]!.text;
  return { code, gzip: gzipSync(code, { level: 9 }).length };
}

/** Every runtime export of the plugin modules: what must not reach the base bundle. */
const PLUGIN_CODE = Object.entries({ ...domainsModule, ...linksModule, ...hostModule })
  .filter(([, v]) => typeof v === "function" || (typeof v === "object" && v !== null))
  .map(([name]) => name);

/** The plugin names a bundle defines (unminified: esbuild keeps a declaration's name, maybe with a digit). */
export const definedIn = (code: string) =>
  PLUGIN_CODE.filter((n) =>
    new RegExp(`(?:function\\s+${n}\\d*\\(|(?:var|let|const)\\s+${n}\\d*\\s*=)`).test(code),
  );

describe("the base Edge bundle carries no plugin code", () => {
  it("walks real exports, and the base reads the middleware's import", () => {
    expect(PLUGIN_CODE).toEqual(
      expect.arrayContaining(["domains", "alternateLinks", "requestHost"]),
    );
    expect(BASE).toEqual(expect.arrayContaining(["selectLocale", "finishUrl", "resolvePath"]));
    expect(CLIENT.length).toBeGreaterThan(3);
  });

  it("base: none; with each plugin: its code (the gate sees it)", async () => {
    const base = await bundle(BASE, false);
    expect(definedIn(base.code)).toEqual([]);
    const withDomains = await bundle([...BASE, "domains"], false);
    expect(definedIn(withDomains.code)).toEqual(
      expect.arrayContaining(["domains", "domainDestOf", "requestHost"]),
    );
    expect(definedIn(withDomains.code)).not.toContain("linkHeaderValue");
    const withLinks = await bundle([...BASE, "alternateLinks"], false);
    expect(definedIn(withLinks.code)).toEqual(
      expect.arrayContaining(["alternateLinks", "linkHeaderValue"]),
    );
    // the header never reads a request host (review S5): no host code either
    expect(definedIn(withLinks.code)).not.toContain("domainDestOf");
    expect(definedIn(withLinks.code)).not.toContain("requestHost");
  });

  it("the client navigation bundle: no plugin code without the domains plugin, its code with it", async () => {
    const client = await bundle(CLIENT, false);
    expect(definedIn(client.code)).toEqual([]);
    const withDomains = await bundle([...CLIENT, "domains"], false);
    expect(definedIn(withDomains.code)).toEqual(
      expect.arrayContaining(["domains", "domainDestOf"]),
    );
    expect(definedIn(withDomains.code)).not.toContain("linkHeaderValue");
    if (process.env.ZERO_BYTES_CLIENT)
      (await import("node:fs")).writeFileSync(
        process.env.ZERO_BYTES_CLIENT,
        JSON.stringify({
          client: (await bundle(CLIENT, true)).gzip,
          domains: (await bundle([...CLIENT, "domains"], true)).gzip,
          withoutRoutingDest: (
            await bundle(
              CLIENT.filter((n) => n !== "routingDest"),
              true,
            )
          ).gzip,
          middlewareWithout: (
            await bundle(
              BASE.filter((n) => n !== "routingPlugins" && n !== "incomingOp"),
              true,
            )
          ).gzip,
          middlewareIncomingOp: (
            await bundle(
              BASE.filter((n) => n !== "routingPlugins"),
              true,
            )
          ).gzip,
        }),
      );
  });

  it("the four sizes (min+gz, production): each plugin costs bytes only when imported", async () => {
    const sizes = {
      base: (await bundle(BASE, true)).gzip,
      domains: (await bundle([...BASE, "domains"], true)).gzip,
      alternateLinks: (await bundle([...BASE, "alternateLinks"], true)).gzip,
      both: (await bundle([...BASE, "domains", "alternateLinks"], true)).gzip,
    };
    expect(sizes.domains).toBeGreaterThan(sizes.base);
    expect(sizes.alternateLinks).toBeGreaterThan(sizes.base);
    expect(sizes.both).toBeGreaterThan(Math.max(sizes.domains, sizes.alternateLinks));
    if (process.env.ZERO_BYTES)
      (await import("node:fs")).writeFileSync(process.env.ZERO_BYTES, JSON.stringify(sizes));
  });
});
