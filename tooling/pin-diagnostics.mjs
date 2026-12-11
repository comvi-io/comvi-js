/**
 * Type-checks a package's test program and pins its diagnostics: in the `.ts`/`.tsx` files of
 * <dir>, a line marked `// error: TSxxxx <text>` must get exactly one diagnostic, of that code,
 * whose message contains <text>; every other line of the program must compile (a
 * `@ts-expect-error` line still checks itself). `@ts-expect-error` cannot pin a message, and
 * where a message says what to do (a project with no `default` namespace, N1), the message is
 * the contract.
 *
 *   node ../../tooling/pin-diagnostics.mjs <tsconfig> <dir> [--vue] [--dir-only]
 *
 * Run from the package directory; `--vue` checks with vue-tsc; `--dir-only` requires only the
 * files of <dir> to compile (Nuxt: its sources need Nuxt's generated types, which a plain `tsc`
 * of the test program lacks; its `typecheck` checks them).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const [tsconfig, dirArg, ...flags] = process.argv.slice(2);
if (!tsconfig || !dirArg) {
  console.error("usage: pin-diagnostics.mjs <tsconfig> <dir> [--vue] [--dir-only]");
  process.exit(2);
}
const root = process.cwd();
const dir = path.resolve(root, dirArg);
const require = createRequire(path.join(root, "package.json"));
const bin = flags.includes("--vue")
  ? require.resolve("vue-tsc/bin/vue-tsc.js")
  : path.resolve(import.meta.dirname, "../node_modules/typescript/bin/tsc");
const r = spawnSync(process.execPath, [bin, "--noEmit", "-p", tsconfig, "--pretty", "false"], {
  cwd: root,
  encoding: "utf8",
});
const got = new Map();
let last;
for (const l of (r.stdout + r.stderr).split("\n")) {
  const m = /^(.+?)\((\d+),\d+\): error (TS\d+): (.*)$/.exec(l);
  if (m) {
    last = `${path.resolve(root, m[1])}:${m[2]}`;
    (got.get(last) ?? got.set(last, []).get(last)).push({ code: m[3], text: m[4] });
  } else if (last && /^\s/.test(l)) got.get(last).at(-1).text += " " + l.trim();
}
if (r.status !== 0 && got.size === 0) {
  console.error(
    `pin-diagnostics: the type check failed with no diagnostic\n${r.stdout}${r.stderr}`,
  );
  process.exit(1);
}
const failures = [];
const want = new Set();
for (const f of fs.readdirSync(dir).filter((f) => /\.tsx?$/.test(f)))
  fs.readFileSync(path.join(dir, f), "utf8")
    .split("\n")
    .forEach((line, i) => {
      const key = `${path.join(dir, f)}:${i + 1}`;
      const m = /\/\/ error: (TS\d+) (.+)$/.exec(line);
      const d = got.get(key) ?? [];
      if (!m) return;
      want.add(key);
      if (d.length !== 1 || d[0].code !== m[1] || !d[0].text.includes(m[2]))
        failures.push(
          `${f}:${i + 1} expected ${m[1]} containing ${m[2]}, got ${JSON.stringify(d)}`,
        );
    });
for (const [key, d] of got)
  if (!want.has(key) && (!flags.includes("--dir-only") || key.startsWith(dir + path.sep)))
    failures.push(`${key} must compile: ${JSON.stringify(d)}`);
const name = path.relative(root, dir);
if (failures.length) {
  console.error(`${name}: ${failures.length} failure(s)\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
console.log(`${name}: ${want.size} pinned diagnostics, every other line compiles`);
