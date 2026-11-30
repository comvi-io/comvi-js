/**
 * Item 8 (COM-219): what an app can import from the PACKED `@comvi/nuxt`. The vendored routing
 * implementation and the internal utils are not resolvable from outside the package; every
 * runtime file the module registers with Nuxt still is (Nuxt registers them by absolute path,
 * the tooling of this repo by these subpaths). Both lists are walked, not named: the packed
 * files under `runtime/_vendor` and `runtime/utils`, and every `resolve("./runtime/…")` of
 * `src/module.ts`.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const pkgDir = join(__dirname, "..");
let app = "";

/** Every file under `dir`, relative to it. */
const walk = (dir: string, base = ""): string[] =>
  readdirSync(join(dir, base), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(dir, join(base, e.name)) : [join(base, e.name)],
  );

/** Node's own ESM resolution of `specifiers` from the app, each a path or `null`. */
const resolveAll = (specifiers: string[]): (string | null)[] =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `const out = [];
         for (const s of ${JSON.stringify(specifiers)}) {
           try { out.push(import.meta.resolve(s)); } catch { out.push(null); }
         }
         process.stdout.write(JSON.stringify(out));`,
      ],
      { cwd: app, encoding: "utf8" },
    ),
  );

beforeAll(() => {
  app = mkdtempSync(join(tmpdir(), "comvi-nuxt-exports-"));
  const packed = join(app, "packed");
  execFileSync("pnpm", ["pack", "--pack-destination", packed], { cwd: pkgDir, stdio: "pipe" });
  const tarball = join(packed, readdirSync(packed)[0]!);
  const into = join(app, "node_modules/@comvi/nuxt");
  execFileSync("mkdir", ["-p", into]);
  execFileSync("tar", ["-xzf", tarball, "-C", into, "--strip-components=1"]);
}, 60_000);

afterAll(() => {
  if (app) rmSync(app, { recursive: true, force: true });
});

describe("@comvi/nuxt exports, from the packed tarball", () => {
  it("resolves no file of runtime/_vendor or runtime/utils", () => {
    const runtime = join(app, "node_modules/@comvi/nuxt/dist/runtime");
    const internal = walk(runtime).filter((f) => /^(_vendor|utils)\//.test(f));
    expect(internal.length).toBeGreaterThan(0);
    const specifiers = internal.map((f) => `@comvi/nuxt/runtime/${f}`);
    const resolved = resolveAll(specifiers);
    expect(Object.fromEntries(specifiers.map((s, i) => [s, resolved[i]]))).toEqual(
      Object.fromEntries(specifiers.map((s) => [s, null])),
    );
  });

  it("resolves every runtime file the module registers with Nuxt, and the root and ./i18n", () => {
    const source = readFileSync(join(pkgDir, "src/module.ts"), "utf8");
    const registered = [...source.matchAll(/resolve\("\.\/runtime\/([^"]+)"\)/g)].map(
      (m) => `@comvi/nuxt/runtime/${m[1]}.js`,
    );
    expect(registered.length).toBeGreaterThan(5);
    const specifiers = ["@comvi/nuxt", "@comvi/nuxt/i18n", ...new Set(registered)];
    const resolved = resolveAll(specifiers);
    expect(specifiers.filter((_, i) => resolved[i] === null)).toEqual([]);
  });
});
