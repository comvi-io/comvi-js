/**
 * The cases of `scripts/version-matrix/run.mjs`: which example app, on which versions, and what
 * it must do there. Pure data, so `cases.test.mjs` can hold every floor case to the
 * `peerDependencies` it claims to prove.
 *
 * A case copies one `examples/<app>` (never its node_modules or a lockfile: there is none), pins
 * the versions in `pins` over the example's own, applies `variant`, installs from the packed
 * tarballs and runs its `check`:
 *
 *   build-types  `pnpm run build`, then the generated declaration (`typesFile`) must exist and
 *                name a key: the Vite plugin, `withComvi({ types })` or `comvi.types` loaded
 *                and wrote it
 *   build        `pnpm run build` only
 *   dev-ssr      `vite dev`, GET /uk: 200 with the Ukrainian text, and the core's development
 *                report on the server's output (`DEV_SSR` in scripts/examples-e2e/lib.mjs)
 *
 * `floor` marks a case pinned to the lowest version of one major of a peer range:
 * `{ pkg, peer }` names the package whose `peerDependencies[peer]` it proves. A pin of `latest`
 * or `^N` resolves at install time; the job summary records what it resolved to.
 */

/** The SvelteKit 2 shape of examples/sveltekit (it is written for SvelteKit 3). */
const SVELTEKIT_2 = {
  files: {
    // SvelteKit 2 reads its options from svelte.config.js, not from the `sveltekit()` call.
    "svelte.config.js": [
      'import adapter from "@sveltejs/adapter-node";',
      "",
      "export default { kit: { adapter: adapter() } };",
      "",
    ].join("\n"),
    "tsconfig.json": `${JSON.stringify(
      {
        extends: "./.svelte-kit/tsconfig.json",
        compilerOptions: { strict: true },
      },
      null,
      2,
    )}\n`,
    // SvelteKit 2 reads matchers from src/params/<name>.ts; src/params.ts (defineParams) is 3's.
    "src/params/locale.ts": [
      'import { locales } from "../lib/locales.ts";',
      "",
      "export const match = (param: string) => locales.includes(param);",
      "",
    ].join("\n"),
  },
  replace: {
    "vite.config.ts": [
      ['import adapter from "@sveltejs/adapter-node";\n', ""],
      ["sveltekit({ adapter: adapter() })", "sveltekit()"],
    ],
  },
};

/**
 * examples/nuxt on a Nuxt floor (3.12.3, 4.0.0): no `comvi.types` (it needs Nuxt 3.21.11 or
 * 4.6.0), Nuxt's own vite and router.
 */
const NUXT_FLOOR = {
  dropDevDependencies: ["vite", "vue-router"],
  replace: {
    "nuxt.config.ts": [
      [/\n {4}\/\/ Writes the declaration[^\n]*\n[^\n]*\n {4}types: [^\n]*\n/, "\n"],
    ],
  },
};

