/**
 * Does a generated declaration file actually constrain `t()` in an app that
 * installed ONE package, under a node_modules layout that hoists nothing?
 *
 * That is the documented install: `pnpm add @comvi/react`, with `@comvi/core`
 * arriving as react's TRANSITIVE dependency. Under pnpm (or Yarn PnP) the app
 * cannot resolve core, so a file that augments `@comvi/core` has nothing to
 * attach to — TypeScript reports TS2882 on its import, `skipLibCheck: true`
 * hides that, and every unknown key then type-checks. `@comvi/typegen`
 * therefore augments the Comvi package the app DECLARES, and these cases are
 * the proof that the declaration reaches `t()` from there.
 *
 * Nothing is hardcoded: each case runs the real `@comvi/vite-plugin`, so the
 * file being type-checked is the emitter's own output, and then runs `tsc`
 * against it with `skipLibCheck: false`.
 *
 * The layout is strict by construction. The app's `node_modules` holds a link
 * to exactly the package it declares; that package's own dependencies resolve
 * from its own directory, the way pnpm arranges them. Every package is reached
 * through one link, so a direct dependency and a transitive one are the same
 * realpath and therefore the same TypeScript module.
 *
 * Needs the workspace built (`pnpm build`) — it consumes `packages/*\/dist`, the
 * published artifacts, not the sources. `pnpm check:strict-consumer`.
 *
 * Two more sources, for the bytes a user installs rather than the workspace
 * `dist` (`tarballs.mjs`):
 *
 *   pnpm check:strict-consumer --packed                 # this checkout, `pnpm pack:release`
 *   pnpm check:strict-consumer --from-registry <tag|v>  # `npm pack @comvi/<pkg>@<tag|v>` (D′)
 *
 * In both, the emitter is the packed `@comvi/vite-plugin` and every case runs
 * against the packed packages.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { cleanTarballs, tarballFor, workspacePackages } from "../docs-snippets/link-sdk.mjs";
import { fetchRegistryTarballs } from "../docs-quickstart/registry.mjs";
import { buildStore, importTarget, parseArgs, workspaceResolver } from "./tarballs.mjs";
import { gatingDiagnostics } from "./diagnostics.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
// `STRICT_CONSUMER_TSC`: another compiler (the TypeScript floor) for the same fixtures.
const TSC =
  process.env.STRICT_CONSUMER_TSC ??
  path.join(REPO_ROOT, "node_modules", "typescript", "bin", "tsc");

const CATALOG = JSON.stringify({ hello: "Hello", greeting: "Hi {name}" });

/** Every fixture root built, removed once all cases pass. */
const appRoots = [];

/** Every `@comvi/*` specifier a case declares, and the emitter. */
const COMVI_PACKAGES = [
  "@comvi/core",
  "@comvi/next",
  "@comvi/nuxt",
  "@comvi/react",
  "@comvi/vite-plugin",
];

function fail(message) {
  console.error(`strict-consumer: ${message}`);
  process.exit(1);
}

/** The workspace package behind a specifier, with its build output in place. */
function workspaceDir(specifier) {
  const dir = path.join(REPO_ROOT, "packages", specifier.replace("@comvi/", ""));
  if (!fs.existsSync(path.join(dir, "dist"))) {
    fail(`${specifier} has no build output in ${dir}/dist. Run \`pnpm build\` first.`);
  }
  return dir;
}

let options;
try {
  options = parseArgs(process.argv.slice(2));
} catch (error) {
  fail(error.message);
}

