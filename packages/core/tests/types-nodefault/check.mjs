/**
 * The no-`default` program (tsconfig.test-types-nodefault.json): a line marked
 * `// error: TSxxxx <text>` must get exactly one diagnostic, of that code, whose message
 * contains <text>; every other line must compile. `@ts-expect-error` cannot pin a message,
 * and the message of a bare key is the contract here (N1: it says what to do).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const tsc = path.join(root, "../../node_modules/typescript/bin/tsc");
const r = spawnSync(
  process.execPath,
  [tsc, "--noEmit", "-p", "tsconfig.test-types-nodefault.json", "--pretty", "false"],
  { cwd: root, encoding: "utf8" },
);
const got = new Map();
let last;
for (const l of (r.stdout + r.stderr).split("\n")) {
  const m = /^(.+?)\((\d+),\d+\): error (TS\d+): (.*)$/.exec(l);
  if (m) {
    last = `${path.resolve(root, m[1])}:${m[2]}`;
    (got.get(last) ?? got.set(last, []).get(last)).push({ code: m[3], text: m[4] });
  } else if (last && /^\s/.test(l)) got.get(last).at(-1).text += " " + l.trim();
}
const failures = [];
const want = new Set();
const dir = import.meta.dirname;
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".ts")))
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
  if (!want.has(key)) failures.push(`${key} must compile: ${JSON.stringify(d)}`);
if (failures.length) {
  console.error(`types-nodefault: ${failures.length} failure(s)\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
console.log(`types-nodefault: ${want.size} pinned diagnostics, every other line compiles`);