export const CASES = [
  // @comvi/vite-plugin: `vite: ^5.0.0 || ^6.0.0 || ^7.0.0 || ^8.0.0`.
  {
    id: "vite-5.0.0",
    group: "vite",
    example: "vanilla",
    pins: { vite: "5.0.0" },
    floor: { pkg: "@comvi/vite-plugin", peer: "vite" },
    check: "build-types",
  },
  {
    id: "vite-6.0.0",
    group: "vite",
    example: "vanilla",
    pins: { vite: "6.0.0" },
    floor: { pkg: "@comvi/vite-plugin", peer: "vite" },
    check: "build-types",
  },
  {
    id: "vite-7.0.0",
    group: "vite",
    example: "vanilla",
    pins: { vite: "7.0.0" },
    floor: { pkg: "@comvi/vite-plugin", peer: "vite" },
    check: "build-types",
  },
  { id: "vite-7", group: "vite", example: "vanilla", pins: { vite: "^7" }, check: "build-types" },
  {
    id: "vite-8.0.0",
    group: "vite",
    example: "vanilla",
    pins: { vite: "8.0.0" },
    floor: { pkg: "@comvi/vite-plugin", peer: "vite" },
    check: "build-types",
  },
  {
    id: "vite-latest",
    group: "vite",
    example: "vanilla",
    pins: { vite: "latest" },
    check: "build-types",
  },

  // @comvi/next: `next: ^15.5.29 || ^16.4.5`. withComvi() evaluates src/i18n/routing.ts and
  // writes the types before `next build`, whatever the app's TypeScript.
  {
    id: "next-15.5.29-ts-6",
    group: "next",
    example: "next",
    pins: { next: "15.5.29", typescript: "^6" },
    floor: { pkg: "@comvi/next", peer: "next" },
    check: "build-types",
  },
  {
    id: "next-16.4.5-ts-6",
    group: "next",
    example: "next",
    pins: { next: "16.4.5", typescript: "^6" },
    floor: { pkg: "@comvi/next", peer: "next" },
    check: "build-types",
  },
  {
    id: "next-latest-ts-5.9",
    group: "next",
    example: "next",
    pins: { next: "latest", typescript: "~5.9.0" },
    check: "build-types",
  },
  {
    id: "next-latest-ts-6",
    group: "next",
    example: "next",
    pins: { next: "latest", typescript: "^6" },
    check: "build-types",
  },
  {
    id: "next-latest-ts-7",
    group: "next",
    example: "next",
    pins: { next: "latest", typescript: "^7" },
    check: "build-types",
  },

  // @comvi/nuxt: `nuxt: ^3.12.3 || ^4.0.0`.
  {
    id: "nuxt-3.12.3",
    group: "nuxt",
    example: "nuxt",
    pins: { nuxt: "3.12.3", "@nuxt/schema": "3.12.3" },
    variant: NUXT_FLOOR,
    floor: { pkg: "@comvi/nuxt", peer: "nuxt" },
    check: "build",
  },
  {
    id: "nuxt-4.0.0",
    group: "nuxt",
    example: "nuxt",
    pins: { nuxt: "4.0.0", "@nuxt/schema": "4.0.0" },
    variant: NUXT_FLOOR,
    floor: { pkg: "@comvi/nuxt", peer: "nuxt" },
    check: "build",
  },
  {
    id: "nuxt-latest",
    group: "nuxt",
    example: "nuxt",
    pins: { nuxt: "latest" },
    check: "build-types",
  },

  // The Vite plugin's dev-server part (development builds for server renders) needs Vite 6.
  {
    id: "sveltekit-2-vite-6.0.0",
    group: "sveltekit",
    example: "sveltekit",
    pins: {
      vite: "6.0.0",
      "@sveltejs/kit": "^2",
      "@sveltejs/vite-plugin-svelte": "^5",
      "@sveltejs/adapter-node": "^5",
    },
    variant: SVELTEKIT_2,
    floor: { pkg: "@comvi/vite-plugin", peer: "vite" },
    check: "dev-ssr",
  },
  {
    id: "sveltekit-2-vite-7",
    group: "sveltekit",
    example: "sveltekit",
    pins: {
      vite: "^7",
      "@sveltejs/kit": "^2",
      "@sveltejs/vite-plugin-svelte": "^6",
      "@sveltejs/adapter-node": "^5",
    },
    variant: SVELTEKIT_2,
    check: "dev-ssr",
  },
  {
    id: "sveltekit-latest-vite-latest",
    group: "sveltekit",
    example: "sveltekit",
    pins: {
      vite: "latest",
      "@sveltejs/kit": "latest",
      "@sveltejs/vite-plugin-svelte": "latest",
      "@sveltejs/adapter-node": "latest",
    },
    check: "dev-ssr",
  },
];

export const GROUPS = [...new Set(CASES.map((c) => c.group))];

/** What the summary lists as installed for a case: every pinned package, the binding, Node. */
export function reportedPackages(testCase) {
  const comvi = {
    vite: ["@comvi/core", "@comvi/vite-plugin"],
    next: ["@comvi/next"],
    nuxt: ["@comvi/nuxt"],
    sveltekit: ["@comvi/svelte", "@comvi/vite-plugin", "@comvi/core"],
  }[testCase.group];
  const framework = { next: ["react"], nuxt: ["vite", "vue"], sveltekit: ["svelte"] }[
    testCase.group
  ];
  return [...new Set([...Object.keys(testCase.pins), ...(framework ?? []), ...comvi])];
}

/** Where a case's build writes the declaration: Nuxt's module under `.nuxt`, the rest in `src`. */
export function typesFile(testCase) {
  return testCase.group === "nuxt" ? ".nuxt/types/comvi.d.ts" : "src/types/i18n.d.ts";
}

/** The lowest version a peer range allows within `major`: `^5.0.0 || ^6.1.2` and 6 → 6.1.2. */
export function peerFloor(range, major) {
  for (const part of range.split("||").map((p) => p.trim())) {
    const match = /^\^(\d+)\.(\d+)\.(\d+)$/.exec(part);
    if (match && Number(match[1]) === major) return `${match[1]}.${match[2]}.${match[3]}`;
  }
  return null;
}

/** Edit a copied example: `variant.files` written, `variant.replace` applied, each must match. */
export function variantEdits(variant, readFile) {
  const out = {};
  for (const [file, text] of Object.entries(variant?.files ?? {})) out[file] = text;
  for (const [file, pairs] of Object.entries(variant?.replace ?? {})) {
    let text = out[file] ?? readFile(file);
    for (const [from, to] of pairs) {
      const next = text.replace(from, to);
      if (next === text) throw new Error(`${file}: ${from} not found, the example changed`);
      text = next;
    }
    out[file] = text;
  }
  return out;
}