/** The directory of the package behind a specifier, in the selected source. */
let packageDir = workspaceDir;
let comviTypes;
let source = "packages/*/dist (workspace links)";
if (options.source === "dist") {
  ({ comviTypes } = await import("@comvi/vite-plugin"));
} else {
  const storeRoot = fs.mkdtempSync(path.join(os.tmpdir(), "comvi-strict-consumer-store-"));
  appRoots.push(storeRoot);
  let tarballs;
  if (options.source === "packed") {
    cleanTarballs(REPO_ROOT);
    const packed = spawnSync("pnpm", ["pack:release"], { cwd: REPO_ROOT, encoding: "utf8" });
    if (packed.status !== 0) {
      fail(`pnpm pack:release failed:\n${packed.stdout ?? ""}${packed.stderr ?? ""}`);
    }
    tarballs = workspacePackages(REPO_ROOT).map((pkg) => ({
      name: pkg.name,
      version: pkg.version,
      file: tarballFor(pkg),
    }));
    source = `tarballs packed from ${REPO_ROOT}`;
  } else {
    const packDir = path.join(storeRoot, ".tarballs");
    console.log(`Fetching @comvi/*@${options.spec} from the registry`);
    try {
      tarballs = fetchRegistryTarballs(COMVI_PACKAGES, options.spec, packDir, {
        log: (line) => console.log(line),
      });
    } catch (error) {
      fail(error.message);
    }
    source = `registry @${options.spec}`;
  }
  const store = buildStore(tarballs, storeRoot, {
    resolveThirdParty: workspaceResolver(REPO_ROOT),
  });
  for (const entry of store.unresolved) {
    console.log(`  note: third-party dependency not in this checkout's install: ${entry}`);
  }
  packageDir = (specifier) => {
    const dir = store.dirs.get(specifier);
    if (!dir) fail(`${specifier} is not among the tarballs (${[...store.dirs.keys()].join(", ")})`);
    return dir;
  };
  const plugin = "@comvi/vite-plugin";
  const entry = path.join(packageDir(plugin), importTarget(store.manifests.get(plugin)));
  ({ comviTypes } = await import(pathToFileURL(entry).href));
  source += `: ${tarballs.map((tarball) => `${tarball.name}@${tarball.version}`).join(", ")}`;
}
console.log(`strict-consumer: @comvi/* from ${source}`);

function link(target, linkPath) {
  fs.mkdirSync(path.dirname(linkPath), { recursive: true });
  fs.symlinkSync(target, linkPath, "junction");
}

/**
 * An app that declares `declares` and has exactly those packages linked into
 * its `node_modules` — nothing else is reachable from the app root.
 */
function makeApp({ declares, node10 = false, locales = { "en.json": CATALOG } }) {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), "comvi-strict-consumer-"));
  appRoots.push(app);

  // `<locale>.json` is the `default` namespace, `<ns>/<locale>.json` namespace `ns`.
  for (const [file, json] of Object.entries(locales)) {
    fs.mkdirSync(path.dirname(path.join(app, "locales", file)), { recursive: true });
    fs.writeFileSync(path.join(app, "locales", file), json, "utf8");
  }

  for (const specifier of declares) {
    link(packageDir(specifier), path.join(app, "node_modules", ...specifier.split("/")));
  }
  // A Next app as create-next-app writes it: `@types/node` installed, bundler resolution (Next's
  // own declarations import `next/server` without an extension, which NodeNext refuses).
  const next = declares.includes("@comvi/next");
  if (next)
    link(
      path.join(REPO_ROOT, "node_modules", "@types", "node"),
      path.join(app, "node_modules", "@types", "node"),
    );

  fs.writeFileSync(
    path.join(app, "package.json"),
    `${JSON.stringify(
      {
        name: "strict-consumer-app",
        private: true,
        type: "module",
        dependencies: Object.fromEntries(declares.map((specifier) => [specifier, "*"])),
      },
      null,
      2,
    )}\n`,
  );

  fs.writeFileSync(
    path.join(app, "tsconfig.json"),
    `${JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          ...(node10
            ? // What Nuxt 3.7–3.9 write into `.nuxt/tsconfig.json` by default; TypeScript 6
              // reports node10 as deprecated (TS5107) unless told to ignore it.
              { module: "ESNext", moduleResolution: "node", ignoreDeprecations: "6.0" }
            : next
              ? { module: "ESNext", moduleResolution: "bundler" }
              : { module: "NodeNext", moduleResolution: "nodenext" }),
          strict: true,
          noEmit: true,
          skipLibCheck: false,
          jsx: "react-jsx",
          types: next ? ["node"] : [],
        },
        include: ["index.ts", "comvi.d.ts"],
      },
      null,
      2,
    )}\n`,
  );

  return app;
}

