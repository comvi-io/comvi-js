#!/usr/bin/env node
/**
 * Copies the shared locale-routing source into this package's runtime tree.
 *
 * WHY a copy and not an import: `nuxt-module-build` transpiles `src/runtime/`
 * FILE BY FILE and leaves bare specifiers in place, so a runtime module that
 * imports a workspace-private package would ship an unresolvable import. next's
 * rolldown build inlines the same source instead; nuxt has no bundling step to
 * inline it with, so the copy is the inlining.
 *
 * The generated file is COMMITTED: it must be inside the published tarball, and
 * it must exist on a fresh clone before `nuxt-module-build` runs. A generated
 * file that is only produced by a prebuild step is a file that breaks the first
 * build after checkout.
 *
 * `tests/vendor-parity.test.ts` fails if a committed copy drifts from its source,
 * or a source file has no copy, so regenerating is never optional.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isMain } from "../../../tooling/is-main.mjs";

const packageDir = path.resolve(fileURLToPath(import.meta.url), "..", "..");
const repoRoot = path.resolve(packageDir, "..", "..");

export const SOURCE_DIR = path.join(repoRoot, "packages/locale-routing/src");
export const VENDOR_DIR = path.join(packageDir, "src/runtime/_vendor");

/**
 * Every source file and its vendored name. The entry `index.ts` becomes
 * `locale-routing.ts` (what the runtime imports); its siblings keep their names, so the
 * entry's relative imports (`./pathnames`) resolve inside `_vendor/` unchanged.
 */
export function vendoredFiles() {
  return readdirSync(SOURCE_DIR)
    .filter((name) => name.endsWith(".ts"))
    .sort()
    .map((name) => ({
      source: path.join(SOURCE_DIR, name),
      vendored: path.join(VENDOR_DIR, name === "index.ts" ? "locale-routing.ts" : name),
      name,
    }));
}

/** Prepended to each copy. `tests/vendor-parity.test.ts` splits on it. */
export function header(name) {
  return [
    `// GENERATED from packages/locale-routing/src/${name} — do not edit;`,
    "// run pnpm --filter @comvi/nuxt vendor",
    "",
  ].join("\n");
}

/**
 * The ONE rewrite of the copy (fix round D1): the core's development test
 * `typeof __DEV__ === "undefined" || __DEV__` (Next's builds define `__DEV__`; a Nuxt build never
 * does, so the full error texts and the work counters shipped to production) becomes
 * `import.meta.dev !== false`: `false` in Nuxt's production builds (folded away), `true` in
 * development, and `undefined` (so true) in the module, which runs in Node at build time.
 */
export const DEV_TEST = 'typeof __DEV__ === "undefined" || __DEV__';
export const rewrite = (code) =>
  code
    // Prettier's form: `(test) && x` needs no parentheses once the test is one comparison.
    .replaceAll(`(${DEV_TEST}) &&`, "import.meta.dev !== false &&")
    .replaceAll(DEV_TEST, "import.meta.dev !== false");

export function vendorLocaleRouting() {
  mkdirSync(VENDOR_DIR, { recursive: true });
  const written = [];
  for (const { source, vendored, name } of vendoredFiles()) {
    writeFileSync(vendored, header(name) + rewrite(readFileSync(source, "utf8")));
    written.push(vendored);
  }
  return written;
}

if (isMain(import.meta.url)) {
  for (const written of vendorLocaleRouting()) {
    console.log(`vendor-locale-routing: wrote ${path.relative(repoRoot, written)}`);
  }
}