/**
 * The app's own source: it reaches `t()` through the package it declares, which
 * is the only Comvi specifier it can resolve.
 */
function writeSource(app, specifier, { assertUnknownKey }) {
  const lines = [
    `import type { I18n } from "${specifier}";`,
    "",
    "declare const i18n: I18n;",
    "",
    'i18n.t("hello");',
    'i18n.t("greeting", { name: "Ada" });',
    "",
  ];

  if (assertUnknownKey) {
    lines.push("// @ts-expect-error the generated types must reject a key the catalog lacks");
  }
  lines.push('i18n.t("missing");', "");

  fs.writeFileSync(path.join(app, "index.ts"), lines.join("\n"));
}

/** Runs the Vite plugin's generation the way Vite runs it, against `app` as root. */
async function generate(app) {
  const plugin = comviTypes({ from: "./locales", out: "./comvi.d.ts" });
  plugin.configResolved({ root: app, command: "build" });
  await plugin.buildStart();
}

/**
 * Type-checks the app with `skipLibCheck: false` and returns the diagnostics that gate
 * (`diagnostics.mjs`): the app's own files, every `@comvi/*` declaration, a location-less error
 * and a tsc that fails silently. Other packages' declarations (the Nuxt and Vue ecosystem pulled
 * in by `@comvi/nuxt`) are not Comvi's and do not gate.
 */
function typecheck(app) {
  const result = spawnSync(process.execPath, [TSC, "-p", "tsconfig.json", "--pretty", "false"], {
    cwd: app,
    encoding: "utf8",
  });
  return {
    output: gatingDiagnostics(`${result.stdout ?? ""}${result.stderr ?? ""}`, result.status),
  };
}

function report(text) {
  for (const line of String(text).split("\n")) console.log(`    ${line}`);
}

/**
 * An app declaring exactly `specifier` gets declarations that augment it, and
 * those declarations close the key union.
 */
async function declaredPackageCase(specifier, { node10 = false } = {}) {
  const app = makeApp({ declares: [specifier], node10 });
  await generate(app);

  const generated = fs.readFileSync(path.join(app, "comvi.d.ts"), "utf8");
  const failures = [];
  if (!generated.includes(`declare module '${specifier}' {`)) {
    failures.push(`the generated file does not augment ${specifier}`);
  }
  report(generated.split("\n").slice(0, 2).join("\n"));

  writeSource(app, specifier, { assertUnknownKey: true });
  const known = typecheck(app);
  report(known.output || "(no diagnostics — known keys compile, the unknown one is rejected)");
  if (known.output !== "") {
    failures.push(`known keys did not compile:\n${known.output}`);
  }

  writeSource(app, specifier, { assertUnknownKey: false });
  const unknown = typecheck(app);
  report(unknown.output || "(no diagnostics — the unknown key COMPILED)");
  if (!unknown.output.includes("TS2345")) {
    failures.push("expected TS2345 for the unknown key");
  }
  if (/TS2307|TS2882/.test(unknown.output)) {
    failures.push("TypeScript could not resolve the declared package (TS2307/TS2882)");
  }

  return failures;
}

/**
 * A Next app's own source, everything from the `@comvi/next` root: the server `getI18n().t`,
 * the client `useI18n().t` and `<T i18nKey>` (called as the function it is typed as, so the
 * file stays `.ts`). Each unknown-key call is on its own line, so the unknown pass can count
 * one diagnostic per call.
 */
function writeNextSource(app, { assertUnknownKey }) {
  const unknown = (call) => [
    ...(assertUnknownKey
      ? ["  // @ts-expect-error the generated types must reject a key the catalog lacks"]
      : []),
    `  ${call} // unknown`,
  ];
  const lines = [
    'import { T, useI18n, type GetI18n } from "@comvi/next";',
    "",
    "declare const getI18n: GetI18n;",
    "",
    "export async function server() {",
    "  const { t } = await getI18n();",
    '  t("hello");',
    '  t("greeting", { name: "Ada" });',
    ...unknown('t("missing");'),
    "}",
    "",
    "export function client() {",
    "  const { t } = useI18n();",
    '  t("hello");',
    '  t("greeting", { name: "Ada" });',
    ...unknown('t("missing");'),
    '  T({ i18nKey: "hello" });',
    ...unknown('T({ i18nKey: "missing" });'),
    "}",
    "",
  ];
  fs.writeFileSync(path.join(app, "index.ts"), lines.join("\n"));
}

/** The directory `name` resolves to from inside `dir`, the way Node walks `node_modules`. */
function resolvedFrom(dir, name) {
  for (let d = fs.realpathSync(dir); ; d = path.dirname(d)) {
    const candidate = path.join(d, "node_modules", ...name.split("/"));
    if (fs.existsSync(candidate)) return fs.realpathSync(candidate);
    if (path.dirname(d) === d) return undefined;
  }
}

/**
 * A Next app declaring `declares`: its keys are typed for the server `getI18n().t`, the client
 * `useI18n().t` and `<T>`, all from the `@comvi/next` root, with `skipLibCheck: false`. Under
 * `@comvi/next` there is exactly one `@comvi/react` and one `@comvi/core`: the core react
 * resolves is the core next resolves (one copy, the one-package install).
 */
async function nextCase(declares, { augments }) {
  const app = makeApp({ declares });
  const failures = [];

  await generate(app);
  const generated = fs.readFileSync(path.join(app, "comvi.d.ts"), "utf8");
  report(generated.split("\n").slice(0, 2).join("\n"));
  if (!generated.includes(`declare module '${augments}' {`)) {
    failures.push(`the generated file does not augment ${augments}`);
  }

  const next = resolvedFrom(app, "@comvi/next");
  const react = next && resolvedFrom(next, "@comvi/react");
  const coreOfNext = next && resolvedFrom(next, "@comvi/core");
  const coreOfReact = react && resolvedFrom(react, "@comvi/core");
  report(`@comvi/next → @comvi/react ${react}\n@comvi/next → @comvi/core ${coreOfNext}`);
  if (!react || !coreOfNext)
    failures.push("@comvi/next does not resolve @comvi/react and @comvi/core");
  else if (coreOfReact !== coreOfNext) {
    failures.push(`two copies of @comvi/core: ${coreOfNext} (next) and ${coreOfReact} (react)`);
  }

  writeNextSource(app, { assertUnknownKey: true });
  const known = typecheck(app);
  report(known.output || "(no diagnostics — known keys compile, the unknown ones are rejected)");
  if (known.output !== "") failures.push(`known keys did not compile:\n${known.output}`);

  writeNextSource(app, { assertUnknownKey: false });
  const unknown = typecheck(app);
  report(unknown.output || "(no diagnostics — the unknown key COMPILED)");
  const unknownLines = fs
    .readFileSync(path.join(app, "index.ts"), "utf8")
    .split("\n")
    .flatMap((line, i) => (line.endsWith("// unknown") ? [i + 1] : []));
  const rejected = unknownLines.filter((n) => unknown.output.includes(`index.ts(${n},`));
  if (rejected.length !== unknownLines.length) {
    failures.push(
      `expected a type error on each unknown-key call (server getI18n().t, client useI18n().t, ` +
        `<T>), got ${rejected.length} of ${unknownLines.length}`,
    );
  }
  if (/TS2307|TS2882/.test(unknown.output)) {
    failures.push("TypeScript could not resolve a module the app or its declaration names");
  }
  return failures;
}

/**
 * Lot C1-Next (routing contract 5.5): `declare module "@comvi/next" { interface Register {
 * routing: typeof routing } }` types template hrefs through the package ROOT, under the
 * default condition AND under `react-server` (a Server Component's resolution). With the
 * augmentation a key's required `params` are required; without it (`augment: false`, the
 * control) they are optional and the expect-error line is unused, so it is the augmentation
 * that does it.
 */
function registerCase({ conditions, augment = true }) {
  const app = makeApp({ declares: ["@comvi/next"] });
  const tsconfig = JSON.parse(fs.readFileSync(path.join(app, "tsconfig.json"), "utf8"));
  Object.assign(tsconfig.compilerOptions, {
    module: "ESNext",
    moduleResolution: "bundler",
    ...(conditions.length ? { customConditions: conditions } : {}),
  });
  fs.writeFileSync(path.join(app, "tsconfig.json"), JSON.stringify(tsconfig, null, 2));
  const lines = [
    'import { createGetPathname, defineRouting } from "@comvi/next";',
    "",
    "const routing = defineRouting({",
    '  locales: ["en", "de"],',
    '  defaultLocale: "en",',
    '  pathnames: { "/blog/[slug]": { de: "/artikel/[slug]" } },',
    "});",
    ...(augment
      ? [
          'declare module "@comvi/next" {',
          "  interface Register {",
          "    routing: typeof routing;",
          "  }",
          "}",
        ]
      : []),
    "const getPathname = createGetPathname(routing);",
    'getPathname({ locale: "de", href: { pathname: "/blog/[slug]", params: { slug: "x" } } });',
    "// @ts-expect-error the key's params are required",
    'getPathname({ locale: "de", href: { pathname: "/blog/[slug]" } });',
    "",
  ];
  fs.writeFileSync(path.join(app, "index.ts"), lines.join("\n"));
  const { output } = typecheck(app);
  report(output || "(no diagnostics)");
  if (augment)
    return output === "" ? [] : [`the registered routing did not type-check:\n${output}`];
  // Without the augmentation `params` are optional: the expect-error line is unused.
  return /TS2578/.test(output)
    ? []
    : [`control: without the augmentation the key's params were still required:\n${output}`];
}

/**
 * An app declaring `declares`, its catalogs `locales`, whose source is `lines`: a line ending in
 * `// error` or `// error: TSxxxx <fragment>` must get a type error, and every other line none.
 * Two passes, as `nextCase`: with `@ts-expect-error` above each marked line nothing may be
 * reported (the others compile, each marked line errs), and without it each marked line must be
 * reported on its own line — with that code and a message containing the fragment, when given
 * (the message is the contract where it says what to do).
 */
async function linesCase({ declares, locales, lines }) {
  const app = makeApp({ declares, locales });
  const failures = [];
  await generate(app);
  report(fs.readFileSync(path.join(app, "comvi.d.ts"), "utf8").split("\n").slice(0, 2).join("\n"));
  const marker = (line) => /\/\/ error(?:: (TS\d+) (.+))?$/.exec(line);
  const write = (expect) =>
    fs.writeFileSync(
      path.join(app, "index.ts"),
      lines
        .flatMap((line) =>
          expect && marker(line)
            ? [`${line.match(/^\s*/)[0]}// @ts-expect-error the types must reject this`, line]
            : [line],
        )
        .join("\n"),
    );
  write(true);
  const known = typecheck(app);
  report(known.output || "(no diagnostics — the valid lines compile, each marked line errs)");
  if (known.output !== "") failures.push(`unexpected diagnostics:\n${known.output}`);
  write(false);
  const marked = typecheck(app);
  // One diagnostic per line: its first line, with the indented continuation lines joined.
  const byLine = new Map();
  let last;
  for (const l of marked.output.split("\n")) {
    const m = /^index\.ts\((\d+),\d+\): error (TS\d+): (.*)$/.exec(l);
    if (m) (byLine.get((last = +m[1])) ?? byLine.set(last, []).get(last)).push(`${m[2]} ${m[3]}`);
  }
  let rejected = 0;
  lines.forEach((line, i) => {
    const m = marker(line);
    if (!m) return;
    const got = byLine.get(i + 1) ?? [];
    if (!got.length) failures.push(`no type error on line ${i + 1}: ${line.trim()}`);
    else if (m[1] && !got.some((d) => d.startsWith(m[1]) && d.includes(m[2])))
      failures.push(`line ${i + 1} expected ${m[1]} containing "${m[2]}", got: ${got.join(" | ")}`);
    else rejected++;
  });
  report(`${rejected} of ${lines.filter(marker).length} marked lines rejected as pinned`);
  if (/TS2307|TS2882/.test(marked.output)) {
    failures.push("TypeScript could not resolve a module the app or its declaration names");
  }
  return failures;
}

const SHOP = JSON.stringify({ title: "Shop", "cart.title": "{count} items" });

const cases = [
  {
    name: "A. an app declaring only @comvi/react, with core reachable only through it",
    run: () => declaredPackageCase("@comvi/react"),
  },
  {
    name: "B. an app declaring only @comvi/nuxt, whose Catalogs is a named re-export",
    run: () => declaredPackageCase("@comvi/nuxt"),
  },
  {
    // Nuxt 3.7–3.9 resolve with node10 unless `typescriptBundlerResolution` is set, and
    // node10 reads no `exports`: without a top-level `types` the package does not resolve,
    // the declaration attaches to nothing and every key compiles.
    name: "B2. the same @comvi/nuxt app under node10 resolution (Nuxt 3.7–3.9's default)",
    run: () => declaredPackageCase("@comvi/nuxt", { node10: true }),
  },
  {
    name: "C. an app declaring @comvi/core directly",
    run: () => declaredPackageCase("@comvi/core"),
  },
  {
    name: "D. an app declaring no Comvi package at all",
    run: async () => {
      const app = makeApp({ declares: [] });
      const failures = [];

      let message = "";
      try {
        await generate(app);
        failures.push("expected the plugin to refuse, it wrote the file");
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      report(message.split("\n")[0]);

      if (message && !message.includes("@comvi/react")) {
        failures.push(`the refusal does not name the packages to declare: ${message}`);
      }
      if (fs.existsSync(path.join(app, "comvi.d.ts"))) {
        failures.push("the plugin left a declaration file behind");
      }
      return failures;
    },
  },
  {
    // The documented install of lot 0a: ONE package. The declaration augments `@comvi/next`,
    // whose root re-exports core's interface for both builds.
    name: "E. a Next app declaring only @comvi/next: keys typed on the server, the client and <T>",
    run: () => nextCase(["@comvi/next"], { augments: "@comvi/next" }),
  },
  {
    name: "G. a Next app declaring @comvi/next and @comvi/react: the binding is augmented",
    run: () => nextCase(["@comvi/next", "@comvi/react"], { augments: "@comvi/react" }),
  },
  {
    // COM-209: the namespace arguments that type nothing else check a literal against the
    // declared names, and take a name held in a `string` (a URL, a route param) without a cast.
    name: "H. a React app: a misspelt namespace errs in namespaces, load(), add(), has(); a string passes",
    run: () =>
      linesCase({
        declares: ["@comvi/react"],
        locales: { "en.json": CATALOG, "shop/en.json": SHOP },
        lines: [
          'import { createI18n } from "@comvi/react";',
          "declare const fromUrl: string;",
          'const i18n = createI18n({ locale: "en", namespaces: ["default", "shop"] });',
          'createI18n({ locale: "en", namespaces: [fromUrl] });',
          'createI18n({ locale: "en", namespaces: ["acount"] }); // error',
          'void i18n.load("shop");',
          "void i18n.load(fromUrl);",
          'void i18n.load("acount"); // error',
          'i18n.add("en", { hello: "Hi" }, "shop");',
          'i18n.add("en", { hello: "Hi" }, fromUrl);',
          'i18n.add("en", { hello: "Hi" }, "acount"); // error',
          'i18n.has("hello", { ns: "shop" });',
          'i18n.has("hello", { ns: fromUrl });',
          'i18n.has("hello", { ns: "acount" }); // error',
          'i18n.ns("acount"); // error',
          "",
        ],
      }),
  },
  {
    // N1: no `default` namespace — `t` and the exported `<T>` take a key with its `ns`; the `T`
    // of `useI18n("shop")` always reads `shop`: only the exported `<T>` takes `ns`.
    name: "I. a React app whose catalogs declare no default namespace: named hooks, ns required",
    run: () =>
      linesCase({
        declares: ["@comvi/react"],
        locales: { "shop/en.json": SHOP, "admin/en.json": JSON.stringify({ dash: "Dash" }) },
        lines: [
          'import { createI18n, T, useI18n } from "@comvi/react";',
          'const i18n = createI18n({ locale: "en", namespaces: ["shop", "admin"] });',
          'i18n.t("title", { ns: "shop" });',
          'i18n.t("cart.title", { ns: "shop", count: 1 });',
          'i18n.t("title"); // error: TS2345 no default namespace: pass { ns } to t()',
          `i18n.t("dash", { ns: "shop" }); // error: TS2345 '"dash"' is not assignable`,
          'i18n.t<"title", "shop">("title"); // error: TS2554 Expected 2 arguments',
          'declare const bag: { ns?: "shop" };',
          `i18n.t("title", bag); // error: TS2345 { ns?: "shop" | undefined; }`,
          "const f: (key: string) => string = i18n.t; // error: TS2322 not assignable",
          "export function C() {",
          "  useI18n(); // error: TS2684 no default namespace: call useI18n",
          '  const { t } = useI18n("shop");',
          '  t("title");',
          '  t("dash", { ns: "admin" });',
          '  T({ i18nKey: "title", ns: "shop" });',
          '  T({ i18nKey: "title" }); // error',
          '  const props: { i18nKey: "title"; ns?: "shop" } = { i18nKey: "title" };',
          "  T(props); // error",
          '  useI18n<"shop">("admin"); // error',
          "}",
          "export { f };",
          "",
        ],
      }),
  },
  {
    // K2 review: the namespace type argument is the value's own; a wrapper forwards a namespace.
    name: "J. a React app: a type argument agrees with its value; a generic wrapper hook compiles",
    run: () =>
      linesCase({
        declares: ["@comvi/react"],
        locales: { "en.json": CATALOG, "shop/en.json": SHOP },
        lines: [
          'import { useI18n, type NsArg } from "@comvi/react";',
          "const useFeature = <N extends NsArg<string>>(ns: N) => useI18n(ns);",
          "export function C() {",
          '  useFeature("shop").t("title");',
          '  useI18n("shop").t("cart.title", { count: 1 });',
          '  useI18n<"shop">("default"); // error',
          '  useI18n<"shop">(); // error',
          '  useFeature("shop").t("hello"); // error',
          "}",
          "",
        ],
      }),
  },
  {
    // K2 review item 5: a one-package Next app types its wrapper hook from `@comvi/next` alone.
    name: "K. a Next app: a generic wrapper hook typed by NsArg from @comvi/next",
    run: () =>
      linesCase({
        declares: ["@comvi/next"],
        locales: { "en.json": CATALOG, "shop/en.json": SHOP },
        lines: [
          'import { useI18n, type NsArg } from "@comvi/next";',
          "const useFeature = <N extends NsArg<string>>(ns: N) => useI18n(ns);",
          "export function C() {",
          '  useFeature("shop").t("cart.title", { count: 1 });',
          '  useFeature("shop").t("hello"); // error',
          '  useFeature("shpo"); // error',
          "}",
          "",
        ],
      }),
  },
  {
    // What the built packages print (K2 follow-up 4): a Next app with no `default` namespace. The
    // fragments are the text TypeScript 6.0 and the 5.6 floor print alike
    // (`STRICT_CONSUMER_TSC=<5.6 tsc>`); the `<namespace>` quotes after them are escaped.
    name: "M. a Next app with no default namespace: what getI18n and useI18n report",
    run: () =>
      linesCase({
        declares: ["@comvi/next"],
        locales: { "shop/en.json": SHOP, "admin/en.json": JSON.stringify({ dash: "Dash" }) },
        lines: [
          'import { useI18n, type GetI18n } from "@comvi/next";',
          "declare const getI18n: GetI18n;",
          "export async function server() {",
          `  await getI18n(); // error: TS2684 of type 'BareCall<"no default namespace: call getI18n({ ns: `,
          `  await getI18n({ ns: "acount" }); // error: TS2322 Type '"acount"' is not assignable to type`,
          '  await getI18n<"shop" | "admin">({ ns: "shop" }); // error: TS2322 a union type argument takes an ns list',
          '  await getI18n({ ns: "shop" });',
          "}",
          "export function client() {",
          `  useI18n(); // error: TS2684 of type 'BareCall<"no default namespace: call useI18n(`,
          `  useI18n("acount"); // error: TS2345 Argument of type '"acount"' is not assignable to parameter of type`,
          '  useI18n("shop");',
          "}",
          "",
        ],
      }),
  },
  {
    // The same for a Nuxt app, whose composables are auto-imported: the type is `@comvi/nuxt`'s.
    name: "L. a Nuxt app: NsArg from @comvi/nuxt names the declared namespaces",
    run: () =>
      linesCase({
        declares: ["@comvi/nuxt"],
        locales: { "en.json": CATALOG, "shop/en.json": SHOP },
        lines: [
          'import type { NsArg } from "@comvi/nuxt";',
          'export const shop: NsArg<string> = "shop";',
          'export const typo: NsArg<string> = "shpo"; // error',
          "",
        ],
      }),
  },
  {
    name: "N. @comvi/next Register types template hrefs through the root (default condition)",
    run: () => registerCase({ conditions: [] }),
  },
  {
    name: "N2. @comvi/next Register under the react-server condition",
    run: () => registerCase({ conditions: ["react-server"] }),
  },
  {
    name: "N3. control: without the Register augmentation a key's params are optional",
    run: () => registerCase({ conditions: ["react-server"], augment: false }),
  },
  {
    name: "N4. control of N: without the augmentation, under the default condition, params are optional",
    run: () => registerCase({ conditions: [], augment: false }),
  },
];

const failures = [];
for (const { name, run } of cases) {
  console.log(`\n${name}`);
  const reasons = await run();
  for (const reason of reasons) console.log(`  FAILED: ${reason}`);
  if (reasons.length === 0) console.log("  ok");
  failures.push(...reasons.map((reason) => `${name}: ${reason}`));
}

console.log("");
if (failures.length > 0) {
  // The fixtures stay on disk: a failure here is reproduced by running tsc in
  // the app directory the output names, and deleting them removes that.
  fail(`${failures.length} case(s) failed:\n${failures.map((f) => `  - ${f}`).join("\n")}`);
}

for (const root of appRoots) fs.rmSync(root, { recursive: true, force: true });
console.log(
  `strict-consumer: OK — ${cases.length} cases (${options.source === "dist" ? "workspace dist" : source.split(":")[0]}).`,
);
